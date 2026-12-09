import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { ArrowRight, Check, Clock } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { canManageSector } from "@/lib/auth/context";
import { mesDaHoraExtra, textoDaEspera } from "@/lib/dp/horasExtras";
import { motivosDaEspera } from "@/lib/dp/horasExtrasServidor";
import { aprovarHoraExtra, reprovarHoraExtra } from "./actions";
import { getPrisma } from "@/lib/prisma";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { mexeNaFolha, TEXTO_DA_FOLHA_SO_DO_DONO } from "@/lib/dp2/folhaPeloTambemEm";
import { PageContainer } from "@/components/shared/PageContainer";
import { formatCalendarDate } from "@/lib/format";
import { EmptyState } from "@/components/ui/EmptyState";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao } from "@/components/shared/ListaResponsiva";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { TabelaFiltravel, LinhaFiltravel, FiltroDaColuna } from "@/components/shared/FiltroDeColunas";
import { TIPO_DO_DIA, horasDoDP } from "@/components/pessoas/rotulosDoDP";

/**
 * Horas extras: a aprovação (07/12/2026, MIG-1173, etapa 3 do DP único,
 * decisão 3). A hora extra aprovada vira lançamento da rubrica de hora extra
 * na competência mensal do DP, com o percentual da convenção da empresa
 * (08/12/2026: depende do sindicato); a que ainda não pôde entrar (sem
 * convenção, sem competência aberta, sem contrato) fica em "Aprovadas, fora da
 * folha", com o motivo, e entra sozinha quando a competência do mês for aberta
 * ou a empresa ganhar a convenção.
 */
