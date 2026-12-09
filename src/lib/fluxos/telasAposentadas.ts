// As telas que saíram do Connect, e a que ficou no lugar (08/12/2026, BUG-1273).
// Puro, sem import.
//
// A etapa de um fluxo guarda o endereço da tela ("Abrir no Connect"). As três
// abaixo eram de módulos que o DP único apagou (MIG-1173, etapas 2 e 5): o
// fluxo salvo com elas não salvava mais ("A tela de X não é uma tela do
// Connect.") e perdia o botão. Agora a leitura troca pelo endereço novo — o
// mesmo par do `next.config.ts` —, e o próximo salvar grava o novo.

export const TELAS_APOSENTADAS: Readonly<Record<string, string>> = {
  // DP › Admissões (dp_colaboradores) → DP › Colaboradores.
  "/admissoes": "/dp2/colaboradores",
  // DP › Afastamentos (dp_afastamentos) → o S-2230 em DP › eSocial.
  "/afastamentos": "/dp2/esocial",
  // Recrutamento › Quadro de pessoal (recrutamento_colaboradores_clientes) → DP › Colaboradores.
  "/colaboradores-clientes": "/dp2/colaboradores",
};

/** O endereço de hoje da tela: o novo, se ela saiu; senão, o mesmo. */
export function telaAtual(href: string): string {
  return Object.prototype.hasOwnProperty.call(TELAS_APOSENTADAS, href) ? TELAS_APOSENTADAS[href] : href;
}
