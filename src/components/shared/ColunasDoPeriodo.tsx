import { Card } from "@/components/ui/Card";
import { numero, numeroCurto, TabelaOculta } from "@/components/shared/Graficos";

/**
 * Colunas mês a mês com os eixos explicados (MEL-1382, opção A do canvas
 * "Gráficos dos Indicadores do DP", 16/12/2026). O `Colunas` de Graficos.tsx
 * não dizia o que era cada eixo, deixava o meio vazio quando faltava mês e
 * escrevia um valor em cima de cada coluna — com 12 meses eles se atropelam.
 * Aqui:
 * - o eixo vertical tem nome e escala (0, 10 mil, 20 mil…) com linhas de grade;
 * - o eixo de baixo tem nome, e o ano aparece embaixo do primeiro mês e de
 *   cada virada de ano, com uma linha no gráfico;
 * - o mês sem valor vira uma vaga tracejada com o motivo, sem buraco;
 * - a coluna pode vir em partes (proventos, provisões, encargos), com legenda;
 * - até 6 meses, o valor curto fica em cima de cada coluna; com mais, só no
 *   último mês e no maior do período. O exato de todos fica na dica (passar o
 *   mouse ou tocar) e na tabela acessível.
 */

export type MesDoPeriodo = {
  chave: string;
  /** O mês curto no eixo de baixo ("jan"). */
  mes: string;
  ano: number;
  /** null = sem valor no mês (a vaga tracejada). */
  valor: number | null;
  /** As partes da coluna, na ordem de `series` (de baixo para cima). */
  partes?: number[];
  /** O que a vaga diz quando não há valor. */
  vazio?: string;
  /** Uma linha a mais na dica. */
  dica?: string;
  /** Uma linha pequena embaixo do mês (ex.: "+1 −2"). */
  rodape?: React.ReactNode;
};

export type SerieDoPeriodo = { rotulo: string; cor: string };

const COR_UNICA = "linear-gradient(to bottom, var(--c41-grafico-coluna-topo), var(--c41-grafico-coluna-base))";
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** O mês curto de uma competência "AAAA-MM". */
export function mesCurtoDe(competencia: string): string {
  return MESES[Number(competencia.slice(5, 7)) - 1] ?? competencia;
}

/**
 * Os meses do gráfico: do primeiro ao último, sem pular nenhum, e pelo menos
 * `minimo` — os que faltam entram antes do primeiro. Assim a janela não muda
 * de tamanho por falta de folha, e o mês vazio aparece como vaga.
 */
