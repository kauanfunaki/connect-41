// Os endereços da folha de uma competência (09/12/2026, MEL-1280). Puro.

/** As etapas da folha (escolha CD1): Lançar · Conferir · Fechar. */
export type Etapa = "lancar" | "conferir" | "fechar";

/** O que a URL da folha carrega. */
export type ParametrosDaFolha = {
  etapa?: string;
  /** O holerite aberto no painel ao lado (personId). */
  holerite?: string;
  /** O nome antigo do holerite aberto (links de antes de 09/12/2026). */
  pessoa?: string;
  /** A janela aberta por cima da folha. */
  janela?: string;
  busca?: string;
  origem?: string;
  rubrica?: string;
  agrupar?: string;
};

/**
 * A etapa pedida na URL, com os nomes antigos: `abrir` e `eventos` são o
 * Lançar de hoje; `calcular` cai no Conferir quando a folha já foi calculada
 * (é onde estava o resultado) e no Lançar quando não.
 */
export function etapaDaUrl(pedida: string | undefined, calculada: boolean): Etapa | null {
  if (pedida === "lancar" || pedida === "abrir" || pedida === "eventos") return "lancar";
  if (pedida === "calcular") return calculada ? "conferir" : "lancar";
  if (pedida === "conferir" || pedida === "fechar") return pedida;
  return null;
}

/** O endereço da folha com os parâmetros dados (vazios ficam de fora). */
export function hrefDaFolha(id: string, p: Record<string, string | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `/dp2/competencia/${id}?${s}` : `/dp2/competencia/${id}`;
}
