// O total por projeto da lista de contas (08/12/2026, MEL-1150 fase 1, módulo 2).
//
// No Omie, cada título tem um projeto, e o BPO confere o total de um projeto
// num período. A lista de contas já filtrava e mostrava a coluna; faltava a
// soma. Ela é do filtro inteiro (empresa, competência, situação e as colunas),
// somada no banco como os cartões do topo — não da página.
//
// Cálculo puro: a consulta (dois `groupBy` por `projectId`) é de `data.ts`.

/** Um grupo do banco: as contas não canceladas de um projeto no filtro. */
export type GrupoDoProjeto = {
  projetoId: string | null;
  contas: number;
  /** A soma dos valores dos títulos. */
  valorCentavos: number;
  /** O que as baixas já quitaram (o principal pago, parcial inclusive). */
  pagoCentavos: number;
};

/** O saldo em aberto de um projeto: valor menos o pago, só das contas em aberto. */
export type AbertoDoProjeto = { projetoId: string | null; saldoCentavos: number };

export type LinhaDoProjeto = {
  /** `null`: as contas sem projeto. */
  projetoId: string | null;
  nome: string;
  contas: number;
  totalCentavos: number;
  pagoCentavos: number;
  emAbertoCentavos: number;
};

export type TotaisPorProjeto = {
  linhas: LinhaDoProjeto[];
  /** Quantos projetos (sem contar a linha "sem projeto"). */
  projetos: number;
  totalCentavos: number;
};

export const SEM_PROJETO = "(sem projeto)";

/**
 * As linhas do quadro: um projeto por linha, do maior total para o menor, e as
 * contas sem projeto no fim. `null` quando nenhuma conta do filtro tem projeto
 * — a empresa não usa projeto, e o quadro não aparece.
 */
export function totaisPorProjeto(
  grupos: readonly GrupoDoProjeto[],
  abertos: readonly AbertoDoProjeto[],
  nomes: ReadonlyMap<string, string>
): TotaisPorProjeto | null {
  if (!grupos.some((g) => g.projetoId !== null && g.contas > 0)) return null;
  const saldo = new Map(abertos.map((a) => [a.projetoId, a.saldoCentavos]));
  const linhas: LinhaDoProjeto[] = grupos
    .filter((g) => g.contas > 0)
    .map((g) => ({
      projetoId: g.projetoId,
      nome: g.projetoId === null ? SEM_PROJETO : (nomes.get(g.projetoId) ?? "(sem nome)"),
      contas: g.contas,
      totalCentavos: g.valorCentavos,
      pagoCentavos: g.pagoCentavos,
      emAbertoCentavos: Math.max(0, saldo.get(g.projetoId) ?? 0),
    }))
    .sort((a, b) => {
      if (a.projetoId === null || b.projetoId === null) return a.projetoId === null ? 1 : -1;
      return b.totalCentavos - a.totalCentavos || a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base", numeric: true });
    });
  return {
    linhas,
    projetos: linhas.filter((l) => l.projetoId !== null).length,
    totalCentavos: linhas.reduce((s, l) => s + l.totalCentavos, 0),
  };
}
