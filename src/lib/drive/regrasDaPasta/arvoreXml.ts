// O XML como árvore, para os leitores das regras que precisam de campos que o
// `lerXmlFiscal` (src/lib/fiscal/xml.ts) não devolve: o bloco que diz quem
// emitiu (MDF-e e eventos inclusive) e as tags que vão no DANFE e no DACTE
// (17/12/2026, FUN-1420). Mesmas opções do leitor fiscal: sem prefixo de
// namespace, atributo com "@" e tudo como texto.
//
// XML com DTD ou entidade própria é recusado: nenhum documento fiscal usa, e é
// por ali que um arquivo pequeno vira um enorme na memória.

import { XMLParser } from "fast-xml-parser";

export type No = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  removeNSPrefix: true,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
});

export function ehNo(v: unknown): v is No {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** A raiz do XML, ou `null` quando não abre. */
export function abrirXml(xml: string): No | null {
  if (!xml.trim() || /<!\s*(DOCTYPE|ENTITY)\b/i.test(xml)) return null;
  try {
    const arvore: unknown = parser.parse(xml, true);
    return ehNo(arvore) ? arvore : null;
  } catch {
    return null;
  }
}

/** Todos os filhos com o nome. */
export function filhos(no: unknown, nome: string): unknown[] {
  if (!ehNo(no)) return [];
  const v = no[nome];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}

/** O primeiro filho de cada nome do caminho. */
export function em(no: unknown, ...nomes: string[]): unknown {
  let atual = no;
  for (const n of nomes) {
    atual = filhos(atual, n)[0];
    if (atual === undefined) return undefined;
  }
  return atual;
}

/** O texto da tag no fim do caminho, "" quando não há. */
export function txt(no: unknown, ...nomes: string[]): string {
  const v = em(no, ...nomes);
  if (typeof v === "string") return v.trim();
  if (ehNo(v) && typeof v["#text"] === "string") return v["#text"].trim();
  return "";
}

/** A primeira tag com um dos nomes, na ordem do arquivo, e o nome dela. */
export function acharPrimeira(no: unknown, nomes: ReadonlySet<string>): { nome: string; no: unknown } | null {
  if (!ehNo(no)) return null;
  for (const [nome, v] of Object.entries(no)) {
    if (nome.startsWith("@")) continue;
    for (const filho of Array.isArray(v) ? v : [v]) {
      if (nomes.has(nome)) return { nome, no: filho };
      const dentro = acharPrimeira(filho, nomes);
      if (dentro) return dentro;
    }
  }
  return null;
}
