// A conciliação das outras contas patrimoniais (18/12/2026, FUN-1471): por
// empresa, conta e competência, o saldo do Razão contra o valor do suporte
// (extrato, relatório, inventário) e a diferença. Puro.

export const MODULO_CONCILIACAO_CONTAS = "contabil_conciliacao_contas";

export type ContaConciliada = { id: string; conta: string; descricao: string; saldoRazao: number; valorSuporte: number; suporte: string | null; observacao: string | null };

/** Diferença = Razão − suporte, em centavos. Zero é conciliada (sem tolerância: um centavo já aparece). */
export function diferenca(c: Pick<ContaConciliada, "saldoRazao" | "valorSuporte">): number {
  return c.saldoRazao - c.valorSuporte;
}

export function totaisDasContas(contas: readonly ContaConciliada[]): { contas: number; conciliadas: number; comDiferenca: number; diferencaAbsoluta: number } {
  const difs = contas.map(diferenca);
  return {
    contas: contas.length,
    conciliadas: difs.filter((d) => d === 0).length,
    comDiferenca: difs.filter((d) => d !== 0).length,
    diferencaAbsoluta: difs.reduce((s, d) => s + Math.abs(d), 0),
  };
}

/** Valor digitado com sinal ("-1.234,56"): o saldo do Razão pode ser credor. `null` quando não é número. */
export function centavosComSinal(texto: string | null | undefined, ler: (t: string) => number | null): number | null {
  const t = (texto ?? "").trim();
  if (!t) return null;
  const negativo = t.startsWith("-");
  const c = ler(negativo ? t.slice(1) : t);
  return c === null ? null : negativo ? -c : c;
}
