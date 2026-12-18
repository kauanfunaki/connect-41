// A apuração do CMV/CPV pelo inventário (18/12/2026, FUN-896): estoque
// inicial + compras − estoque final, lançada num lote de origem "cmv" depois
// da prévia, no mesmo molde do zeramento. Puro.
//
// Premissas (o setor Contábil não confirmou; escolhido o mais seguro):
// - Inventário periódico: a pessoa informa o estoque final contado. A conta de
//   estoque vai ao valor do inventário e a diferença vai para o custo.
// - Compras podem estar lançadas direto na conta de estoque ou em contas de
//   compras (de resultado). As contas de compras escolhidas são zeradas contra
//   o custo; a compra direta no estoque já está no saldo dele.
// - Os saldos são os acumulados até a data, como no zeramento: depois de uma
//   apuração, o estoque já está no inventário e as compras em zero, e a
//   seguinte só pega o que veio depois. Estoque inicial e compras na prévia são
//   informativos (do início do período escolhido até a data).
// - O CMV vem antes do zeramento: se já houver zeramento na data ou depois, a
//   apuração é recusada (exclua o zeramento, apure e zere de novo).
// - O lote do CMV, como o do zeramento, não vai no arquivo para a Domínio: lá
//   a apuração segue pelo utilitário dela, e mandar os dois dobraria.

import type { Natureza } from "./plano";

export const ORIGEM_DO_CMV = "cmv";

export type ContaDoCmv = { id: string; classificacao: string; descricao: string };
export type PartidaDoCmv = ContaDoCmv & { contaId: string; natureza: Natureza; centavos: number; historico: string };

export type EntradaDoCmv = {
  dataKey: string;
  estoque: ContaDoCmv;
  /** Saldo (D − C) do estoque antes do início do período: o estoque inicial. */
  estoqueInicial: number;
  /** Saldo (D − C) do estoque até a data, inclusive. */
  estoqueNaData: number;
  /** As contas de compras com o saldo (D − C) até a data. */
  compras: (ContaDoCmv & { saldo: number })[];
  custo: ContaDoCmv;
  /** O estoque final do inventário, em centavos. */
  estoqueFinal: number;
};

export type PreviaDoCmv = {
  estoqueInicial: number;
  /** Compras do período: o que entrou no estoque mais o saldo das contas de compras. */
  compras: number;
  estoqueFinal: number;
  /** O custo apurado: estoque inicial + compras − estoque final. Negativo estorna custo. */
  custo: number;
  partidas: PartidaDoCmv[];
};

/** As partidas do CMV: o custo contra o estoque (até o inventário) e as contas de compras (a zero). */
export function previaDoCmv(e: EntradaDoCmv): PreviaDoCmv {
  const [a, m, d] = e.dataKey.split("-");
  const historico = `CMV/CPV apurado pelo inventário em ${d}/${m}/${a}`;
  const ajuste = e.estoqueNaData - e.estoqueFinal;
  const comprasNasContas = e.compras.reduce((s, c) => s + c.saldo, 0);
  const custo = ajuste + comprasNasContas;
  const partidas: PartidaDoCmv[] = [];
  const parte = (conta: ContaDoCmv, natureza: Natureza, centavos: number) => {
    if (centavos) partidas.push({ ...conta, contaId: conta.id, natureza, centavos, historico });
  };
  if (custo) parte(e.custo, custo > 0 ? "D" : "C", Math.abs(custo));
  if (ajuste) parte(e.estoque, ajuste > 0 ? "C" : "D", Math.abs(ajuste));
  for (const c of e.compras) if (c.saldo) parte(c, c.saldo > 0 ? "C" : "D", Math.abs(c.saldo));
  return {
    estoqueInicial: e.estoqueInicial,
    compras: e.estoqueNaData - e.estoqueInicial + comprasNasContas,
    estoqueFinal: e.estoqueFinal,
    custo,
    partidas,
  };
}

/** A recusa das contas escolhidas, ou null. */
export function conferirContasDoCmv(
  estoque: { analitica: boolean; ativa: boolean; classificacao: string } | null,
  custo: { analitica: boolean; ativa: boolean; classificacao: string } | null,
  compras: readonly { id: string; analitica: boolean }[],
  ids: { estoque: string; custo: string },
): string | null {
  if (!estoque || !estoque.analitica || !estoque.ativa) return "A conta de estoque precisa ser analítica e ativa no plano.";
  if (estoque.classificacao.split(".")[0] !== "1") return "A conta de estoque precisa ser do Ativo (grupo 1).";
  if (!custo || !custo.analitica || !custo.ativa) return "A conta do custo precisa ser analítica e ativa no plano.";
  if (["1", "2"].includes(custo.classificacao.split(".")[0])) return "A conta do custo precisa ser de resultado, fora do Ativo e do Passivo.";
  if (ids.estoque === ids.custo) return "A conta do custo não pode ser a do estoque.";
  if (compras.some((c) => !c.analitica)) return "As contas de compras precisam ser analíticas.";
  if (compras.some((c) => c.id === ids.estoque || c.id === ids.custo)) return "A conta de compras não pode ser a do estoque nem a do custo.";
  return null;
}
