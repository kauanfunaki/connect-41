// As ações em lote dos Arquivos (16/12/2026, FUN-1400, decisão R7 do FUN-1335)
// — o que não depende de banco. Vários arquivos da mesma pasta são movidos,
// renomeados pelo padrão de uma regra pronta ou mandados para a lixeira de uma
// vez, com a prévia antes e o "Desfazer" depois.
//
// O que não pode ir fica como está, com o motivo na prévia, e o resto segue.

import { ARQUIVOS_POR_PAGINA_DA_EQUIPE } from "./tela";

/** A seleção é da página aberta: no máximo uma página de arquivos. */
export const MAXIMO_NO_LOTE = ARQUIVOS_POR_PAGINA_DA_EQUIPE;

/**
 * Quantas pastas entram num lote (18/12/2026, MEL-1476, F1: as pastas também
 * se marcam, para mover e baixar). As pastas vêm todas no topo de cada página.
 */
export const MAXIMO_DE_PASTAS_NO_LOTE = 200;

/** Renomear abre e lê cada arquivo enquanto a pessoa espera: um lote menor. */
export const MAXIMO_DE_LEITURAS = 25;

export type AcaoDoLote = { tipo: "mover"; destinoId: string } | { tipo: "renomear"; padrao: string } | { tipo: "lixeira" };
export type TipoDaAcao = AcaoDoLote["tipo"];

/** Um arquivo na prévia (ou uma pasta, com `pasta`; o id vai em `arquivoId`). Com `motivo`, fica como está. */
export type LinhaDoLote = { arquivoId: string; nomeAntes: string; nomeDepois: string | null; motivo: string | null; pasta?: boolean };

export type PreviaDoLote = { linhas: LinhaDoLote[]; avisos: string[] };

/** O nome novo de um arquivo, como a prévia mostrou: só vale se ele ainda se chama `antes`. */
export type NomeNovo = { id: string; antes: string; depois: string };

/** O que foi feito, com o que é preciso para desfazer. */
export type LoteFeito =
  /**
   * `pastas`: as subpastas que foram junto (desde 18/12/2026, MEL-1476).
   * `origens`: de onde saiu cada item que não estava na própria pasta aberta —
   * com a setinha ▸ (MEL-1477, E1), a seleção junta itens de pastas de dentro.
   */
  | { tipo: "mover"; pastaId: string; destinoId: string; ids: string[]; pastas?: string[]; origens?: Record<string, string> }
  | { tipo: "renomear"; pastaId: string; nomes: NomeNovo[] }
  /** `em` é o instante da exclusão: o "Desfazer" só tira da lixeira o que este lote pôs lá. */
  | { tipo: "lixeira"; pastaId: string; em: string; ids: string[] };

export function quantosNoLote(feito: LoteFeito): number {
  if (feito.tipo === "renomear") return feito.nomes.length;
  return feito.ids.length + (feito.tipo === "mover" ? (feito.pastas?.length ?? 0) : 0);
}

/** "1 arquivo", "12 arquivos". */
export function contarArquivos(n: number): string {
  return n === 1 ? "1 arquivo" : `${n} arquivos`;
}

/** "2 pastas e 3 arquivos", "1 pasta", "4 arquivos": o que a seleção tem. */
export function contarItensDoLote(pastas: number, arquivos: number): string {
  const p = pastas === 1 ? "1 pasta" : `${pastas} pastas`;
  if (pastas === 0) return contarArquivos(arquivos);
  return arquivos === 0 ? p : `${p} e ${contarArquivos(arquivos)}`;
}

