// Regras e De-Para do Fiscal (04/12/2026, MIG-1056 fase 4, desenho B): uma
// tela com as abas De-Para CFOP e Regras. Puro, sem Prisma.
//
// A fonte é a que o Connect já usa na escrituração local (`local/calculo.ts`,
// `cfopEfetivo`): o `depara.json` (definição -> CFOPs do fornecedor) e o
// `desempate.json` (o NCM e o padrão dos CFOPs que caem em mais de uma
// definição). O motor não expõe as regras na API (API-CONNECT §10, "fica fora
// da v1"), e por isso a tela mostra o que o Connect tem.
//
// É o porte de `regras_fiscais.py` do SPED Generator, só para os dois arquivos
// que o Connect tem: ESTE MÓDULO NÃO DECIDE NADA. Ele só lê e descreve; quem
// decide continua sendo o `cfopEfetivo`. A inversão do de-para (CFOP ->
// definição) é o que mostra os CFOPs ambíguos.
//
// Procedência: os dois arquivos não declaram a de cada regra. Desde 05/12/2026
// a anotação mora no banco (`SpedFiscalRuleSource`, como a `fontes_regras` do
// SPED Generator), pela chave estável de cada regra (o `id`: `cfop:5102`,
// `padrao:5102`, `ncm:<prefixo>:<definição>`), e o "Anotar" da aba Regras
// grava. A anotação só diz o porquê: o que a regra faz continua vindo daqui.

import depara from "./local/depara.json";
import desempate from "./local/desempate.json";

export const CAMINHO_DAS_REGRAS = "/sped-fiscal/regras";

export const ABAS_DAS_REGRAS = [
  { chave: "depara", rotulo: "De-Para CFOP" },
  { chave: "regras", rotulo: "Regras" },
] as const;
export type AbaDasRegras = (typeof ABAS_DAS_REGRAS)[number]["chave"];

/** A aba pedida no endereço; De-Para CFOP é a padrão. */
export function abaDasRegras(pedida: string | undefined | null): AbaDasRegras {
  return pedida === "regras" ? "regras" : "depara";
}

/** De-Para CFOP é a aba padrão: o endereço dela não leva `aba` (como a Fila do Executar). */
export function hrefDaAbaDasRegras(aba: AbaDasRegras): string {
  return aba === "depara" ? CAMINHO_DAS_REGRAS : `${CAMINHO_DAS_REGRAS}?aba=${aba}`;
}

export type DefinicaoDeCfop = { definicao: string; descricao: string; cfops: string[] };

type Definicoes = Record<string, { descricao: string; cfops: string[] }>;
type Desempate = { definicao_por_ncm: Record<string, string[]>; definicao_padrao: Record<string, string> };

/** As definições do de-para, pela ordem do código. */
export function definicoesDoDePara(fonte: Definicoes = depara.definicoes as Definicoes): DefinicaoDeCfop[] {
  return Object.entries(fonte)
    .map(([definicao, v]) => ({ definicao, descricao: v.descricao, cfops: [...v.cfops].sort() }))
    .sort((a, b) => Number(a.definicao) - Number(b.definicao) || a.definicao.localeCompare(b.definicao));
}

