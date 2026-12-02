// A pré-visualização de anexo no próprio Connect (02/12/2026, funcionalidade-987,
// pedido do Kauan): imagem com zoom e arraste, PDF no visualizador do navegador,
// e Word e Excel para leitura. O que não dá para mostrar diz isso, com o baixar.
// Começa pelos Chamados; o mesmo visualizador serve aos outros anexos depois.
//
// Regra pura, sem banco nem arquivo.

export type TipoDaPrevia = "imagem" | "pdf" | "documento" | "planilha" | "nenhuma";

const IMAGENS = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** O tipo gravado (o dos bytes) decide; o nome só desempata quando o tipo é genérico. */
export function tipoDaPrevia(mime: string, nome: string): TipoDaPrevia {
  if (IMAGENS.has(mime)) return "imagem";
  if (mime === "application/pdf") return "pdf";
  const ext = nome.toLowerCase().split(".").pop() ?? "";
  if (mime === DOCX || (mime === "application/zip" && ext === "docx")) return "documento";
  if (mime === XLSX || (mime === "application/zip" && ext === "xlsx")) return "planilha";
  if (mime === "text/plain" || mime === "text/csv") return "documento";
  return "nenhuma";
}

/** Servido inline (aberto, não baixado) só o que o navegador mostra sozinho. */
export function serveInline(tipo: TipoDaPrevia): boolean {
  return tipo === "imagem" || tipo === "pdf";
}

// ── Zoom da imagem ──────────────────────────────────────────────────────────

export const ZOOM_MINIMO = 0.25;
export const ZOOM_MAXIMO = 6;
export const PASSO_DO_ZOOM = 1.25;

export function limitarZoom(z: number): number {
  return Math.min(ZOOM_MAXIMO, Math.max(ZOOM_MINIMO, Number.isFinite(z) ? z : 1));
}

export function aproximar(z: number): number {
  return limitarZoom(z * PASSO_DO_ZOOM);
}

export function afastar(z: number): number {
  return limitarZoom(z / PASSO_DO_ZOOM);
}

/** O zoom que faz a imagem caber na área, sem ampliar a pequena. */
export function zoomParaCaber(imagem: { largura: number; altura: number }, area: { largura: number; altura: number }): number {
  if (imagem.largura <= 0 || imagem.altura <= 0 || area.largura <= 0 || area.altura <= 0) return 1;
  return limitarZoom(Math.min(1, area.largura / imagem.largura, area.altura / imagem.altura));
}

export function rotuloDoZoom(z: number): string {
  return `${Math.round(z * 100)}%`;
}

// ── Leitura do Word ─────────────────────────────────────────────────────────

/** Os limites da leitura: o resto se vê baixando o arquivo. */
export const LIMITES_DA_LEITURA = { paragrafos: 2_000, linhas: 300, colunas: 30, abas: 5, celula: 500 } as const;

function desfazerEntidades(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

/**
 * Os parágrafos de um `word/document.xml`, em texto: cada `<w:p>` vira uma
 * linha, com os `<w:t>` de dentro, as tabulações (`<w:tab/>`) e as quebras
 * (`<w:br/>`). Formatação e imagens ficam de fora — é leitura, não cópia.
 */
export function paragrafosDoDocx(xml: string): string[] {
  const paragrafos: string[] = [];
  const reP = /<w:p[\s>][\s\S]*?<\/w:p>/g;
  let m: RegExpExecArray | null;
  while ((m = reP.exec(xml)) && paragrafos.length < LIMITES_DA_LEITURA.paragrafos) {
    let texto = "";
    const reParte = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g;
    let p: RegExpExecArray | null;
    while ((p = reParte.exec(m[0]))) {
      if (p[0] === "<w:tab/>") texto += "\t";
      else if (p[0] === "<w:br/>") texto += "\n";
      else texto += desfazerEntidades(p[1]);
    }
    paragrafos.push(texto);
  }
  // Tira as linhas vazias do começo e do fim, e junta as vazias repetidas.
  const limpos = paragrafos.filter((t, i, todos) => t.trim() !== "" || (i > 0 && todos[i - 1].trim() !== ""));
  while (limpos.length && limpos[limpos.length - 1].trim() === "") limpos.pop();
  return limpos;
}

/** O valor de uma célula como texto curto. */
export function textoDaCelula(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10).split("-").reverse().join("/");
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("result" in o) return textoDaCelula(o.result);
    if ("text" in o) return textoDaCelula(o.text);
    if (Array.isArray(o.richText)) return (o.richText as { text?: string }[]).map((r) => r.text ?? "").join("");
    if ("error" in o) return String(o.error);
    return "";
  }
  const t = String(v);
  return t.length > LIMITES_DA_LEITURA.celula ? `${t.slice(0, LIMITES_DA_LEITURA.celula - 1)}…` : t;
}

export type LeituraDoAnexo =
  | { tipo: "texto"; paragrafos: string[] }
  | { tipo: "tabela"; abas: { nome: string; linhas: string[][]; cortada: boolean }[] };