/** A frase do lote feito: "12 arquivos movidos para “Fiscal › 2026”." */
export function fraseDoLote(feito: LoteFeito, destino: string | null): string {
  const n = quantosNoLote(feito);
  const s = n === 1 ? "" : "s";
  if (feito.tipo === "mover") {
    const pastas = feito.pastas?.length ?? 0;
    // "1 pasta movida", "2 pastas e 1 arquivo movidos": o feminino só com pastas sozinhas.
    const fim = pastas > 0 && feito.ids.length === 0 ? `movida${s}` : `movido${s}`;
    return `${contarItensDoLote(pastas, feito.ids.length)} ${fim}${destino ? ` para “${destino}”` : ""}.`;
  }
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

/** Os ids que a tela mandou, sem repetir. `null` quando não são uma lista de `minimo` (1) a `maximo` ids. */
export function lerIds(bruto: unknown, maximo = MAXIMO_NO_LOTE, minimo = 1): string[] | null {
  if (!Array.isArray(bruto) || !bruto.every(ehTexto)) return null;
  const ids = [...new Set(bruto)];
  return ids.length >= minimo && ids.length <= maximo ? ids : null;
}

/** Os arquivos e as pastas da seleção (F1): cada lista pode vir vazia, mas não as duas. */
export function lerSelecao(arquivos: unknown, pastas: unknown): { arquivos: string[]; pastas: string[] } | null {
  const a = lerIds(arquivos ?? [], MAXIMO_NO_LOTE, 0);
  const p = lerIds(pastas ?? [], MAXIMO_DE_PASTAS_NO_LOTE, 0);
  return a && p && a.length + p.length > 0 ? { arquivos: a, pastas: p } : null;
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

/**
 * De onde saiu cada item movido (E1): só os ids do lote, cada um com o id da
 * pasta de antes. `null` quando veio fora do formato; `{}` sem nada.
 */
export function lerOrigens(bruto: unknown, ids: readonly string[]): Record<string, string> | null {
  if (bruto === undefined || bruto === null) return {};
  if (typeof bruto !== "object" || Array.isArray(bruto)) return null;
  const validos = new Set(ids);
  const saida: Record<string, string> = {};
  for (const [id, de] of Object.entries(bruto as Record<string, unknown>)) {
    if (!validos.has(id) || !ehTexto(de)) return null;
    saida[id] = de;
  }
  return saida;
}

/**
 * A pasta marcada que já leva o item junto (E1): a do próprio item ou uma acima
 * dela, parando na pasta aberta (`raizId`, que não conta). Marcar "2026" e um
 * arquivo de dentro dela move o arquivo uma vez só, com a pasta.
 */
export function pastaQueLeva(
  folderId: string | null,
  marcadas: ReadonlySet<string>,
  pai: (id: string) => string | null | undefined,
  raizId: string
): string | null {
  const vistas = new Set<string>();
  for (let id = folderId; id && id !== raizId && !vistas.has(id); id = pai(id) ?? null) {
    vistas.add(id);
    if (marcadas.has(id)) return id;
  }
  return null;
}

/** O lote a desfazer, conferido: ele volta da tela. */
export function lerLoteFeito(bruto: unknown): LoteFeito | null {
  const f = bruto as Record<string, unknown> | null;
  if (!f || typeof f !== "object" || !ehTexto(f.pastaId)) return null;
  if (f.tipo === "renomear") {
    const nomes = lerNomes(f.nomes);
    return nomes && { tipo: "renomear", pastaId: f.pastaId, nomes };
  }
  if (f.tipo === "mover") {
    const sel = lerSelecao(f.ids, f.pastas);
    if (!sel || !ehTexto(f.destinoId)) return null;
    const origens = lerOrigens(f.origens, [...sel.arquivos, ...sel.pastas]);
    if (!origens) return null;
    return {
      tipo: "mover",
      pastaId: f.pastaId,
      destinoId: f.destinoId,
      ids: sel.arquivos,
      ...(sel.pastas.length ? { pastas: sel.pastas } : {}),
      ...(Object.keys(origens).length ? { origens } : {}),
    };
  }
  const ids = lerIds(f.ids);
  if (!ids) return null;
  if (f.tipo === "lixeira") return ehTexto(f.em) && !Number.isNaN(Date.parse(f.em)) ? { tipo: "lixeira", pastaId: f.pastaId, em: f.em, ids } : null;
  return null;
}
