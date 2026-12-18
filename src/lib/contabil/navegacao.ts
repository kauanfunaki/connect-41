import type { Lancamento } from "./lancamentos";
export const AREAS_CONTABEIS = [
  ["visao", "Visão geral"], ["entradas", "Notas de entrada"], ["pendencias", "Pendências"],
  ["regras", "Regras do de-para"], ["lancamentos", "Lançamentos"], ["configuracao", "Plano e contas"],
  ["pagamentos", "Fora da regra"], ["pagamentos-lancados", "Lançamentos prontos"], ["documentos-lidos", "Documentos"], ["enviar-pagamentos", "Documentos"], ["regras-pagamentos", "Regras dos pagamentos"],
  ["saidas", "Saídas"], ["lote", "O ano"], ["dominio", "Contra a Domínio"], ["historicos", "Históricos da Domínio"],
] as const;
export const AREAS_CONTRIBUICOES = [
  ["visao", "Visão geral"], ["fechamento", "Fechamento e conferência"], ["apuracao", "Apuração e créditos"],
  ["parametros", "Parâmetros e ajustes"], ["gerar", "Gerar e acompanhar"], ["arquivos", "Arquivos e histórico"],
] as const;
export function grupoContabil(params: Record<string, string | undefined>) {
  if (params.aba === "contribuicoes") return "contribuicoes";
  if (params.grupo === "depara" || params.grupo === "lancamentos") return params.grupo;
  const secao = params.secao ?? params.ver;
  return ["lancamentos", "entradas", "fora", "visao"].includes(secao ?? "") ? "lancamentos" : "depara";
}
// De-para e lançamentos como um trabalho em etapas, na ordem do mês
// (03/11/2026), como o SPED ICMS/IPI: ver o que entrou, tratar o que ficou
// sem regra, criar a regra e baixar a planilha da Domínio. Cada etapa reúne
// as seções que já existiam; a primeira é a que a etapa abre. Saídas e o
// lote do ano vieram do painel do motor (passos 6 e 7, 03/11/2026).
//
// Os passos viraram telas do menu (18/12/2026, MIG-1085, menu B): o grupo
// "Lançamentos Domínio" do Contábil abre os sete, com os nomes e a ordem do
// /contabil do SPED Generator. As seções de cada passo são as abas da tela.
export const ETAPAS_DO_CONTABIL = [
  { chave: "entradas", rotulo: "O que sobe e o que não sobe", resumo: "As entradas do mês contra o que a Domínio já tem.", secoes: [["entradas", "Notas de entrada"], ["dominio", "Contra a Domínio"]] },
  { chave: "pendencias", rotulo: "Pendências", resumo: "As notas que ficaram fora do de-para.", secoes: [["pendencias", "Pendências"]] },
  { chave: "depara", rotulo: "De-para contábil", resumo: "As regras de conta, os históricos e o plano da Domínio.", secoes: [["regras", "Regras"], ["historicos", "Históricos da Domínio"], ["configuracao", "Plano e contas"]] },
  { chave: "lancamentos", rotulo: "Relatório de lançamentos", resumo: "A planilha no modelo da Domínio.", secoes: [["lancamentos", "Lançamentos"], ["visao", "Resumo"]] },
  // O passo 5 do motor (03/11/2026): RPA, recibos, contratos e as faturas do
  // BPO, lidos dos documentos enviados aqui. As contas-modelo ficam em Plano e contas.
  // Abas com os nomes do SPED Generator e o documento ao lado (18/12/2026, MIG-1085, desenho C).
  { chave: "pagamentos", rotulo: "Pagamentos sem nota", resumo: "RPA, recibos, contratos e faturas do BPO.", secoes: [["pagamentos", "Fora da regra"], ["pagamentos-lancados", "Lançamentos prontos"], ["documentos-lidos", "Documentos"], ["regras-pagamentos", "Regras"]] },
  { chave: "saidas", rotulo: "Saídas", resumo: "O faturamento do mês, um lançamento por dia.", secoes: [["saidas", "Saídas"]] },
  { chave: "lote", rotulo: "Geração em lote", resumo: "O ano mês a mês e o ZIP para a Domínio.", secoes: [["lote", "O ano"]] },
] as const;
export type EtapaDoContabil = (typeof ETAPAS_DO_CONTABIL)[number];
export const SECOES_DO_CONTABIL: readonly string[] = ETAPAS_DO_CONTABIL.flatMap((e) => e.secoes.map(([id]) => id));
/** Seções que saíram e o lugar delas agora: o link antigo abre a aba certa. */
export const SECOES_ANTIGAS: Readonly<Record<string, string>> = { "enviar-pagamentos": "documentos-lidos" };
export function etapaDaSecao(secao: string): EtapaDoContabil {
  const atual = SECOES_ANTIGAS[secao] ?? secao;
  return ETAPAS_DO_CONTABIL.find((e) => e.secoes.some(([id]) => id === atual)) ?? ETAPAS_DO_CONTABIL[0];
}
export function secoesDoGrupo(grupo: string): readonly (readonly [string, string])[] {
  if (grupo === "contribuicoes") return [
    ["gerar", "Gerar e acompanhar"], ["arquivos", "Arquivos e histórico"],
    ["fechamento", "Fechamento e conferência"], ["apuracao", "Apuração e créditos"],
    ["parametros", "Parâmetros e ajustes"], ["visao", "Resumo"],
  ];
  if (grupo === "lancamentos") return [["lancamentos", "Lançamentos"], ["entradas", "Notas de entrada"], ["visao", "Resumo"]];
  return [["regras", "Regras"], ["pendencias", "Pendências"], ["configuracao", "Plano e contas"]];
}
export function areaContabil(params: Record<string, string | undefined>) {
  const areas = params.aba === "contribuicoes" ? AREAS_CONTRIBUICOES : AREAS_CONTABEIS;
  const pedida = params.secao ?? (params.ver === "fora" ? "entradas" : params.ver);
  return areas.find(([id]) => id === pedida)?.[0] ?? "visao";
}
export type FiltrosContabeis = { q?: string; tipo?: string; cfop?: string; situacao?: string; origem?: string; imobilizado?: string };
export function filtrarLancamentos<T extends Lancamento>(linhas: T[], f: FiltrosContabeis): T[] {
  const q = (f.q ?? "").toLocaleLowerCase("pt-BR").trim();
  return linhas.filter((l) => (!q || [l.nomeFornecedor, l.cnpjFornecedor, l.numero, l.historico, l.debito, l.credito].some((s) => s.toLocaleLowerCase("pt-BR").includes(q))) &&
    (!f.tipo || l.tipo === f.tipo) && (!f.cfop || l.cfop === f.cfop) &&
    (!f.origem || l.origemDoCredito === f.origem) && (f.imobilizado !== "1" || l.imobilizado));
}
