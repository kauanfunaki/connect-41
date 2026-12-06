import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { AlertTriangle, ArrowRight, CalendarClock, Palmtree } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { PageContainer } from "@/components/shared/PageContainer";
import { AbasDoCiclo } from "@/components/dp/AbasDoCiclo";
import { formatCalendarDate, formatarNumero } from "@/lib/format";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { TabelaFiltravel, LinhaFiltravel, FiltroDaColuna } from "@/components/shared/FiltroDeColunas";
import { SITUACAO_DAS_FERIAS, COR_DAS_FERIAS, SeloDoDP } from "@/components/pessoas/rotulosDoDP";
import { PrazoDaLinha, situacaoDoPrazo, textoDoPrazoParaFiltro } from "@/components/shared/PrazoDaLinha";
import { DIAS_DAS_FERIAS_A_VENCER, DIAS_DO_AVISO_DAS_FERIAS, FERIAS_EM_ABERTO } from "@/lib/ferias/regras";

const ACTIVE_STATUSES = FERIAS_EM_ABERTO;

export default async function FeriasPage() {
  const { ctx } = await abrirTelaDoModulo("dp_colaboradores");
  const prisma = getPrisma();

  const vacations = await prisma.vacation.findMany({
    where: { tenantId: ctx.tenantId, status: { in: [...ACTIVE_STATUSES] } },
    orderBy: { concessivePeriodEnd: "asc" },
    include: { person: { select: { id: true, name: true } } },
  });

  const now = new Date();
  const vencidas = vacations.filter((v) => v.concessivePeriodEnd && v.concessivePeriodEnd < now);
  const aVencer = vacations.filter((v) => !v.concessivePeriodEnd || v.concessivePeriodEnd >= now);

  // Eram duas seções empilhadas, "Vencidas (n)" e "A vencer / Programadas (n)"
  // (até 30/09). As contagens viraram cartões e as duas listas, uma tabela só
  // — vencidas primeiro, como antes — com a situação numa coluna com funil.
  // O prazo de cada linha (D4, 06/12/2026, MEL-1083): selo no vencido e no que
  // vence nos próximos 60 dias, com os dias; o resto em texto.
  const linhas = [
    ...vencidas.map((v) => ({ v, vencida: true })),
    ...aVencer.map((v) => ({ v, vencida: false })),
  ].map((l) => ({ ...l, prazo: situacaoDoPrazo(l.v.concessivePeriodEnd, now, DIAS_DAS_FERIAS_A_VENCER) }));
  const ROTULOS_DO_PRAZO = { vencido: "Vencida", longe: "A vencer" };

  return (
    <PageContainer>
      <PageHeader
        title="Férias"
      />
      <AbasDoCiclo ativa="ferias" />
      {/* Os prazos, ditos na tela (lote 9, 28/10/2026 — o Kauan decidiu manter
          os dois números e explicar). Esta lista traz todas as férias em
          aberto; o painel do DP e os Indicadores olham só a janela de
          de 60 dias (DIAS_DAS_FERIAS_A_VENCER), e o sino avisa com 30.
          Num bloco que começa fechado desde 17/11/2026 (melhoria-707): o
          parágrafo aberto tomava o alto da tela. Na largura dos cartões e da
          tabela desde 05/12/2026 (pente fino, BUG-1077); o teto de leitura
          ficou no parágrafo. */}
      <BlocoRecolhivel titulo="Vencida e a vencer" resumo="O que cada prazo quer dizer" className="mb-4 bg-surface">
        <p className="max-w-prose text-helper text-fg-secondary">
          <b className="font-semibold text-fg">Vencida</b>: passou o fim do período concessivo, e as férias saem em dobro.{" "}
          <b className="font-semibold text-fg">A vencer</b>: ainda no prazo — aqui entram todas. No painel do DP, na Home, e nos
          Indicadores de RH, “a vencer” conta só as que vencem nos próximos {DIAS_DAS_FERIAS_A_VENCER} dias; o sino avisa quando faltam{" "}
          {DIAS_DO_AVISO_DAS_FERIAS} dias.
        </p>
      </BlocoRecolhivel>

      <FaixaDeTotais
        itens={[
          {
            rotulo: "Vencidas",
            valor: formatarNumero(vencidas.length, 0),
            icone: <AlertTriangle />,
            tom: vencidas.length > 0 ? "text-danger" : undefined,
          },
          {
            rotulo: "A vencer / Programadas",
            valor: formatarNumero(aVencer.length, 0),
            icone: <CalendarClock />,
          },
        ]}
      />

      {linhas.length === 0 ? (
        <Card>
          <EmptyState icon={<Palmtree />} title="Nenhuma férias em aberto" description="Períodos de férias lançados na ficha de cada pessoa aparecem aqui até serem concluídos." />
        </Card>
      ) : (
        <CascoDaTabela contagem={contarItens(vacations.length, "período em aberto", "períodos em aberto")}>
          <CartoesNoCelular>
            {linhas.map(({ v, vencida, prazo }) => (
              <Link key={v.id} href={`/pessoas/${v.person.id}/ferias`} className="block">
                <Cartao className="hover:border-brand/40 transition-colors">
                  <TopoDoCartao nome={v.person.name} valor={`${v.days} dias`} />
                  {v.concessivePeriodEnd && (
                    <InfoDoCartao className={vencida ? "text-danger" : ""}>
                      concessivo até {formatCalendarDate(v.concessivePeriodEnd)}
                    </InfoDoCartao>
                  )}
                  <PeDoCartao>
                    {prazo && prazo.tipo !== "longe" && <PrazoDaLinha situacao={prazo} rotulos={ROTULOS_DO_PRAZO} />}
                    <SeloDoDP cor={COR_DAS_FERIAS[v.status]}>{SITUACAO_DAS_FERIAS[v.status]}</SeloDoDP>
                  </PeDoCartao>
                </Cartao>
              </Link>
            ))}
          </CartoesNoCelular>

          <TabelaFiltravel
            linhas={linhas.map(({ v, prazo }) => ({
              id: v.id,
              valores: {
                colaborador: v.person.name,
                prazo: textoDoPrazoParaFiltro(prazo, ROTULOS_DO_PRAZO, DIAS_DAS_FERIAS_A_VENCER),
                situacao: SITUACAO_DAS_FERIAS[v.status],
                concessivo: v.concessivePeriodEnd ? v.concessivePeriodEnd.toISOString().slice(0, 10) : "",
              },
            }))}
          >
            <TabelaNoDesktop padrao>
              {/* Sem a largura mínima de 800px (pente fino de 05/12/2026,
                  BUG-1077): em 768px ela cortava o Abrir na borda. As colunas
                  curtas vão pelo conteúdo (MEL-1067) e o nome fica com o resto. */}
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="px-4 py-3">
                      <FiltroDaColuna rotulo="Colaborador" chave="colaborador" />
                    </th>
                    <th className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO}`}>
                      <FiltroDaColuna rotulo="Prazo" chave="prazo" />
                    </th>
                    <th className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO}`}>
                      <FiltroDaColuna rotulo="Situação" chave="situacao" />
                    </th>
                    <th className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO}`}>Dias</th>
                    <th className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO}`}>
                      <FiltroDaColuna rotulo="Concessivo até" chave="concessivo" tipo="data" align="right" />
                    </th>
                    <th className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO}`}>
                      <span className="sr-only">Abrir</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {linhas.map(({ v, vencida, prazo }) => (
                    <LinhaFiltravel key={v.id} id={v.id} className="border-b border-border">
                      <td className="px-4 py-3">
                        <Link href={`/pessoas/${v.person.id}`} className="font-semibold text-fg hover:text-brand transition-colors">
                          {v.person.name}
                        </Link>
                      </td>
                      <td className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO}`}>
                        <PrazoDaLinha situacao={prazo} rotulos={ROTULOS_DO_PRAZO} />
                      </td>
                      <td className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO}`}>
                        <SeloDoDP cor={COR_DAS_FERIAS[v.status]}>{SITUACAO_DAS_FERIAS[v.status]}</SeloDoDP>
                      </td>
                      <td className={`px-4 py-3 text-fg-secondary ${COLUNA_PELO_CONTEUDO}`}>{v.days} dias</td>
                      <td className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO} ${vencida ? "text-danger font-medium" : "text-fg-muted"}`}>
                        {v.concessivePeriodEnd ? formatCalendarDate(v.concessivePeriodEnd) : "—"}
                      </td>
                      <td className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO}`}>
                        {/* Abre a aba de férias da ficha — é lá que se programa o gozo. */}
                        <Button href={`/pessoas/${v.person.id}/ferias`} variant="secondary" size="xs">
                          Abrir <ArrowRight size={11} />
                        </Button>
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
