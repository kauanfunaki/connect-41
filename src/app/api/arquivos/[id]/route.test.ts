import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// O download de um arquivo dos Arquivos pela equipe sai em fluxo (12/12/2026,
// MIG-1120): a rota abre o arquivo (`abrirAnexo`) e responde com o fluxo, sem
// ler os bytes inteiros (`lerAnexo` não é chamado). A régua de quem vê o quê é
// a de `arquivoParaAEquipe`, testada no servidor do Drive; aqui ela é simulada.

const estado = vi.hoisted(() => ({
  arquivo: null as null | { arquivo: { id: string; name: string; mimeType: string; storageKey: string } },
  aberto: null as null | { stream: ReadableStream<Uint8Array>; tamanho: number | null },
  lerAnexo: vi.fn(),
  abrirAnexo: vi.fn(),
}));

vi.mock("@/lib/auth/context", () => ({
  getAuthContext: async () => ({ userId: "u1", tenantId: "t1", role: "SECTOR_USER", sectors: ["fiscal"] }),
}));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => true }));
vi.mock("@/lib/drive/servidor", () => ({
  arquivoParaAEquipe: async () => estado.arquivo,
  armazenamentoDoDrive: { lerAnexo: estado.lerAnexo, abrirAnexo: estado.abrirAnexo },
  temPrevia: (mime: string) => mime === "application/pdf" || mime.startsWith("image/"),
}));

const { GET } = await import("./route");

const baixar = (id: string, ver = false) =>
  GET(new NextRequest(`http://localhost/api/arquivos/${id}${ver ? "?ver=1" : ""}`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  estado.lerAnexo.mockReset();
  estado.abrirAnexo.mockReset().mockImplementation(async () => estado.aberto);
  estado.arquivo = { arquivo: { id: "a1", name: "Guia.pdf", mimeType: "application/pdf", storageKey: "s3:t1/abc.pdf" } };
  estado.aberto = { stream: new Blob(["%PDF-1.4 guia"]).stream(), tamanho: 13 };
});

describe("GET /api/arquivos/[id]", () => {
  it("responde com o fluxo do armazenamento, os cabeçalhos de sempre e o tamanho", async () => {
    const r = await baixar("a1");
    expect(r.status).toBe(200);
    expect(estado.abrirAnexo).toHaveBeenCalledWith("s3:t1/abc.pdf");
    expect(estado.lerAnexo).not.toHaveBeenCalled();
    expect(r.headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''Guia.pdf");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-length")).toBe("13");
    expect(await r.text()).toBe("%PDF-1.4 guia");
  });

  it("?ver=1 abre o PDF no navegador", async () => {
    expect((await baixar("a1", true)).headers.get("content-disposition")).toMatch(/^inline;/);
  });

  it("arquivo que não está no armazenamento (sumiu ou ponteiro adulterado): 404", async () => {
    estado.aberto = null;
    const r = await baixar("a1");
    expect(r.status).toBe(404);
    expect((await r.json()).error).toBe("Arquivo não encontrado no armazenamento.");
  });

  it("arquivo fora do alcance de quem pede: 404, sem abrir o armazenamento", async () => {
    estado.arquivo = null;
    expect((await baixar("a1")).status).toBe(404);
    expect(estado.abrirAnexo).not.toHaveBeenCalled();
  });
});