export default async function HorasExtrasPage() {
  const { ctx, setor } = await abrirTelaDoModulo("dp_horas_extras");
  const podeGerir = canManageSector(ctx, setor);
  // Aprovar e reprovar mexem na folha: quem entra só pelo "Também em…" vê os
  // botões desabilitados, com o motivo (08/12/2026, BUG-1273).
  const semFolha = podeGerir && !mexeNaFolha(ctx, setor) ? TEXTO_DA_FOLHA_SO_DO_DONO : null;
  const prisma = getPrisma();

  const [entries, aprovadas] = await Promise.all([
    prisma.overtimeEntry.findMany({
      where: { tenantId: ctx.tenantId, status: "PENDENTE_APROVACAO" },
      orderBy: { date: "asc" },
      include: { person: { select: { id: true, name: true } } },
    }),
    prisma.overtimeEntry.findMany({
      where: { tenantId: ctx.tenantId, status: "APROVADO" },
      orderBy: { date: "asc" },
      take: 200,
      select: { id: true, date: true, overtimeHours: true, personId: true, person: { select: { id: true, name: true } } },
    }),
  ]);
  const espera = await motivosDaEspera(ctx.tenantId, aprovadas);

  return (
    <PageContainer>
      <PageHeader
        title="Horas extras pendentes"
      />

      {aprovadas.length > 0 && (
        <Aviso tom="atencao" className="mb-4">
          <p className="font-medium">
            {aprovadas.length} {aprovadas.length === 1 ? "hora extra aprovada ainda fora" : "horas extras aprovadas ainda fora"} da folha
          </p>
          <ul className="mt-1 space-y-1">
            {aprovadas.slice(0, 10).map((a) => {
              const { ano, mes } = mesDaHoraExtra(a.date);
              const motivo = espera.get(a.id);
              return (
                <li key={a.id}>
                  <Link href={`/pessoas/${a.person.id}/horas-extras`} className="font-medium text-fg hover:text-brand">
                    {a.person.name}
                  </Link>{" "}
                  · {formatCalendarDate(a.date)} · {a.overtimeHours ? horasDoDP(a.overtimeHours) : "—"}
                  {motivo && motivo !== "JA_LANCADA" ? ` — ${textoDaEspera(motivo, ano, mes)}` : ""}
                </li>
              );
            })}
          </ul>
        </Aviso>
      )}

      {entries.length === 0 ? (
        <Card>
          <EmptyState icon={<Clock />} title="Nenhum lançamento pendente" description="Lançamentos de horas extras aguardando aprovação aparecem aqui." />
        </Card>
      ) : (
        <CascoDaTabela contagem={contarItens(entries.length, "lançamento", "lançamentos")}>
          <CartoesNoCelular>
            {entries.map((o) => (
              <Link key={o.id} href={`/pessoas/${o.person.id}/horas-extras`} className="block">
                <Cartao className="hover:border-brand/40 transition-colors">
                  <TopoDoCartao nome={o.person.name} valor={o.overtimeHours ? horasDoDP(o.overtimeHours) : undefined} />
                  <InfoDoCartao>
                    {formatCalendarDate(o.date)} · {TIPO_DO_DIA[o.dayType]}
                  </InfoDoCartao>
                </Cartao>
              </Link>
            ))}
          </CartoesNoCelular>

          {/* Era uma lista de linhas-link (até 30/09); virou tabela com funil.
              Todas aqui aguardam aprovação, então a situação não vira coluna. */}
          <TabelaFiltravel
            linhas={entries.map((o) => ({
              id: o.id,
              valores: {
                colaborador: o.person.name,
                data: o.date.toISOString().slice(0, 10),
                dia: TIPO_DO_DIA[o.dayType],
              },
            }))}
          >
            <TabelaNoDesktop padrao>
              <table className="w-full min-w-[720px]">
                <thead>
                  <tr className="border-b border-border text-micro font-semibold uppercase tracking-wide text-fg-muted">
                    <th className="px-4 py-3">
                      <FiltroDaColuna rotulo="Colaborador" chave="colaborador" />
                    </th>
                    <th className="px-4 py-3">
                      <FiltroDaColuna rotulo="Data" chave="data" tipo="data" />
                    </th>
                    <th className="px-4 py-3">
                      <FiltroDaColuna rotulo="Tipo do dia" chave="dia" align="right" />
                    </th>
                    <th className="px-4 py-3">Horas extras</th>
                    <th className="px-4 py-3">
                      <span className="sr-only">Abrir</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((o) => (
                    <LinhaFiltravel key={o.id} id={o.id} className="border-b border-border">
                      <td className="px-4 py-3">
                        <Link href={`/pessoas/${o.person.id}`} className="font-semibold text-fg hover:text-brand transition-colors">
                          {o.person.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-fg-muted whitespace-nowrap">{formatCalendarDate(o.date)}</td>
                      <td className="px-4 py-3 text-fg-secondary">{TIPO_DO_DIA[o.dayType]}</td>
                      <td className="px-4 py-3 text-fg-secondary">{o.overtimeHours ? horasDoDP(o.overtimeHours) : "—"}</td>
                      <td className="px-4 py-3">
                        {/* A aprovação mora aqui desde a etapa 3 do DP único (07/12/2026,
                            MIG-1173): aprovar lança a hora extra na competência do mês. */}
                        <span className="flex flex-wrap justify-end gap-2">
                          {podeGerir && (
                            <>
                              <form action={aprovarHoraExtra.bind(null, o.id)}>
                                <Button type="submit" variant="success" size="xs" disabled={!!semFolha} title={semFolha ?? undefined}>
                                  <Check size={11} aria-hidden="true" />
                                  Aprovar
                                </Button>
                              </form>
                              <form action={reprovarHoraExtra.bind(null, o.id)}>
                                <Button type="submit" variant="secondary" size="xs" disabled={!!semFolha} title={semFolha ?? undefined}>
                                  Reprovar
                                </Button>
                              </form>
                            </>
                          )}
                          <Button href={`/pessoas/${o.person.id}/horas-extras`} variant="ghost" size="xs">
                            Abrir <ArrowRight size={11} />
                          </Button>
                        </span>
                      </td>
                    </LinhaFiltravel>
                  ))}
                </tbody>
              </table>
            </TabelaNoDesktop>
          </TabelaFiltravel>
        </CascoDaTabela>
      )}
    </PageContainer>
  );
}
