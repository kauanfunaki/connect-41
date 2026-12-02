// A visão em que os quadros de um setor abrem (02/12/2026, melhoria-953,
// decisão 9 dos Ajustes Gerais): o setor escolhe Lista ou Kanban, e o botão de
// troca saiu do quadro. Antes a visão era estado do navegador e sempre começava
// em Lista.
//
// Regra pura, sem banco: vale no servidor e no navegador.

export const VISOES_DO_QUADRO = ["LIST", "KANBAN"] as const;

export type VisaoDoQuadro = (typeof VISOES_DO_QUADRO)[number];

export const ROTULO_DA_VISAO: Record<VisaoDoQuadro, string> = {
  LIST: "Lista",
  KANBAN: "Kanban",
};

/** O valor que veio da tela ou do banco é uma visão conhecida? */
export function ehVisaoDoQuadro(valor: unknown): valor is VisaoDoQuadro {
  return typeof valor === "string" && (VISOES_DO_QUADRO as readonly string[]).includes(valor);
}

/** A visão gravada no setor; nula ou desconhecida = Lista, a de antes da escolha. */
export function visaoDoSetor(gravada: string | null | undefined): VisaoDoQuadro {
  return ehVisaoDoQuadro(gravada) ? gravada : "LIST";
}
