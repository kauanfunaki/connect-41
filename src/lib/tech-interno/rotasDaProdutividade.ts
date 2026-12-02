// Os endereços da Produtividade da Tech (05/11/2026). O módulo segue sendo o
// `tech_github_contributions`; o endereço é do módulo, sem o setor (decisão de
// 04/11), e o `/github` antigo redireciona (next.config.ts).
//
// De 09/11 a 02/12/2026 foram duas abas, Pessoas e GitHub. Desde 02/12/2026
// (melhoria-956, P7 alternativa D) a Produtividade é só o GitHub do time: o
// que cada pessoa entregou — e o GitHub dela — mora no Resumo do Controle
// interno, com o filtro de Pessoa. Os endereços de Pessoas redirecionam para
// lá; Times e cores passou para dentro do GitHub. Sem abas.

export const ROTA_PRODUTIVIDADE = "/produtividade";

export const ROTAS_DA_PRODUTIVIDADE = {
  github: `${ROTA_PRODUTIVIDADE}/github`,
} as const;
export type AbaDaProdutividade = keyof typeof ROTAS_DA_PRODUTIVIDADE;

/** Onde o que era a aba Pessoas mora agora (melhoria-956). */
export const ROTA_DO_RESUMO_POR_PESSOA = "/controle-interno/resumo";

/**
 * As telas que leem o GitHub, por visão do painel cliente: o Geral é a tela
 * da Produtividade; repositórios e times são telas de dentro, abertas por
 * botão.
 */
export const ROTAS_DO_GITHUB = {
  general: ROTAS_DA_PRODUTIVIDADE.github,
  repositories: `${ROTAS_DA_PRODUTIVIDADE.github}/repositorios`,
  teams: `${ROTAS_DA_PRODUTIVIDADE.github}/times`,
} as const;
