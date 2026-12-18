// A miniatura da grade dos Arquivos (18/12/2026, MEL-1478, decisão I3): desenha,
// grava e anota no arquivo. As regras puras (que tipo ganha, de que tamanho)
// estão em ./miniatura.ts.
//
// Como se desenha:
// - foto: o sharp (que já vinha com o Next) gira pela EXIF e reduz para caber
//   em 320 × 320 px;
// - PDF: o unpdf (o PDF.js que o Connect já usa para ler texto) desenha a
//   primeira página com o @napi-rs/canvas, e o sharp passa para WebP com fundo
//   branco.
// Os dois são pacotes com o binário pronto para Linux glibc (a imagem
// node:26-slim do Dockerfile): nada a instalar no apt.
//
// Quando: todo arquivo que entra pelos Arquivos passa por `guardarArquivo`
// (./servidor.ts) — a tela, o portal, a API e o robô da pasta de rede —, que
// chama `agendarMiniatura` depois de gravar. A fila é do próprio processo, uma
// por vez e com teto: o envio responde sem esperar, e a miniatura que falha
// (ou que não coube na fila, numa carga grande da rede) só deixa o ícone no
// lugar. Os arquivos antigos, e os que ficaram de fora, ganham miniatura pelo
// scripts/miniaturas-dos-arquivos.ts.

import { getPrisma } from "@/lib/prisma";
import type { Armazenamento } from "@/lib/financeiro/pendencias/armazenamento";
import { LADO_DA_MINIATURA, QUALIDADE_DA_MINIATURA, temMiniatura, tipoDaMiniatura, type TipoDaMiniatura } from "./miniatura";

/** O que a geração precisa saber do arquivo (as colunas de `DriveFile`). */
export type ArquivoParaMiniatura = { id: string; tenantId: string; storageKey: string; mimeType: string; sizeBytes: number };

export type ResultadoDaMiniatura = "gerada" | "sem-miniatura" | "falhou" | "sumiu";

