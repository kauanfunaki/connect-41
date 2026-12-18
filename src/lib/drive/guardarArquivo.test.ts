import { beforeEach, describe, expect, it, vi } from "vitest";

// O envio aos Arquivos não depende da miniatura (18/12/2026, MEL-1478): todo
// arquivo passa por `guardarArquivo`, que põe a miniatura na fila depois de
// gravar. Se a fila falhar, o envio responde igual. O armazenamento, o banco e
// o webhook são simulados.

const sim = vi.hoisted(() => ({
  gravarAnexos: vi.fn(),
  apagarAnexosGravados: vi.fn(async () => undefined),
  createMany: vi.fn(async () => ({ count: 1 })),
  agendarMiniatura: vi.fn(),
}));

vi.mock("@/lib/financeiro/pendencias/armazenamento", async (original) => ({
  ...(await original<typeof import("@/lib/financeiro/pendencias/armazenamento")>()),
  criarArmazenamento: () => ({ gravarAnexos: sim.gravarAnexos, apagarAnexosGravados: sim.apagarAnexosGravados, apagarArquivos: vi.fn(), lerAnexo: vi.fn(), abrirAnexo: vi.fn() }),
}));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({ driveFile: { createMany: sim.createMany }, driveFolder: { findFirst: async () => ({ companyId: null }) } }),
}));
vi.mock("@/lib/webhooks/eventos", () => ({ registrarEvento: async () => undefined, dadosDoArquivo: () => ({}) }));
vi.mock("./miniaturaServidor", () => ({ agendarMiniatura: sim.agendarMiniatura }));

const { guardarArquivo } = await import("./servidor");

const envio = () => ({ tenantId: "t1", folderId: "f1", arquivo: { name: "Recibo.pdf", bytes: new TextEncoder().encode("%PDF-1.4") }, uploadedByUserId: "u1" });

beforeEach(() => {
  sim.gravarAnexos.mockReset().mockResolvedValue({ ok: true, anexos: [{ fileName: "Recibo.pdf", fileUrl: "s3:t1/x.pdf", mimeType: "application/pdf", sizeBytes: 8 }] });
  sim.createMany.mockClear();
  sim.agendarMiniatura.mockReset();
});

describe("guardarArquivo e a miniatura", () => {
  it("depois de gravar, põe a miniatura do arquivo na fila, com a chave e o tipo gravados", async () => {
    const r = await guardarArquivo(envio());
    expect(r.ok).toBe(true);
    expect(sim.agendarMiniatura).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "t1", storageKey: "s3:t1/x.pdf", mimeType: "application/pdf", sizeBytes: 8, id: r.ok ? r.arquivoId : "" }),
      expect.anything()
    );
  });

  it("a fila da miniatura falhou: o envio responde ok do mesmo jeito, e o arquivo fica", async () => {
    sim.agendarMiniatura.mockImplementation(() => {
      throw new Error("fila quebrada");
    });
    const erro = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await guardarArquivo(envio());
    erro.mockRestore();
    expect(r).toMatchObject({ ok: true, nome: "Recibo.pdf" });
    expect(sim.apagarAnexosGravados).not.toHaveBeenCalled();
  });

  it("o banco falhou: nada vai para a fila da miniatura", async () => {
    sim.createMany.mockRejectedValueOnce(new Error("banco fora"));
    await expect(guardarArquivo(envio())).rejects.toThrow("banco fora");
    expect(sim.agendarMiniatura).not.toHaveBeenCalled();
  });
});
