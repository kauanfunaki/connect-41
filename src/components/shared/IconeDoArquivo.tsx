import { File, FileArchive, FileCode, FileImage, FilePlay, FileSpreadsheet, FileText, type LucideIcon } from "lucide-react";

/** O tipo do arquivo, que decide o desenho e a cor. */
export type TipoDoArquivo = "pdf" | "planilha" | "texto" | "imagem" | "compactado" | "codigo" | "video" | "outro";

const POR_EXTENSAO: Record<string, TipoDoArquivo> = {};
const juntar = (tipo: TipoDoArquivo, exts: string[]) => exts.forEach((e) => (POR_EXTENSAO[e] = tipo));
juntar("pdf", ["pdf"]);
juntar("planilha", ["xls", "xlsx", "xlsm", "ods", "csv"]);
juntar("texto", ["doc", "docx", "odt", "rtf", "txt", "ofx", "ret", "rem", "word"]);
juntar("imagem", ["png", "jpg", "jpeg", "gif", "webp", "bmp", "tif", "tiff", "heic", "jfif", "svg", "imagem"]);
juntar("compactado", ["zip", "rar", "7z", "gz", "tar"]);
juntar("codigo", ["xml", "json", "html", "htm"]);
juntar("video", ["mp4", "webm", "mov", "avi"]);

/** A extensão do nome, em minúsculas e sem o ponto; vazia quando o nome não tem. */
function extensaoMinuscula(nome: string): string {
  const partes = nome.split(".");
  return partes.length > 1 ? (partes.pop() ?? "").toLowerCase() : "";
}

/** A extensão do nome em maiúsculas, até 4 letras ("PDF", "XLSX") — o texto da etiqueta. */
export function extensaoDoArquivo(nome: string): string {
  return extensaoMinuscula(nome).toUpperCase().slice(0, 4);
}

function tipoDoMime(mime: string): TipoDoArquivo {
  const m = mime.toLowerCase();
  if (m === "application/pdf") return "pdf";
  if (m.startsWith("image/")) return "imagem";
  if (m.startsWith("video/")) return "video";
  if (/spreadsheet|excel|csv/.test(m)) return "planilha";
  if (/zip|compressed|x-rar|x-7z|gzip|x-tar/.test(m)) return "compactado";
  // "text/xml", "application/json", "image/svg+xml"; não o "openxmlformats" do Office.
  if (/[/+](xml|json|html)$/.test(m)) return "codigo";
  if (/word|opendocument\.text|rtf|^text\//.test(m)) return "texto";
  return "outro";
}

/**
 * O tipo pelo que a tela tiver: o nome do arquivo (pela extensão), o formato
 * já classificado ("pdf", "word", "imagem", ou a extensão) ou o mime. O nome
 * vem primeiro; o mime só decide quando os outros não dizem nada.
 */
export function tipoDoArquivo({ nome, formato, mime }: { nome?: string | null; formato?: string | null; mime?: string | null }): TipoDoArquivo {
  const ext = formato ? formato.toLowerCase().replace(/^\./, "") : nome ? extensaoMinuscula(nome) : "";
  const peloNome = POR_EXTENSAO[ext];
  if (peloNome) return peloNome;
  if (mime) return tipoDoMime(mime);
  return "outro";
}

/**
 * O mapa de cores por tipo, só com tokens: PDF em vermelho, planilha em
 * verde, imagem na cor da marca, XML e código em amarelo, texto em cinza
 * escuro; compactado, vídeo e o resto em cinza claro.
 */
const DESENHO: Record<TipoDoArquivo, { Icone: LucideIcon; cor: string; etiqueta: string }> = {
  pdf: { Icone: FileText, cor: "text-danger", etiqueta: "bg-danger/10 text-danger-fg border-danger/20" },
  planilha: { Icone: FileSpreadsheet, cor: "text-success", etiqueta: "bg-success/10 text-success-fg border-success/20" },
  texto: { Icone: FileText, cor: "text-fg-secondary", etiqueta: "bg-surface-2 text-fg-secondary border-border" },
  imagem: { Icone: FileImage, cor: "text-brand", etiqueta: "bg-brand-subtle text-brand border-brand/20" },
  compactado: { Icone: FileArchive, cor: "text-fg-muted", etiqueta: "bg-surface-2 text-fg-muted border-border" },
  codigo: { Icone: FileCode, cor: "text-warning", etiqueta: "bg-warning/10 text-warning-fg border-warning/20" },
  video: { Icone: FilePlay, cor: "text-fg-muted", etiqueta: "bg-surface-2 text-fg-muted border-border" },
  outro: { Icone: File, cor: "text-fg-muted", etiqueta: "bg-surface-2 text-fg-muted border-border" },
};

/**
 * O ícone de um arquivo pelo tipo, com a cor do tipo (18/12/2026, MEL-1473,
 * lote 3): eram quatro cópias — os Arquivos, a ficha do candidato, o chamado
 * e os Honorários —, cada uma com o seu mapa.
 *
 * - `icone` (padrão): o desenho do lucide na cor do tipo, `size` em px.
 * - `etiqueta`: a extensão escrita num quadradinho ("PDF", "XLSX"), para
 *   reconhecer o arquivo de relance numa lista de documentos (a ficha do
 *   candidato). Sem extensão, "ARQ".
 *
 * Decorativo (`aria-hidden`): o nome do arquivo vem ao lado, em texto.
 */
export function IconeDoArquivo({
  nome,
  formato,
  mime,
  size = 18,
  aparencia = "icone",
  className = "",
}: {
  /** O nome do arquivo, com a extensão. */
  nome?: string | null;
  /** O formato já classificado ("pdf", "word", "imagem") ou a extensão, quando a tela não tem o nome. */
  formato?: string | null;
  /** O tipo MIME, que decide quando o nome não tem extensão conhecida. */
  mime?: string | null;
  /** O tamanho do ícone, em px (só no `icone`). */
  size?: number;
  aparencia?: "icone" | "etiqueta";
  /** Classes a mais (o `mt-0.5` que alinha o ícone à primeira linha do texto). */
  className?: string;
}) {
  const tipo = tipoDoArquivo({ nome, formato, mime });
  const desenho = DESENHO[tipo];
  if (aparencia === "etiqueta") {
    const texto = (nome ? extensaoDoArquivo(nome) : (formato ?? "").replace(/^\./, "").toUpperCase().slice(0, 4)) || "ARQ";
    return (
      <span
        aria-hidden
        data-tipo={tipo}
        className={`inline-flex h-8 w-9 shrink-0 items-center justify-center rounded-md border text-micro font-bold tracking-wide ${desenho.etiqueta} ${className}`.trim()}
      >
        {texto}
      </span>
    );
  }
  const { Icone } = desenho;
  return <Icone size={size} data-tipo={tipo} className={`shrink-0 ${desenho.cor} ${className}`.trim()} aria-hidden />;
}
