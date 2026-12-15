// Quando uma rubrica pode ser excluída (15/12/2026, MEL-1349, item 7). Puro,
// sem banco: o uso vem contado de `usoDaRubrica.ts`.
//
// - Só a rubrica livre (do escritório, sem papel) se exclui. A do motor tem
//   papel no cálculo e nasce de novo da lista padrão.
// - A que já foi usada não se apaga: os lançamentos e as rubricas fixas
//   apontam para ela no banco, os cálculos gravados guardam o código, o saldo
//   inicial das médias e as bases de cálculo também. No lugar, desativar: ela
//   sai da lista de lançar e o histórico fica (o campo `ativa` já existe).

export type UsoDaRubrica = {
  /** Lançamentos do mês (Dp2Evento), de qualquer competência. */
  lancamentos: number;
  /** Rubricas fixas dos contratos (Dp2RubricaFixa). */
  fixas: number;
  /** Saldo inicial das médias (Dp2SaldoInicialMedia). */
  saldosDeMedia: number;
  /** Cálculos gravados com o código da rubrica nas linhas do holerite. */
  calculos: number;
  /** Códigos das bases de cálculo que somam ou subtraem a rubrica. */
  bases: string[];
};

export const SEM_USO: UsoDaRubrica = { lancamentos: 0, fixas: 0, saldosDeMedia: 0, calculos: 0, bases: [] };

export type DecisaoDaExclusao =
  | { pode: true }
  /** `desativar`: a saída é desativar (a rubrica está ativa); sem ele, não há o que oferecer. */
  | { pode: false; motivo: string; desativar: boolean };

const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** O uso escrito, para o motivo: "3 lançamentos, 1 rubrica fixa e 5 cálculos". */
export function descreverUso(uso: UsoDaRubrica): string {
  const partes = [
    uso.lancamentos > 0 && contar(uso.lancamentos, "lançamento", "lançamentos"),
    uso.fixas > 0 && contar(uso.fixas, "rubrica fixa de contrato", "rubricas fixas de contrato"),
    uso.saldosDeMedia > 0 && contar(uso.saldosDeMedia, "saldo inicial de média", "saldos iniciais de média"),
    uso.calculos > 0 && contar(uso.calculos, "cálculo", "cálculos"),
    uso.bases.length > 0 && (uso.bases.length === 1 ? `a base de cálculo ${uso.bases[0]}` : `as bases de cálculo ${uso.bases.join(", ")}`),
  ].filter((p): p is string => typeof p === "string");
  if (partes.length <= 1) return partes[0] ?? "";
  return `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`;
}

export const foiUsada = (uso: UsoDaRubrica): boolean =>
  uso.lancamentos + uso.fixas + uso.saldosDeMedia + uso.calculos > 0 || uso.bases.length > 0;

export function decidirExclusao(rubrica: { codigo: string; papel: string | null; ativa: boolean }, uso: UsoDaRubrica): DecisaoDaExclusao {
  if (rubrica.papel !== null) {
    return { pode: false, motivo: `A ${rubrica.codigo} é do motor: tem papel no cálculo e não se exclui.`, desativar: false };
  }
  if (!foiUsada(uso)) return { pode: true };
  const historico = `A ${rubrica.codigo} já está em ${descreverUso(uso)}: excluir apagaria o histórico.`;
  return rubrica.ativa
    ? { pode: false, motivo: `${historico} Desative-a: ela sai da lista de lançar, e o que já foi lançado e calculado fica como está.`, desativar: true }
    : { pode: false, motivo: `${historico} Ela já está desativada e não aparece para lançar.`, desativar: false };
}

/** Os códigos de base de cálculo cujos termos trazem a rubrica. */
export function basesComARubrica(codigo: string, bases: readonly { codigo: string; termos: unknown }[]): string[] {
  return bases
    .filter((b) => Array.isArray(b.termos) && b.termos.some((t) => typeof t === "object" && t !== null && (t as { codigo?: unknown }).codigo === codigo))
    .map((b) => b.codigo);
}