/** O WebP da miniatura a partir dos bytes do arquivo. Erro (arquivo corrompido, PDF com senha) sobe para quem chamou. */
export async function desenharMiniatura(bytes: Uint8Array, tipo: TipoDaMiniatura): Promise<Buffer> {
  const { default: sharp } = await import("sharp");
  const opcoes = { failOn: "none" as const, limitInputPixels: 80_000_000 };
  if (tipo === "imagem") {
    return sharp(bytes, { ...opcoes, animated: false })
      .rotate()
      .resize(LADO_DA_MINIATURA, LADO_DA_MINIATURA, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .webp({ quality: QUALIDADE_DA_MINIATURA })
      .toBuffer();
  }
  const { renderPageAsImage } = await import("unpdf");
  // O PDF.js toma posse do buffer que recebe: vai uma cópia, e o original fica para quem chamou.
  const png = await renderPageAsImage(new Uint8Array(bytes), 1, { canvasImport: () => import("@napi-rs/canvas"), width: LADO_DA_MINIATURA });
  return sharp(png, opcoes)
    .resize(LADO_DA_MINIATURA, LADO_DA_MINIATURA, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .webp({ quality: QUALIDADE_DA_MINIATURA })
    .toBuffer();
}

/** O que a geração usa de fora; o teste troca. */
export type DependenciasDaMiniatura = {
  desenhar: typeof desenharMiniatura;
  /** Grava a chave (ou só a tentativa) no arquivo; devolve a chave que havia antes, ou `undefined` se o arquivo sumiu. */
  anotar: (id: string, thumbnailKey: string | null) => Promise<string | null | undefined>;
};

const DO_BANCO: DependenciasDaMiniatura = {
  desenhar: desenharMiniatura,
  async anotar(id, thumbnailKey) {
    const prisma = getPrisma();
    const antes = await prisma.driveFile.findFirst({ where: { id }, select: { thumbnailKey: true } });
    if (!antes) return undefined;
    const { count } = await prisma.driveFile.updateMany({ where: { id }, data: { thumbnailAt: new Date(), ...(thumbnailKey ? { thumbnailKey } : {}) } });
    return count > 0 ? antes.thumbnailKey : undefined;
  },
};

/**
 * Gera e guarda a miniatura de um arquivo. Nunca lança: o que não deu vira
 * "falhou" (com log) e a tentativa fica anotada, para o script não insistir.
 * Arquivo de tipo sem miniatura, ou grande demais, só anota a tentativa.
 */
export async function gerarMiniaturaDoArquivo(
  arquivo: ArquivoParaMiniatura,
  armazenamento: Pick<Armazenamento, "lerAnexo" | "gravarAnexos" | "apagarArquivos">,
  dependencias: DependenciasDaMiniatura = DO_BANCO
): Promise<ResultadoDaMiniatura> {
  const tipo = tipoDaMiniatura(arquivo.mimeType);
  try {
    if (!tipo || !temMiniatura({ mime: arquivo.mimeType, tamanho: arquivo.sizeBytes })) {
      return (await dependencias.anotar(arquivo.id, null)) === undefined ? "sumiu" : "sem-miniatura";
    }
    const bytes = await armazenamento.lerAnexo(arquivo.storageKey);
    if (!bytes) throw new Error("arquivo não encontrado no armazenamento");
    const webp = await dependencias.desenhar(bytes, tipo);
    const gravado = await armazenamento.gravarAnexos(arquivo.tenantId, [{ name: "miniatura.webp", bytes: new Uint8Array(webp) }]);
    if (!gravado.ok) throw new Error(gravado.erro);
    const chave = gravado.anexos[0].fileUrl;
    const antes = await dependencias.anotar(arquivo.id, chave);
    // O arquivo saiu do banco no meio do caminho (a lixeira venceu): a miniatura não fica órfã.
    if (antes === undefined) {
      await armazenamento.apagarArquivos([chave]);
      return "sumiu";
    }
    // Gerada de novo (o script com --refazer): a de antes sai.
    if (antes && antes !== chave) await armazenamento.apagarArquivos([antes]);
    return "gerada";
  } catch (err) {
    console.error("[miniatura]", arquivo.id, err instanceof Error ? err.message : err);
    await dependencias.anotar(arquivo.id, null).catch(() => undefined);
    return "falhou";
  }
}

// ─── A fila do processo ──────────────────────────────────────────────────────

/** Quantas esperam, no máximo: numa carga grande da rede, o resto fica para o script. */
export const TETO_DA_FILA = 200;

type Tarefa = () => Promise<unknown>;
const fila: Tarefa[] = [];
let rodando = false;

async function esvaziar() {
  if (rodando) return;
  rodando = true;
  try {
    // Uma por vez: desenhar PDF come CPU, e o servidor é o mesmo das telas.
    for (let t = fila.shift(); t; t = fila.shift()) await t().catch(() => undefined);
  } finally {
    rodando = false;
  }
}

/**
 * Põe a miniatura do arquivo na fila e volta na hora. Nunca lança, nunca
 * espera: quem envia não fica preso nem cai por causa dela. Tipo sem miniatura
 * não entra (fica para o script anotar, se um dia rodar).
 *
 * No teste (NODE_ENV=test) a fila de verdade não roda sozinha — o teste chama
 * `gerarMiniaturaDoArquivo` direto, ou passa o próprio `executar`.
 */
export function agendarMiniatura(
  arquivo: ArquivoParaMiniatura,
  armazenamento: Pick<Armazenamento, "lerAnexo" | "gravarAnexos" | "apagarArquivos">,
  executar: (a: ArquivoParaMiniatura, arm: typeof armazenamento) => Promise<unknown> = gerarMiniaturaDoArquivo
): boolean {
  try {
    if (!temMiniatura({ mime: arquivo.mimeType, tamanho: arquivo.sizeBytes })) return false;
    if (process.env.NODE_ENV === "test" && executar === gerarMiniaturaDoArquivo) return false;
    if (fila.length >= TETO_DA_FILA) return false;
    fila.push(() => Promise.resolve().then(() => executar(arquivo, armazenamento)));
    setTimeout(() => void esvaziar(), 0);
    return true;
  } catch (err) {
    console.error("[miniatura] não entrou na fila", err);
    return false;
  }
}

/** Para o teste: espera a fila acabar. */
export async function filaDeMiniaturasVazia(): Promise<void> {
  while (fila.length > 0 || rodando) await new Promise((r) => setTimeout(r, 5));
}
