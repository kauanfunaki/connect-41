// O mapeamento das contas da Domínio para as linhas do Balanço e da DRE (18/12/2026, FUN-1467): o
// ARQUIVO ÚNICO de regras das demonstrações. Quem precisar ajustar o plano de um cliente mexe aqui.
//
// Premissas (o setor Contábil não respondeu; ficou o padrão mais seguro, e cada uma está escrita):
// - O plano é o padrão da Domínio, o mesmo que a Revisão do fechamento já confere
//   (`src/lib/revisao-contabil/motor/balancete.ts`, `GROUP_NAMES`): 1 Ativo (1.1 circulante, 1.2 não
//   circulante), 2 Passivo (2.1 circulante, 2.2 não circulante, 2.3 patrimônio líquido). Todo outro
//   grupo de primeiro nível (3, 4, 5...) é conta de resultado.
// - O nome do grupo vence o código: se o plano da empresa puser o PL em 2.4, o grupo de segundo nível
//   chamado "Patrimônio líquido" é que vale. O código só decide quando nenhum nome bate.
// - A linha da DRE não sai do código, porque a Domínio não fixa a ordem dos grupos de resultado (há
//   plano com 3 = Receitas e 4 = Custos e despesas, e plano com 3 = Contas de resultado e tudo dentro):
//   sai do NOME da conta e, se ele não disser nada, do nome do grupo mais próximo acima dela. A conta
//   que nenhum nome classifica vai para "Sem classificação", aparece num aviso e continua somando no
//   lucro líquido — o lucro bate com o balancete de qualquer jeito.
// - `porPrefixo` passa por cima dos nomes, para o plano de um cliente que fuja do padrão. Começa vazio.

import { semAcento } from "./regras";

/** Os grupos do Balanço. */
export type GrupoDoBalanco = "ativoCirculante" | "ativoNaoCirculante" | "passivoCirculante" | "passivoNaoCirculante" | "patrimonioLiquido";

/** O código padrão de cada grupo no plano da Domínio (e os de topo do Ativo e do Passivo). */
export const CODIGO_PADRAO = {
  ativo: "1",
  passivo: "2",
  ativoCirculante: "1.1",
  ativoNaoCirculante: "1.2",
  passivoCirculante: "2.1",
  passivoNaoCirculante: "2.2",
  patrimonioLiquido: "2.3",
} as const;

/** O nome que acha o grupo de segundo nível, quando o código do plano não é o padrão. */
export const NOME_DO_GRUPO: Record<GrupoDoBalanco, RegExp> = {
  ativoCirculante: /^ATIVO CIRCULANTE$/,
  ativoNaoCirculante: /^ATIVO NAO[ -]?CIRCULANTE$|^ATIVO PERMANENTE$|^REALIZAVEL A LONGO PRAZO$/,
  passivoCirculante: /^PASSIVO CIRCULANTE$/,
  passivoNaoCirculante: /^PASSIVO NAO[ -]?CIRCULANTE$|^EXIGIVEL A LONGO PRAZO$/,
  patrimonioLiquido: /^PATRIMONIO LIQUIDO$/,
};

/** O nome do grupo que o Connect criou quando o arquivo não trouxe a sintética. */
export const NOME_PADRAO_DO_GRUPO: Record<string, string> = {
  "1": "Ativo",
  "1.1": "Ativo circulante",
  "1.2": "Ativo não circulante",
  "2": "Passivo",
  "2.1": "Passivo circulante",
  "2.2": "Passivo não circulante",
  "2.3": "Patrimônio líquido",
};

/** As linhas da DRE em que uma conta de resultado cai. */
export const LINHAS_DA_DRE = ["receitaBruta", "deducoes", "custos", "despesasOperacionais", "outrasOperacionais", "resultadoFinanceiro", "irCsll", "semClassificacao"] as const;
export type LinhaDaDre = (typeof LINHAS_DA_DRE)[number];

/**
 * As regras pelo nome, na ordem em que são testadas num mesmo nome (a primeira que bate vence): o
 * imposto sobre o lucro antes de "despesa", a dedução antes de "receita", o financeiro antes dos dois.
 */
