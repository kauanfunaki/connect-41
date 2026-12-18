import Link from "next/link";
import { UserX, Users } from "lucide-react";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { SITUACOES_DO_TIME, type LinhaDoTime, type SituacaoDoTime } from "@/lib/meuDia";

/**
 * A cor de cada situação (02/12/2026, melhoria-947): a mesma dos gráficos de
 * situação (`Graficos.tsx`) — atrasado em vermelho, parado em âmbar, vence em
 * breve em azul, o resto em cinza. Cada coluna é uma escala de um tom só.
 */
const COR: Record<SituacaoDoTime, string> = {
  atrasados: "var(--c41-danger)",
  parados: "var(--c41-warning)",
  vencendo: "var(--c41-grafico-proximo)",
  andamento: "var(--c41-grafico-neutro)",
  fila: "var(--c41-grafico-neutro)",
};

/** Da célula mais clara (12%) à mais forte da coluna (40%): o texto segue legível nos dois temas. */
function fundo(situacao: SituacaoDoTime, valor: number, maior: number): string {
  const forca = Math.round(12 + 28 * (valor / Math.max(maior, 1)));
  return `color-mix(in srgb, ${COR[situacao]} ${forca}%, transparent)`;
}

/** O id da lista da célula, logo abaixo da matriz: o link rola até ela (05/12/2026, MEL-1121). */
export const ID_DA_LISTA_DO_TIME = "itens-do-time";

const hrefDaCelula = (pessoa: string, situacao: SituacaoDoTime) =>
  `/tarefas?visao=time&pessoa=${encodeURIComponent(pessoa)}&situacao=${situacao}#${ID_DA_LISTA_DO_TIME}`;

/**
 * O Meu time do coordenador (02/12/2026, melhoria-947, alternativa B do tema C
 * aprovada pelo Kauan): pessoas nas linhas, situações nas colunas, a linha
 * "Time" com os totais no topo. A cor só reforça o número, que está sempre
 * escrito; célula com número é link para a lista logo abaixo, e o clique
 * rola a tela até ela (05/12/2026, MEL-1121: a lista ficava fora da vista).
 */
export function MatrizDoTime({
  time,
  pessoas,
  semResponsavel,
  nomeDe,
  fotoDe,
  selecionada,
}: {
  time: LinhaDoTime;
  pessoas: LinhaDoTime[];
  semResponsavel: LinhaDoTime | null;
  nomeDe: (chave: string) => string;
  /** A foto da pessoa da linha (04/12/2026, BUG-1047); sem foto, as iniciais. */
  fotoDe?: (chave: string) => string | null;
  selecionada: { pessoa: string; situacao: SituacaoDoTime } | null;
}) {
  const linhas = [...pessoas, ...(semResponsavel ? [semResponsavel] : [])];
  // A escala é de cada coluna, sem a linha "Time" (que é a soma e venceria sempre).
  const maior = Object.fromEntries(SITUACOES_DO_TIME.map(({ chave }) => [chave, Math.max(0, ...linhas.map((l) => l.n[chave]))])) as Record<
    SituacaoDoTime,
    number
  >;

  const linha = (l: LinhaDoTime, total: boolean) => {
    const nome = nomeDe(l.chave);
    return (
      <tr key={l.chave} className={total ? "bg-surface-hover font-semibold" : undefined}>
        <th scope="row" className="font-medium text-fg">
          <span className={`inline-flex items-center gap-1.5 ${l.chave === "sem" ? "text-warning-fg" : ""}`}>
            {l.chave === "sem" && <UserX size={14} aria-hidden />}
            {!total && l.chave !== "sem" && <AvatarImage src={fotoDe?.(l.chave) ?? null} name={nome} size={22} fontSize={9} />}
            {nome}
          </span>
        </th>
        {SITUACOES_DO_TIME.map(({ chave, rotulo, singular }) => {
          const v = l.n[chave];
          const sel = selecionada?.pessoa === l.chave && selecionada.situacao === chave;
          return (
            <td key={chave}>
              {v === 0 ? (
                // Zero apagado (02/12/2026): sem cor e sem link, que não há o que abrir.
                <span className="text-fg-muted">
                  <span aria-hidden>—</span>
                  <span className="sr-only">0</span>
                </span>
              ) : (
                <Link
                  href={hrefDaCelula(l.chave, chave)}
                  aria-label={`${nome}, ${v} ${v === 1 ? singular : rotulo.toLowerCase()}`}
                  aria-current={sel ? "true" : undefined}
                  className={`inline-flex h-8 min-w-10 items-center justify-center rounded-md px-2 tnum text-fg transition-shadow hover:ring-1 hover:ring-border-strong ${
                    sel ? "ring-2 ring-brand font-bold" : total ? "font-semibold" : "font-medium"
                  }`}
                  style={total ? undefined : { background: fundo(chave, v, maior[chave]) }}
                >
                  {v}
                </Link>
              )}
            </td>
          );
        })}
        <td className="tnum text-success-fg">{l.feitosNaSemana || (
            <span className="text-fg-muted">
              <span aria-hidden>—</span>
              <span className="sr-only">0</span>
            </span>
          )}</td>
        <td className="tnum font-semibold text-fg">{l.abertos}</td>
      </tr>
    );
  };

  return (
    <section className="mb-4 overflow-hidden rounded-lg border border-border bg-surface shadow-[var(--c41-shadow-xs)]">
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border px-4 py-3">
        <h2 className="flex items-center gap-2 text-card-title font-semibold text-fg">
          <Users size={16} className="text-fg-muted" aria-hidden /> O time por situação
        </h2>
        <span className="text-fs-2 text-fg-muted">Clique num número para ver os itens</span>
      </header>
      {/* No celular a tabela rola de lado dentro do cartão, sem empurrar a
          página; sem a borda própria da tabela padrão, que já está no cartão
          (a sombra dela fica cortada pelo `overflow-hidden` do cartão). */}
      <TabelaPadrao className="scroll-x rounded-t-none border-0">
        <table className="w-full min-w-180">
          <thead>
            <tr>
              <th scope="col">Pessoa</th>
              {SITUACOES_DO_TIME.map((s) => (
                <th key={s.chave} scope="col">
                  {s.rotulo}
                </th>
              ))}
              <th scope="col">Feitos (7 dias)</th>
              <th scope="col">Em aberto</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {linha(time, true)}
            {linhas.map((l) => linha(l, false))}
          </tbody>
        </table>
      </TabelaPadrao>
    </section>
  );
}
