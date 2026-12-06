// O orçamento de um mês no formato do Orçamento de caixa do Omie (06/12/2026,
// MEL-1150, seção 4 A do paralelo BPO × Omie): por grupo da DRE, o previsto
// (o que a versão orçou), o a realizar (os títulos em aberto que vencem no
// mês) e o realizado (o que foi pago ou recebido no mês, a DRE de caixa).
//
// Cálculo puro. O previsto vem da grade (magnitude positiva); o a realizar e o
// realizado vêm do `porGrupo` do motor da DRE, com sinal (despesa negativa), e
// viram magnitude pela origem do grupo — o mesmo jeito da grade (ver o
// cabeçalho de `grade.ts`). O orçamento continua por grupo da DRE: o Omie
// orça por categoria, mas aqui a versão é por grupo (sem migration).

import { MODELO_PADRAO, type ModeloDoDre } from "@/lib/dre/estrutura";
import { gradeDeLinhas, ROTULOS_DOS_MESES, type LinhaDaGrade } from "./grade";

export type LinhaDoMes = {
  code: string;
  label: string;
  origem: "recebimento" | "pagamento";
  previsto: number;
  aRealizar: number;
  realizado: number;
  /** O que sobra do previsto depois do realizado e do a realizar (negativo: passou do orçado). */
  saldo: number;
};

export type TotalDoMes = Omit<LinhaDoMes, "code" | "label" | "origem">;

export type OrcamentoDoMes = {
  linhas: LinhaDoMes[];
  entradas: TotalDoMes;
  saidas: TotalDoMes;
};

/** A magnitude de um valor com sinal do motor da DRE: despesa vem negativa e mostra positiva. */
export function magnitudeDoGrupo(origem: "recebimento" | "pagamento", centavos: number): number {
  return origem === "pagamento" ? -centavos : centavos;
}

function somar(linhas: LinhaDoMes[]): TotalDoMes {
  const t: TotalDoMes = { previsto: 0, aRealizar: 0, realizado: 0, saldo: 0 };
  for (const l of linhas) {
    t.previsto += l.previsto;
    t.aRealizar += l.aRealizar;
    t.realizado += l.realizado;
    t.saldo += l.saldo;
  }
  return t;
}

/**
 * As linhas do mês, na ordem dos grupos do modelo da empresa. Grupo sem nada
 * nas três colunas fica de fora (o mês de uma empresa pequena não precisa de
 * vinte linhas zeradas); sem nenhum, a lista vem vazia e a tela diz isso.
 */
export function orcamentoDoMes(
  mes: number,
  previsto: readonly LinhaDaGrade[],
  aRealizarPorGrupo: Readonly<Record<string, number>>,
  realizadoPorGrupo: Readonly<Record<string, number>>,
  modelo: ModeloDoDre = MODELO_PADRAO
): OrcamentoDoMes {
  const grade = gradeDeLinhas([...previsto], modelo);
  const linhas: LinhaDoMes[] = [];
  for (const g of modelo.grupos) {
    const p = grade[g.code]?.[mes - 1] ?? 0;
    const a = magnitudeDoGrupo(g.origem, aRealizarPorGrupo[g.code] ?? 0);
    const r = magnitudeDoGrupo(g.origem, realizadoPorGrupo[g.code] ?? 0);
    if (p === 0 && a === 0 && r === 0) continue;
    linhas.push({ code: g.code, label: g.label, origem: g.origem, previsto: p, aRealizar: a, realizado: r, saldo: p - r - a });
  }
  return {
    linhas,
    entradas: somar(linhas.filter((l) => l.origem === "recebimento")),
    saidas: somar(linhas.filter((l) => l.origem === "pagamento")),
  };
}

export const NOMES_DOS_MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"] as const;

/** "Dezembro de 2026". */
export function nomeDoMes(ano: number, mes: number): string {
  return `${NOMES_DOS_MESES[mes - 1] ?? ROTULOS_DOS_MESES[mes - 1]} de ${ano}`;
}

/** O mês da tela: o pedido (1 a 12), ou o de hoje no ano de hoje, ou dezembro num ano que passou, ou janeiro num que vem. */
export function mesDaTela(pedido: string | undefined, ano: number, hojeKey: string): number {
  const n = Number(pedido);
  if (Number.isInteger(n) && n >= 1 && n <= 12) return n;
  const anoDeHoje = Number(hojeKey.slice(0, 4));
  if (ano < anoDeHoje) return 12;
  if (ano > anoDeHoje) return 1;
  return Number(hojeKey.slice(5, 7));
}

/** As linhas da grade de um mês levadas para outro — o "Copiar de outro mês" do Omie. */
export function copiarMes(linhas: readonly LinhaDaGrade[], de: number, para: number): { mantidas: LinhaDaGrade[]; copiadas: LinhaDaGrade[] } {
  const mantidas = linhas.filter((l) => l.month !== para);
  const copiadas = linhas.filter((l) => l.month === de && l.centavos !== 0).map((l) => ({ ...l, month: para }));
  return { mantidas, copiadas };
}