export function janelaDeMeses(competencias: readonly string[], minimo = 6): string[] {
  if (competencias.length === 0) return [];
  const indice = (c: string) => Number(c.slice(0, 4)) * 12 + Number(c.slice(5, 7)) - 1;
  const ordenadas = [...competencias].sort();
  const fim = indice(ordenadas[ordenadas.length - 1]);
  const inicio = Math.min(indice(ordenadas[0]), fim - (minimo - 1));
  const meses: string[] = [];
  for (let i = inicio; i <= fim; i++) meses.push(`${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
  return meses;
}

/** A escala do eixo: um passo redondo (1, 2, 2,5 ou 5 × 10ⁿ) e de 2 a 4 marcas acima do zero. */
export function escalaDoEixo(maior: number): number[] {
  if (maior <= 0) return [0, 1];
  const bruto = maior / 3;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * potencia).find((p) => p >= bruto) ?? 10 * potencia;
  const marcas = Math.max(2, Math.ceil(maior / passo));
  return Array.from({ length: marcas + 1 }, (_, i) => i * passo);
}

export function ColunasDoPeriodo({
  titulo,
  descricao,
  eixoVertical,
  eixoDeBaixo = "Competência (mês da folha)",
  meses,
  series,
  resumo,
  legendaExtra,
  formatar = numero,
  formatarCurto = numeroCurto,
}: {
  titulo: string;
  /** Do que o valor é feito, numa linha. */
  descricao: string;
  /** O nome do eixo vertical, com a unidade: "Custo do mês (R$)". */
  eixoVertical: string;
  eixoDeBaixo?: string;
  meses: MesDoPeriodo[];
  /** Com partes: a legenda e a cor de cada uma, de baixo para cima. */
  series?: SerieDoPeriodo[];
  /** O último mês, no canto: o valor e a comparação. */
  resumo?: { valor: string; legenda: string };
  /** Itens a mais na legenda (ex.: o que é o "+" e o "−" do rodapé). */
  legendaExtra?: React.ReactNode;
  formatar?: (n: number) => string;
  formatarCurto?: (n: number) => string;
}) {
  const valores = meses.map((m) => m.valor ?? 0);
  const maior = Math.max(0, ...valores);
  const escala = escalaDoEixo(maior);
  const topo = escala[escala.length - 1];
  const indiceDoMaior = valores.indexOf(maior);
  const ultimoComValor = meses.map((m) => m.valor !== null).lastIndexOf(true);
  const todosOsRotulos = meses.length <= 6;
  const colunas = { gridTemplateColumns: `repeat(${meses.length}, minmax(0, 1fr))` };
  const viradas = new Set(meses.flatMap((m, i) => (i > 0 && m.ano !== meses[i - 1].ano ? [i] : [])));

  const dicaDe = (m: MesDoPeriodo) => {
    if (m.valor === null) return `${m.mes}/${m.ano}: ${m.vazio ?? "sem valor"}`;
    const partes = series && m.partes ? series.map((s, i) => `${s.rotulo}: ${formatar(m.partes![i] ?? 0)}`).join("\n") : "";
    return [`${m.mes}/${m.ano}: ${formatar(m.valor)}`, partes, m.dica].filter(Boolean).join("\n");
  };

  return (
    <Card as="section" className="min-w-0 p-5 flex flex-col gap-3">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-card-title font-semibold text-fg">{titulo}</h2>
          <p className="text-helper text-fg-muted mt-0.5">{descricao}</p>
        </div>
        {resumo && (
          <div className="text-right">
            <p className="font-display text-section font-semibold text-fg tnum whitespace-nowrap">{resumo.valor}</p>
            <p className="text-helper text-fg-muted whitespace-nowrap">{resumo.legenda}</p>
          </div>
        )}
      </header>

      {(series || legendaExtra) && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-helper text-fg-muted">
          {series?.map((s) => (
            <li key={s.rotulo} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: s.cor }} aria-hidden />
              {s.rotulo}
            </li>
          ))}
          {legendaExtra}
        </ul>
      )}

      {/* `pt-4`: o lugar do rótulo da coluna mais alta, que sobe acima da área. */}
      <div className="grid gap-x-2 pt-4" style={{ gridTemplateColumns: "auto auto minmax(0, 1fr)" }}>
        {/* O nome do eixo vertical, de baixo para cima. */}
        <p className="row-span-1 [writing-mode:vertical-rl] rotate-180 text-center text-micro text-fg-muted">{eixoVertical}</p>
        <div className="relative h-48 w-11 text-right text-micro text-fg-muted tnum" aria-hidden>
          {escala.map((v) => (
            <span key={v} className="absolute right-0 translate-y-1/2 whitespace-nowrap" style={{ bottom: `${(v / topo) * 100}%` }}>
              {v === 0 ? "0" : formatarCurto(v)}
            </span>
          ))}
        </div>
        <div className="group/colunas relative h-48 border-b border-border-strong">
          {escala.slice(1).map((v) => (
            <span key={v} className="absolute inset-x-0 border-t border-dashed border-border" style={{ bottom: `${(v / topo) * 100}%` }} aria-hidden />
          ))}
          <div className="absolute inset-0 grid items-end" style={colunas}>
            {meses.map((m, i) => {
              const rotulo = m.valor !== null && m.valor > 0 && (todosOsRotulos || i === ultimoComValor || i === indiceDoMaior);
              const altura = m.valor !== null && m.valor > 0 ? Math.max((m.valor / topo) * 100, 1.5) : 0;
              return (
                <div
                  key={m.chave}
                  className={`group/col relative h-full flex flex-col justify-end items-center min-w-0 ${viradas.has(i) ? "border-l border-border-strong" : ""}`}
                  data-dica={dicaDe(m)}
                  data-dica-rapida=""
                >
                  {m.valor === null ? (
                    <span className="flex h-full w-full max-w-10 items-center justify-center rounded-t-sm border border-b-0 border-dashed border-border-strong">
                      <span className="[writing-mode:vertical-rl] rotate-180 text-micro text-fg-muted whitespace-nowrap">{m.vazio ?? "sem valor"}</span>
                    </span>
                  ) : (
                    <>
                      {rotulo && (
                        <span className={`absolute text-micro tnum whitespace-nowrap ${i === ultimoComValor ? "font-semibold text-fg" : "font-medium text-fg-secondary"}`} style={{ bottom: `calc(${altura}% + 4px)` }}>
                          {formatarCurto(m.valor)}
                        </span>
                      )}
                      <span
                        className="flex w-3/5 max-w-10 flex-col-reverse overflow-hidden rounded-t-sm transition-opacity duration-150 group-hover/colunas:opacity-45 group-hover/col:opacity-100!"
                        style={{ height: `${altura}%`, background: series && m.partes ? undefined : COR_UNICA }}
                      >
                        {series &&
                          m.partes?.map((p, j) => (
                            <span key={series[j]?.rotulo ?? j} className="block shrink-0" style={{ height: m.valor ? `${(p / m.valor) * 100}%` : 0, background: series[j]?.cor }} />
                          ))}
                      </span>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Embaixo: os meses, o rodapé de cada um e o ano nas viradas. */}
        <div className="col-start-3 grid mt-1.5 text-center text-micro text-fg-muted" style={colunas}>
          {meses.map((m, i) => (
            <div key={m.chave} className="flex min-w-0 flex-col items-center leading-tight">
              <span>{m.mes}</span>
              {m.rodape && <span className="tnum">{m.rodape}</span>}
              <span className={`font-semibold whitespace-nowrap ${i === 0 || viradas.has(i) ? "" : "invisible"}`}>{m.ano}</span>
            </div>
          ))}
        </div>
        <p className="col-start-3 mt-1 text-center text-micro text-fg-muted">{eixoDeBaixo}</p>
      </div>

      <TabelaOculta titulo={titulo} linhas={meses.map((m) => [`${m.mes}/${m.ano}`, m.valor === null ? (m.vazio ?? "sem valor") : formatar(m.valor)])} />
    </Card>
  );
}
