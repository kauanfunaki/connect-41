// O realizado e o a realizar de um mês, por grupo da DRE, para o orçamento no
// formato do Omie (06/12/2026, MEL-1150). A regra do que mostrar é de
// `doMes.ts`; aqui só se lê.
//
// - Realizado: a DRE de caixa do mês (`lancamentosDoMes`), a mesma leitura da
//   aba Caixa — baixas do mês, ou o relatório importado do Omie quando há.
// - A realizar: os títulos em aberto que vencem no mês, pelo que falta pagar
//   ou receber, com o mesmo de-para de categoria → grupo. Título rateado entra
//   em cada categoria do rateio, na proporção.

import { getPrisma } from "@/lib/prisma";
import { calcularDre } from "@/lib/dre/calculo";
import { OPCOES_PADRAO, type ModeloDoDre } from "@/lib/dre/estrutura";
import { centavosDeDecimal, inicioDoMes, lancamentosDoMes, type FonteDoDre } from "@/lib/dre/data";
import type { LancamentoDoDre } from "@/lib/dre/calculo";

export type RealizadoEARealizar = {
  realizado: Record<string, number>;
  aRealizar: Record<string, number>;
  fonte: FonteDoDre;
  /** Títulos em aberto que vencem no mês. */
  titulosEmAberto: number;
};

export async function realizadoEARealizarDoMes(
  tenantId: string,
  companyId: string,
  ano: number,
  mes: number,
  modelo: ModeloDoDre
): Promise<RealizadoEARealizar> {
  const de = inicioDoMes(ano, mes);
  const ate = inicioDoMes(mes === 12 ? ano + 1 : ano, mes === 12 ? 1 : mes + 1);
  const [lidos, abertos] = await Promise.all([
    lancamentosDoMes(tenantId, companyId, { ano, mes }, modelo),
    getPrisma().financeEntry.findMany({
      where: { tenantId, companyId, status: { in: ["PROVISORIO", "CONFERIDO"] }, paidAt: null, dueDate: { gte: de, lt: ate } },
      select: { kind: true, amount: true, paidPrincipal: true, categoryId: true, allocations: { select: { categoryId: true, amount: true } } },
    }),
  ]);
  const opcoes = { ...OPCOES_PADRAO, modelo };
  const realizado = calcularDre(lidos.lancamentos, lidos.mapeamento, opcoes).porGrupo;

  const nomePorId = new Map(lidos.categorias.map((c) => [c.id, c.nome]));
  const lancamentos: LancamentoDoDre[] = [];
  for (const e of abertos) {
    const total = centavosDeDecimal(e.amount);
    const falta = total - centavosDeDecimal(e.paidPrincipal);
    if (falta <= 0) continue;
    const sinal = e.kind === "PAGAR" ? -1 : 1;
    const origem = e.kind === "PAGAR" ? ("pagamento" as const) : ("recebimento" as const);
    const partes = e.allocations.length > 0 ? e.allocations.map((a) => ({ categoryId: a.categoryId, centavos: centavosDeDecimal(a.amount) })) : [{ categoryId: e.categoryId, centavos: total }];
    const somaDasPartes = partes.reduce((s, p) => s + p.centavos, 0) || total;
    let distribuido = 0;
    partes.forEach((p, i) => {
      // A última parte leva o resto do arredondamento: a soma bate com o que falta.
      const valor = i === partes.length - 1 ? falta - distribuido : Math.round((falta * p.centavos) / somaDasPartes);
      distribuido += valor;
      lancamentos.push({ categoria: p.categoryId ? nomePorId.get(p.categoryId) ?? null : null, valorCentavos: valor * sinal, origem });
    });
  }
  const aRealizar = calcularDre(lancamentos, lidos.mapeamento, opcoes).porGrupo;

  return { realizado, aRealizar, fonte: lidos.fonte, titulosEmAberto: abertos.length };
}
