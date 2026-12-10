import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { EmpresaNaCelula } from "@/components/shared/EmpresaNaCelula";
import type { ScheduleStatus } from "@/generated/prisma/enums";
import type { ScheduleState } from "@/app/(app)/pessoas/[id]/escala/actions";
import { MenuDaEscala } from "./MenuDaEscala";
import { SITUACAO_DA_ESCALA } from "./rotulosDoDP";

/** O tom do selo de cada situação do dia (S1: pelo `tom` do Selo, não por classes de cor). */
export const TOM_DA_ESCALA: Record<ScheduleStatus, TomDoSelo> = {
  PLANEJADA: "neutro",
  CONFIRMADA: "marca",
  ALTERADA: "atencao",
  CANCELADA: "neutro",
  REALIZADA: "sucesso",
};

export type DiaDaEscala = {
  id: string;
  personId: string;
  data: string;
  /** Na lista do escritório: o nome e a ficha da pessoa (a escala dela). */
  pessoa?: { nome: string; href: string };
  empresa?: { nome: string; href: string; logoUrl: string | null } | null;
  /** "Comercial · 08:00–17:00", "Folga", ou o turno do cadastro antigo. */
  horario: string;
  feriado: boolean;
  status: ScheduleStatus;
  notas: string | null;
};

/**
 * A escala em tabela, no casco (09/12/2026, MEL-1280, escolha S1): na tela de
 * Escalas (todas as empresas, com a coluna Empresa — X13 — e a linha que abre
 * a escala da pessoa) e na ficha da pessoa. A situação vai no selo, e a troca
 * dela e o Excluir no "⋯" de quem pode.
 */
export function TabelaDaEscala({
  linhas,
  limitada = false,
  filtros,
  acoes,
  podeGerir,
  atualizar,
  excluir,
  vazio,
}: {
  linhas: DiaDaEscala[];
  limitada?: boolean;
  filtros?: ReactNode;
  acoes?: ReactNode;
  podeGerir: boolean;
  atualizar: (personId: string, entryId: string, anterior: ScheduleState, form: FormData) => Promise<ScheduleState>;
  excluir?: (personId: string, entryId: string) => Promise<void>;
  vazio: { titulo: string; texto: string };
}) {
  const comPessoa = linhas.some((l) => l.pessoa);
  const comEmpresa = linhas.some((l) => l.empresa !== undefined);
  const menu = (l: DiaDaEscala) =>
    podeGerir ? (
      <span className="relative z-10 inline-flex">
        <MenuDaEscala personId={l.personId} entryId={l.id} status={l.status} atualizar={atualizar} excluir={excluir} />
      </span>
    ) : null;
  const linkDaPessoa = (l: DiaDaEscala, className: string) =>
    l.pessoa ? (
      <Link href={l.pessoa.href} className={`${className} after:absolute after:inset-0 after:content-['']`} aria-label={`Abrir a escala de ${l.pessoa.nome}`}>
        {l.pessoa.nome}
      </Link>
    ) : null;

  return (
    <CascoDaTabela contagem={contarItens(linhas.length, "dia", "dias", limitada)} filtros={filtros} acoes={acoes}>
      {linhas.length === 0 ? (
        <EmptyState icon={<CalendarClock />} title={vazio.titulo} description={vazio.texto} />
      ) : (
        <>
          <CartoesNoCelular>
            {linhas.map((l) => (
              <Cartao key={l.id} className={l.pessoa ? "relative" : ""}>
                <TopoDoCartao nome={linkDaPessoa(l, "") ?? l.data} valor={l.pessoa ? l.data : undefined} />
                <InfoDoCartao>
                  {l.horario}
                  {l.feriado && " · Feriado"}
                  {l.empresa ? ` · ${l.empresa.nome}` : ""}
                </InfoDoCartao>
                <PeDoCartao>
                  <Selo tom={TOM_DA_ESCALA[l.status]}>{SITUACAO_DA_ESCALA[l.status]}</Selo>
                  {menu(l)}
                </PeDoCartao>
              </Cartao>
            ))}
          </CartoesNoCelular>
          <TabelaNoDesktop padrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Data</th>
                  {comPessoa && <th>Colaborador</th>}
                  {comEmpresa && <th>Empresa</th>}
                  <th>Horário</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                  {podeGerir && <CabecalhoDeAcoes />}
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.id} className={l.pessoa ? "relative" : undefined}>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.data}</td>
                    {comPessoa && <td>{linkDaPessoa(l, "font-medium text-fg hover:text-brand")}</td>}
                    {comEmpresa && (
                      <td>{l.empresa ? <EmpresaNaCelula nome={l.empresa.nome} href={l.empresa.href} logoUrl={l.empresa.logoUrl} className="relative z-10" /> : <span className="text-fg-muted">—</span>}</td>
                    )}
                    <td>
                      {l.horario}
                      {l.feriado && <span className="text-fg-muted"> · Feriado</span>}
                      {l.notas && <span className="block text-helper text-fg-muted truncate">{l.notas}</span>}
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <Selo tom={TOM_DA_ESCALA[l.status]}>{SITUACAO_DA_ESCALA[l.status]}</Selo>
                    </td>
                    {podeGerir && <td className={COLUNA_PELO_CONTEUDO}>{menu(l)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaNoDesktop>
        </>
      )}
    </CascoDaTabela>
  );
}
