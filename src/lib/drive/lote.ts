// As ações em lote dos Arquivos (16/12/2026, FUN-1400, decisão R7 do FUN-1335)
// — o que não depende de banco. Vários arquivos da mesma pasta são movidos,
// renomeados pelo padrão de uma regra pronta ou mandados para a lixeira de uma
// vez, com a prévia antes e o "Desfazer" depois.
//
// O que não pode ir fica como está, com o motivo na prévia, e o resto segue.

import { ARQUIVOS_POR_PAGINA_DA_EQUIPE } from "./tela";

/** A seleção é da página aberta: no máximo uma página de arquivos. */
export const MAXIMO_NO_LOTE = ARQUIVOS_POR_PAGINA_DA_EQUIPE;

/** Renomear abre e lê cada arquivo enquanto a pessoa espera: um lote menor. */
export const MAXIMO_DE_LEITURAS = 25;

export type AcaoDoLote = { tipo: "mover"; destinoId: string } | { tipo: "renomear"; padrao: string } | { tipo: "lixeira" };
export type TipoDaAcao = AcaoDoLote["tipo"];

/** Um arquivo na prévia. Com `motivo`, ele fica como está. */
export type LinhaDoLote = { arquivoId: string; nomeAntes: string; nomeDepois: string | null; motivo: string | null };

export type PreviaDoLote = { linhas: LinhaDoLote[]; avisos: string[] };

/** O nome novo de um arquivo, como a prévia mostrou: só vale se ele ainda se chama `antes`. */
export type NomeNovo = { id: string; antes: string; depois: string };

/** O que foi feito, com o que é preciso para desfazer. */
export type LoteFeito =
  | { tipo: "mover"; pastaId: string; destinoId: string; ids: string[] }
  | { tipo: "renomear"; pastaId: string; nomes: NomeNovo[] }
  /** `em` é o instante da exclusão: o "Desfazer" só tira da lixeira o que este lote pôs lá. */
  | { tipo: "lixeira"; pastaId: string; em: string; ids: string[] };

export function quantosNoLote(feito: LoteFeito): number {
  return feito.tipo === "renomear" ? feito.nomes.length : feito.ids.length;
}

/** "1 arquivo", "12 arquivos". */
export function contarArquivos(n: number): string {
  return n === 1 ? "1 arquivo" : `${n} arquivos`;
}

/** A frase do lote feito: "12 arquivos movidos para “Fiscal › 2026”." */
export function fraseDoLote(feito: LoteFeito, destino: string | null): string {
  const n = quantosNoLote(feito);
  const s = n === 1 ? "" : "s";
  if (feito.tipo === "mover") return `${contarArquivos(n)} movido${s}${destino ? ` para “${destino}”` : ""}.`;
  if (feito.tipo === "renomear") return `${contarArquivos(n)} renomeado${s}.`;
  return `${contarArquivos(n)} na lixeira.`;
}

/** Como o MySQL compara nomes: sem caixa, sem acento e sem espaço no fim. */
export function chaveDoNome(nome: string): string {
  return nome.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trimEnd();
}

/**
 * Marca o que cairia em cima de outro arquivo: o nome que já existe no destino
 * e, ao renomear, o que se repete dentro do próprio lote (fica o primeiro).
 */
export function marcarRepetidos(linhas: readonly LinhaDoLote[], ocupados: readonly string[], onde: string): LinhaDoLote[] {
  const usados = new Set(ocupados.map(chaveDoNome));
  return linhas.map((l) => {
    if (l.motivo) return l;
    const nome = l.nomeDepois ?? l.nomeAntes;
    const chave = chaveDoNome(nome);
    if (usados.has(chave)) return { ...l, motivo: `Já existe “${nome}” ${onde}.` };
    if (l.nomeDepois) usados.add(chave);
    return l;
  });
}

const ehTexto = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 191;

/** Os ids que a tela mandou, sem repetir. `null` quando não são uma lista de 1 a `maximo` ids. */
export function lerIds(bruto: unknown, maximo = MAXIMO_NO_LOTE): string[] | null {
  if (!Array.isArray(bruto) || !bruto.every(ehTexto)) return null;
  const ids = [...new Set(bruto)];
  return ids.length >= 1 && ids.length <= maximo ? ids : null;
}

/** Os nomes novos que a tela mandou. `null` quando algum está fora do formato. */
export function lerNomes(bruto: unknown): NomeNovo[] | null {
  if (!Array.isArray(bruto)) return null;
  const nomes: NomeNovo[] = [];
  for (const n of bruto as Partial<NomeNovo>[]) {
    if (!ehTexto(n?.id) || !ehTexto(n.antes) || !ehTexto(n.depois)) return null;
    nomes.push({ id: n.id, antes: n.antes, depois: n.depois });
  }
  return lerIds(nomes.map((n) => n.id))?.length === nomes.length ? nomes : null;
}

/** O lote a desfazer, conferido: ele volta da tela. */
export function lerLoteFeito(bruto: unknown): LoteFeito | null {
  const f = bruto as Record<string, unknown> | null;
  if (!f || typeof f !== "object" || !ehTexto(f.pastaId)) return null;
  if (f.tipo === "renomear") {
    const nomes = lerNomes(f.nomes);
    return nomes && { tipo: "renomear", pastaId: f.pastaId, nomes };
  }
  const ids = lerIds(f.ids);
  if (!ids) return null;
  if (f.tipo === "mover") return ehTexto(f.destinoId) ? { tipo: "mover", pastaId: f.pastaId, destinoId: f.destinoId, ids } : null;
  if (f.tipo === "lixeira") return ehTexto(f.em) && !Number.isNaN(Date.parse(f.em)) ? { tipo: "lixeira", pastaId: f.pastaId, em: f.em, ids } : null;
  return null;
}
