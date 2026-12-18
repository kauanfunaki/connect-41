import { describe, expect, it, vi } from "vitest";
import { PDFDocument, rgb } from "pdf-lib";
import sharp from "sharp";
import { TAMANHO_MAXIMO_PARA_MINIATURA, temMiniatura, tipoDaMiniatura } from "./miniatura";

// A miniatura da grade (18/12/2026, MEL-1478, I3). O desenho de verdade (sharp e
// PDF.js com o @napi-rs/canvas) roda aqui com arquivos feitos no próprio teste:
// um PDF de uma página e uma foto lisa, sem dado de ninguém. O banco e o
// armazenamento são simulados.

vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));

const { agendarMiniatura, desenharMiniatura, filaDeMiniaturasVazia, gerarMiniaturaDoArquivo, TETO_DA_FILA } = await import("./miniaturaServidor");

async function pdfDeExemplo(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const pagina = doc.addPage([595, 842]);
  pagina.drawRectangle({ x: 60, y: 500, width: 300, height: 200, color: rgb(0.8, 0.2, 0.2) });
  return doc.save();
}

const fotoDeExemplo = () => sharp({ create: { width: 1600, height: 1200, channels: 3, background: { r: 40, g: 90, b: 160 } } }).jpeg().toBuffer();

async function medidas(webp: Buffer) {
  const m = await sharp(webp).metadata();
  return { formato: m.format, largura: m.width ?? 0, altura: m.height ?? 0 };
}

function armazenamentoFalso(bytes: Uint8Array | null) {
  return {
    lerAnexo: vi.fn(async () => (bytes ? Buffer.from(bytes) : null)),
    gravarAnexos: vi.fn(async (tenantId: string) => ({ ok: true as const, anexos: [{ fileName: "miniatura.webp", fileUrl: `s3:${tenantId}/nova.webp`, mimeType: "image/webp", sizeBytes: 10 }] })),
    apagarArquivos: vi.fn(async () => 0),
  };
}

const arquivo = (extra: Partial<{ mimeType: string; sizeBytes: number }> = {}) => ({ id: "a1", tenantId: "t1", storageKey: "s3:t1/original.pdf", mimeType: "application/pdf", sizeBytes: 1000, ...extra });

describe("que arquivo ganha miniatura", () => {
  it("PDF e foto ganham; XML, planilha e texto ficam com o ícone", () => {
    expect(tipoDaMiniatura("application/pdf")).toBe("pdf");
    expect(tipoDaMiniatura("image/jpeg")).toBe("imagem");
    expect(tipoDaMiniatura("image/png")).toBe("imagem");
    expect(tipoDaMiniatura("application/xml")).toBeNull();
    expect(tipoDaMiniatura("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")).toBeNull();
    expect(tipoDaMiniatura("text/plain")).toBeNull();
  });

  it("arquivo vazio ou grande demais não ganha", () => {
    expect(temMiniatura({ mime: "application/pdf", tamanho: 0 })).toBe(false);
    expect(temMiniatura({ mime: "application/pdf", tamanho: TAMANHO_MAXIMO_PARA_MINIATURA + 1 })).toBe(false);
    expect(temMiniatura({ mime: "application/pdf", tamanho: TAMANHO_MAXIMO_PARA_MINIATURA })).toBe(true);
  });
});

describe("desenharMiniatura", () => {
  it("PDF: a primeira página vira WebP de até 320 px", async () => {
    const m = await medidas(await desenharMiniatura(await pdfDeExemplo(), "pdf"));
    expect(m.formato).toBe("webp");
    expect(Math.max(m.largura, m.altura)).toBeLessThanOrEqual(320);
    expect(m.largura).toBeGreaterThan(100);
  }, 30_000);

  it("foto: reduzida para caber em 320 × 320, na proporção", async () => {
    const m = await medidas(await desenharMiniatura(new Uint8Array(await fotoDeExemplo()), "imagem"));
    expect(m).toEqual({ formato: "webp", largura: 320, altura: 240 });
  });

  it("arquivo que não é o que diz ser: erro, para quem chamou decidir", async () => {
    await expect(desenharMiniatura(new TextEncoder().encode("não sou um PDF"), "pdf")).rejects.toThrow();
  });
});