export const REGRAS_DA_DRE: readonly { linha: Exclude<LinhaDaDre, "semClassificacao">; padrao: RegExp }[] = [
  { linha: "irCsll", padrao: /\bIRPJ\b|\bCSLL\b|IMPOSTO DE RENDA|CONTRIBUICAO SOCIAL SOBRE (O )?LUCRO|PROVISAO PARA (O )?(IR|IMPOSTO DE RENDA|CSLL|CONTRIBUICAO SOCIAL)\b/ },
  { linha: "deducoes", padrao: /DEDUC|DEVOLUC|ABATIMENTO|VENDAS CANCELADAS|CANCELAMENTO|IMPOSTOS? (E CONTRIBUICOES )?(INCIDENTES )?SOBRE (AS )?(VENDAS|RECEITA|FATURAMENTO|SERVICOS)/ },
  { linha: "resultadoFinanceiro", padrao: /FINANCEIR|JUROS|RENDIMENTOS? DE APLICAC|VARIAC(AO|OES) (MONETARIA|CAMBIA)|DESCONTOS? (OBTIDOS?|CONCEDIDOS?)|TARIFAS? BANCARIA|IOF\b/ },
  { linha: "custos", padrao: /\bCUSTOS?\b|\bCMV\b|\bCPV\b|\bCSP\b/ },
  { linha: "outrasOperacionais", padrao: /OUTRAS RECEITAS|OUTRAS DESPESAS|OUTROS RESULTADOS|NAO OPERACIONA|GANHOS? (NA|DE) (VENDA|ALIENAC)|PERDAS? (NA|DE) (VENDA|ALIENAC)|EQUIVALENCIA PATRIMONIAL/ },
  { linha: "receitaBruta", padrao: /RECEITA|FATURAMENTO|VENDAS? DE|PRESTACAO DE SERVICOS?/ },
  { linha: "despesasOperacionais", padrao: /DESPESA/ },
];

/** O ajuste do plano de um cliente: o prefixo da classificação e a linha. O prefixo mais longo vence. */
export type MapeamentoDaDre = { porPrefixo: readonly { prefixo: string; linha: LinhaDaDre }[] };
export const MAPEAMENTO_PADRAO: MapeamentoDaDre = { porPrefixo: [] };

/** O nome para as regras: sem acento, em maiúsculas, sem o "(-)" e com um espaço só. */
export function nomeParaRegra(descricao: string): string {
  return semAcento(descricao)
    .toUpperCase()
    .replace(/^\s*\(\s*[-+]\s*\)\s*/, "")
    .replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A linha da DRE pelo nome, ou `null` se nenhuma regra bate. */
export function linhaPeloNome(descricao: string): Exclude<LinhaDaDre, "semClassificacao"> | null {
  const nome = nomeParaRegra(descricao);
  if (!nome) return null;
  return REGRAS_DA_DRE.find((r) => r.padrao.test(nome))?.linha ?? null;
}

/**
 * A linha de uma conta de resultado: o prefixo do mapeamento da empresa; senão o nome da própria
 * conta; senão o do grupo mais próximo acima dela (`nomesAcima`, do pai para a raiz).
 */
export function linhaDaConta(classificacao: string, descricao: string, nomesAcima: readonly string[], mapeamento: MapeamentoDaDre = MAPEAMENTO_PADRAO): LinhaDaDre {
  const porPrefixo = [...mapeamento.porPrefixo]
    .filter((p) => classificacao === p.prefixo || classificacao.startsWith(p.prefixo + "."))
    .sort((a, b) => b.prefixo.length - a.prefixo.length)[0];
  if (porPrefixo) return porPrefixo.linha;
  for (const nome of [descricao, ...nomesAcima]) {
    const linha = linhaPeloNome(nome);
    if (linha) return linha;
  }
  return "semClassificacao";
}

/** O grupo das disponibilidades (o caixa da DFC), pelo nome, dentro do Ativo circulante. */
export const NOME_DO_DISPONIVEL = /^(?:DISPONI|CAIXA E EQUIVALENTES)/;
/** A depreciação, amortização ou exaustão acumulada, dentro do Ativo não circulante. */
export const NOME_DA_DEPRECIACAO = /DEPRECIAC|AMORTIZAC|EXAUST/;
/** Os lucros ou prejuízos acumulados (a DLPA), dentro do PL. */
export const NOME_DOS_LUCROS_ACUMULADOS = /(LUCROS?|PREJUIZOS?|RESULTADOS?)\b.*\bACUMULAD/;
