// A tela Documentos do Fiscal, com uma aba por tipo (06/12/2026, MEL-1132,
// decisão 2, alternativa A). Puro.
//
// Eram três telas: o acervo de NF-e e CT-e (/documentos-fiscais, com a
// conferência de uma lista de chaves), a NFS-e (/sped-fiscal/nfse) e os
// Contratos e recibos da Classificação (/sped-fiscal/classificacao?vista=apoio),
// mais os XML recusados num botão do alto. Agora é uma tela só, com as abas
// abaixo do título. Cada aba continua com as colunas, os filtros e as ações de
// antes, e obedece ao módulo de antes: sem o módulo, a aba não aparece.
//
// A consulta de CT-e (ao vivo no SPED, sem acervo) era um item do "Mais ações"
// que abria /documentos-fiscais/cte; desde 07/12/2026 (Notion 07/12, ponto 20)
// é a aba "Consultar CT-e", logo depois do acervo de NF-e e CT-e.

export const CAMINHO_DOS_DOCUMENTOS = "/documentos-fiscais";

export const ABAS_DOS_DOCUMENTOS = [
  { chave: "nfe", rotulo: "NF-e e CT-e", modulo: "fiscal_documentos" },
  { chave: "cte", rotulo: "Consultar CT-e", modulo: "fiscal_documentos" },
  { chave: "nfse", rotulo: "NFS-e", modulo: "fiscal_acervo" },
  { chave: "contratos", rotulo: "Contratos e recibos", modulo: "fiscal_classificacao" },
  { chave: "recusados", rotulo: "Recusados", modulo: "fiscal_documentos" },
  { chave: "chaves", rotulo: "Conferir chaves", modulo: "fiscal_documentos" },
] as const;

export type AbaDosDocumentos = (typeof ABAS_DOS_DOCUMENTOS)[number]["chave"];
export type ModuloDosDocumentos = (typeof ABAS_DOS_DOCUMENTOS)[number]["modulo"];

/** As abas que a pessoa vê, na ordem da tela, a partir dos módulos que ela abre. */
export function abasVisiveisDosDocumentos(modulos: Partial<Record<ModuloDosDocumentos, boolean>>): AbaDosDocumentos[] {
  return ABAS_DOS_DOCUMENTOS.filter((a) => modulos[a.modulo]).map((a) => a.chave);
}

/**
 * A aba pedida na URL. "documentos" é o nome antigo da primeira aba. Aba que a
 * pessoa não vê (ou desconhecida) abre a primeira que ela vê; sem nenhuma, `null`.
 */
export function abaDosDocumentos(pedida: string | undefined, visiveis: readonly AbaDosDocumentos[]): AbaDosDocumentos | null {
  const aba = pedida === "documentos" ? "nfe" : pedida;
  return visiveis.find((v) => v === aba) ?? visiveis[0] ?? null;
}

type Params = Record<string, string | string[] | undefined>;
const primeiro = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const MES = /^\d{4}-\d{2}$/;

/**
 * O endereço de uma aba, levando o recorte que vale em todas: a empresa, a
 * raiz do CNPJ e a competência (só o mês; o ano inteiro é recorte de outras
 * telas). Os filtros de uma aba (tipo, destino, busca, página) ficam nela.
 */
export function hrefDaAbaDosDocumentos(aba: AbaDosDocumentos, recorte: { empresa?: string | null; raiz?: string | null; competencia?: string | null } = {}): string {
  const q = new URLSearchParams();
  if (aba !== "nfe") q.set("aba", aba);
  if (recorte.empresa) q.set("empresa", recorte.empresa);
  if (recorte.raiz && /^\d{8}$/.test(recorte.raiz)) q.set("raiz", recorte.raiz);
  if (recorte.competencia && MES.test(recorte.competencia)) q.set("competencia", recorte.competencia);
  const s = q.toString();
  return s ? `${CAMINHO_DOS_DOCUMENTOS}?${s}` : CAMINHO_DOS_DOCUMENTOS;
}

/**
 * Endereço antigo → a aba nova, com os parâmetros de antes. `renomear` troca o
 * nome de um parâmetro (a aba interna da NFS-e vira `secao`) ou, com `null`,
 * tira (a `vista=apoio` da Classificação).
 */
export function enderecoNaAba(aba: AbaDosDocumentos, params: Params, renomear: Record<string, string | null> = {}): string {
  const q = new URLSearchParams();
  if (aba !== "nfe") q.set("aba", aba);
  for (const [chave, valor] of Object.entries(params)) {
    const v = primeiro(valor);
    if (v === undefined || v === "") continue;
    const nome = chave in renomear ? renomear[chave] : chave;
    if (nome === null || nome === "aba") continue;
    q.set(nome, v);
  }
  return `${CAMINHO_DOS_DOCUMENTOS}?${q}`;
}