function paraBusca(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** "Filtrar por CFOP, definição ou descrição": o CFOP casa pelo começo (5102, 51…), o resto em qualquer parte. */
export function filtrarDePara(definicoes: readonly DefinicaoDeCfop[], busca: string): DefinicaoDeCfop[] {
  const termo = paraBusca(busca);
  if (!termo) return [...definicoes];
  const numero = /^[\d\s.]+$/.test(termo) ? termo.replace(/\D/g, "") : "";
  return definicoes.filter((d) =>
    paraBusca(d.descricao).includes(termo)
    || (numero !== "" && (d.definicao.startsWith(numero) || d.cfops.some((c) => c.startsWith(numero)))));
}

export type TipoDeRegra = "CFOP" | "CFOP ambíguo" | "NCM";

export type RegraFiscal = {
  id: string;
  tipo: TipoDeRegra;
  /** O que se procura: o CFOP do fornecedor ou o prefixo do NCM. */
  chave: string;
  /** O que a regra devolve: a definição (o sufixo do CFOP de entrada). */
  resultado: string;
  descricao: string;
  /** De onde a regra saiu (parecer, consulta, legislação). Nulo: sem procedência. */
  procedencia: string | null;
  /** As outras definições em que o CFOP também cai (só no tipo "CFOP"). */
  ambigua: string[];
  /** A anotação gravada pelo "Anotar": a observação, quem e quando. */
  anotacao?: AnotacaoDeProcedencia | null;
};

export type AnotacaoDeProcedencia = { fonte: string; observacao: string | null; por: string; em: string };

/** A procedência anotada no lugar do "sem procedência", pela chave da regra. */
export function comProcedencias(regras: readonly RegraFiscal[], anotacoes: ReadonlyMap<string, AnotacaoDeProcedencia>): RegraFiscal[] {
  return regras.map((r) => {
    const a = anotacoes.get(r.id);
    return a ? { ...r, procedencia: a.fonte, anotacao: a } : r;
  });
}

/** A chave pedida existe entre as regras de hoje (o "Anotar" não grava chave inventada). */
export function ehChaveDeRegra(chave: string, regras: readonly Pick<RegraFiscal, "id">[] = regrasFiscais()): boolean {
  return regras.some((r) => r.id === chave);
}

const ORDEM_DO_TIPO: Record<TipoDeRegra, number> = { CFOP: 0, "CFOP ambíguo": 1, NCM: 2 };

/**
 * As regras dos dois arquivos, como `regras_fiscais._depara_cfop` e
 * `_desempate_ncm`: o de-para invertido (um CFOP, as definições em que cai), o
 * padrão de cada CFOP ambíguo e os prefixos de NCM que desempatam.
 */
export function regrasFiscais(
  fonteDePara: Definicoes = depara.definicoes as Definicoes,
  fonteDesempate: Desempate = desempate as Desempate,
): RegraFiscal[] {
  const descricoes = new Map(Object.entries(fonteDePara).map(([d, v]) => [d, v.descricao]));
  const comDefinicao = (texto: string, definicao: string) => [texto, descricoes.get(definicao)].filter(Boolean).join(" · ");
  const porCfop = new Map<string, string[]>();
  for (const [definicao, v] of Object.entries(fonteDePara)) for (const cfop of v.cfops) porCfop.set(cfop, [...(porCfop.get(cfop) ?? []), definicao]);

  const regras: RegraFiscal[] = [];
  for (const [cfop, definicoes] of porCfop) {
    const [primeira, ...outras] = definicoes;
    regras.push({
      id: `cfop:${cfop}`, tipo: "CFOP", chave: cfop,
      resultado: definicoes.join(" ou "),
      descricao: outras.length ? "Cai em mais de uma definição: o desempate por NCM ou o padrão decide" : descricoes.get(primeira) ?? "",
      procedencia: null, ambigua: outras,
    });
  }
  for (const [cfop, definicao] of Object.entries(fonteDesempate.definicao_padrao ?? {})) {
    regras.push({ id: `padrao:${cfop}`, tipo: "CFOP ambíguo", chave: cfop, resultado: definicao, descricao: comDefinicao("Padrão quando o NCM não casa com nenhum prefixo", definicao), procedencia: null, ambigua: [] });
  }
  for (const [definicao, prefixos] of Object.entries(fonteDesempate.definicao_por_ncm ?? {})) for (const prefixo of prefixos) {
    regras.push({ id: `ncm:${prefixo}:${definicao}`, tipo: "NCM", chave: prefixo, resultado: definicao, descricao: comDefinicao("O NCM que começa com este prefixo resolve o CFOP ambíguo", definicao), procedencia: null, ambigua: [] });
  }
  return regras.sort((a, b) => ORDEM_DO_TIPO[a.tipo] - ORDEM_DO_TIPO[b.tipo] || a.chave.localeCompare(b.chave));
}

/** Os números do alto da aba Regras. Chave ambígua é o CFOP que cai em mais de uma definição. */
export function resumoDasRegras(regras: readonly RegraFiscal[]) {
  return {
    regras: regras.length,
    semProcedencia: regras.filter((r) => !r.procedencia?.trim()).length,
    ambiguas: regras.filter((r) => r.tipo === "CFOP" && r.ambigua.length > 0).length,
  };
}
