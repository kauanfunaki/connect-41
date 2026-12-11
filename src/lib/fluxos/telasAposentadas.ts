// As telas que saíram do Connect, e a que ficou no lugar (08/12/2026, BUG-1273).
// Puro, sem import.
//
// A etapa de um fluxo guarda o endereço da tela ("Abrir no Connect"). As três
// abaixo eram de módulos que o DP único apagou (MIG-1173, etapas 2 e 5): o
// fluxo salvo com elas não salvava mais ("A tela de X não é uma tela do
// Connect.") e perdia o botão. Agora a leitura troca pelo endereço novo — o
// mesmo par do `next.config.ts` —, e o próximo salvar grava o novo.
//
// As telas do DP perderam o "2" do endereço em 10/12/2026 (MEL-1320): a
// etapa gravada com `/dp2/…` passa a `/dp/…` pela mesma leitura
// (`PREFIXOS_APOSENTADOS`), como o redirect do `next.config.ts`.

export const TELAS_APOSENTADAS: Readonly<Record<string, string>> = {
  // DP › Admissões (dp_colaboradores) → DP › Colaboradores.
  "/admissoes": "/dp/colaboradores",
  // DP › Afastamentos (dp_afastamentos) → o S-2230 em DP › eSocial.
  "/afastamentos": "/dp/esocial",
  // Recrutamento › Quadro de pessoal (recrutamento_colaboradores_clientes) → DP › Colaboradores.
  "/colaboradores-clientes": "/dp/colaboradores",
};

/** Começos de endereço que mudaram: o resto do caminho (e a query) segue igual. */
export const PREFIXOS_APOSENTADOS: ReadonlyArray<readonly [antigo: string, novo: string]> = [
  // As telas do DP: /dp2/ferias → /dp/ferias (10/12/2026, MEL-1320).
  ["/dp2", "/dp"],
];

/** O endereço de hoje da tela: o novo, se ela saiu ou mudou de endereço; senão, o mesmo. */
export function telaAtual(href: string): string {
  if (Object.prototype.hasOwnProperty.call(TELAS_APOSENTADAS, href)) return TELAS_APOSENTADAS[href];
  for (const [antigo, novo] of PREFIXOS_APOSENTADOS) {
    const depois = href.charAt(antigo.length);
    if (href.startsWith(antigo) && (depois === "" || "/?#".includes(depois))) {
      return novo + href.slice(antigo.length);
    }
  }
  return href;
}
