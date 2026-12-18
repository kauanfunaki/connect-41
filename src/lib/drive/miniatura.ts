// A miniatura da grade dos Arquivos (18/12/2026, MEL-1478, decisão I3) — as
// regras puras: que arquivo ganha miniatura e de que tamanho. A geração (que lê
// o arquivo, desenha e grava) está em ./miniaturaServidor.ts.

/** O lado maior da miniatura, em px: cabe no cartão G da grade com folga para tela de alta densidade. */
export const LADO_DA_MINIATURA = 320;

/** Qualidade do WebP (0–100): a foto do recibo ainda se lê, e a miniatura fica em poucos KB. */
export const QUALIDADE_DA_MINIATURA = 72;

/**
 * Acima disto, nem tenta: ler o arquivo inteiro para desenhar a primeira
 * página ou reduzir a foto custaria memória demais no servidor. Fica o ícone.
 */
export const TAMANHO_MAXIMO_PARA_MINIATURA = 40 * 1024 * 1024;

/** Os tipos de imagem que o sharp lê nas versões prontas (sem HEIC). */
const IMAGENS = new Set(["image/jpeg", "image/png", "image/gif", "image/webp", "image/tiff", "image/bmp", "image/avif"]);

export type TipoDaMiniatura = "pdf" | "imagem";

/** Que miniatura o arquivo ganha pelo tipo gravado; `null`: fica o ícone (XML, planilha, texto…). */
export function tipoDaMiniatura(mime: string): TipoDaMiniatura | null {
  const m = mime.toLowerCase();
  if (m === "application/pdf") return "pdf";
  if (IMAGENS.has(m)) return "imagem";
  return null;
}

/** O arquivo ganha miniatura: o tipo tem e o tamanho cabe. */
export function temMiniatura(arquivo: { mime: string; tamanho: number }): boolean {
  return tipoDaMiniatura(arquivo.mime) !== null && arquivo.tamanho > 0 && arquivo.tamanho <= TAMANHO_MAXIMO_PARA_MINIATURA;
}

/** O endereço da miniatura de um arquivo, para a grade (mesma régua de acesso do arquivo). */
export function enderecoDaMiniatura(arquivoId: string): string {
  return `/api/arquivos/${arquivoId}/miniatura`;
}