describe("gerarMiniaturaDoArquivo", () => {
  it("desenha, grava no armazenamento e anota a chave no arquivo", async () => {
    const arm = armazenamentoFalso(await pdfDeExemplo());
    const anotar = vi.fn(async () => null);
    expect(await gerarMiniaturaDoArquivo(arquivo(), arm, { desenhar: desenharMiniatura, anotar })).toBe("gerada");
    expect(arm.lerAnexo).toHaveBeenCalledWith("s3:t1/original.pdf");
    expect(arm.gravarAnexos).toHaveBeenCalledWith("t1", [expect.objectContaining({ name: "miniatura.webp" })]);
    expect(anotar).toHaveBeenCalledWith("a1", "s3:t1/nova.webp");
    expect(arm.apagarArquivos).not.toHaveBeenCalled();
  }, 30_000);

  it("falha ao desenhar: não lança, anota a tentativa e não grava nada", async () => {
    const arm = armazenamentoFalso(new Uint8Array([1, 2, 3]));
    const anotar = vi.fn(async () => null);
    const desenhar = vi.fn(async () => {
      throw new Error("PDF com senha");
    });
    const erro = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await gerarMiniaturaDoArquivo(arquivo(), arm, { desenhar, anotar })).toBe("falhou");
    erro.mockRestore();
    expect(arm.gravarAnexos).not.toHaveBeenCalled();
    expect(anotar).toHaveBeenCalledWith("a1", null);
  });

  it("arquivo que sumiu do armazenamento: falhou, sem lançar", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await gerarMiniaturaDoArquivo(arquivo(), armazenamentoFalso(null), { desenhar: desenharMiniatura, anotar: async () => null })).toBe("falhou");
    erro.mockRestore();
  });

  it("tipo sem miniatura: só anota a tentativa, sem ler o arquivo", async () => {
    const arm = armazenamentoFalso(null);
    const anotar = vi.fn(async () => null);
    expect(await gerarMiniaturaDoArquivo(arquivo({ mimeType: "application/xml" }), arm, { desenhar: desenharMiniatura, anotar })).toBe("sem-miniatura");
    expect(arm.lerAnexo).not.toHaveBeenCalled();
    expect(anotar).toHaveBeenCalledWith("a1", null);
  });

  it("o arquivo saiu do banco no meio: a miniatura gravada é apagada", async () => {
    const arm = armazenamentoFalso(new Uint8Array(await fotoDeExemplo()));
    expect(await gerarMiniaturaDoArquivo(arquivo({ mimeType: "image/jpeg" }), arm, { desenhar: desenharMiniatura, anotar: async () => undefined })).toBe("sumiu");
    expect(arm.apagarArquivos).toHaveBeenCalledWith(["s3:t1/nova.webp"]);
  });

  it("gerada de novo: a miniatura de antes sai do armazenamento", async () => {
    const arm = armazenamentoFalso(new Uint8Array(await fotoDeExemplo()));
    expect(await gerarMiniaturaDoArquivo(arquivo({ mimeType: "image/jpeg" }), arm, { desenhar: desenharMiniatura, anotar: async () => "s3:t1/velha.webp" })).toBe("gerada");
    expect(arm.apagarArquivos).toHaveBeenCalledWith(["s3:t1/velha.webp"]);
  });
});

describe("agendarMiniatura (a fila do envio)", () => {
  it("volta na hora e não lança quando a geração falha: o envio segue", async () => {
    const executar = vi.fn(async () => {
      throw new Error("sem memória");
    });
    expect(agendarMiniatura(arquivo(), armazenamentoFalso(null), executar)).toBe(true);
    expect(executar).not.toHaveBeenCalled(); // ainda não: roda depois que o envio respondeu
    await filaDeMiniaturasVazia();
    expect(executar).toHaveBeenCalledTimes(1);
  });

  it("tipo sem miniatura nem entra na fila", () => {
    const executar = vi.fn(async () => "gerada");
    expect(agendarMiniatura(arquivo({ mimeType: "text/plain" }), armazenamentoFalso(null), executar)).toBe(false);
  });

  it("fila cheia (carga grande da rede): fica de fora, para o script", async () => {
    let soltar!: () => void;
    const segura = new Promise<void>((r) => (soltar = r));
    const executar = vi.fn(() => segura);
    const arm = armazenamentoFalso(null);
    for (let i = 0; i <= TETO_DA_FILA; i++) agendarMiniatura(arquivo(), arm, executar);
    await new Promise((r) => setTimeout(r, 20)); // a primeira sai da fila e fica rodando
    let aceitas = 0;
    for (let i = 0; i < 5; i++) if (agendarMiniatura(arquivo(), arm, executar)) aceitas++;
    expect(aceitas).toBeLessThanOrEqual(1);
    soltar();
    await filaDeMiniaturasVazia();
  });
});
