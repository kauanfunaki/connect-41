import { beforeEach, describe, expect, it, vi } from "vitest";

// A miniatura da grade (18/12/2026, MEL-1478): a mesma régua da rota do arquivo
// (`arquivoParaAEquipe`, testada no servidor do Drive e simulada aqui), cache
// privado, e 404 sem miniatura — a grade cai no ícone do tipo.

const estado = vi.hoisted(() => ({
  ctx: { userId: "u1", tenantId: "t1", role: "SECTOR_USER", sectors: ["fiscal"] } as Record<string, unknown>,
  moduloLigado: true,
  arquivo: null as null | { arquivo: { id: string; name: string; mimeType: string; storageKey: string; thumbnailKey: string | null } },
  lerAnexo: vi.fn(),
}));

vi.mock("@/lib/auth/context", () => ({ getAuthContext: async () => estado.ctx }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => estado.moduloLigado }));
vi.mock("@/lib/drive/servidor", () => ({
  arquivoParaAEquipe: async () => estado.arquivo,
  armazenamentoDoDrive: { lerAnexo: estado.lerAnexo },
}));

const { GET } = await import("./route");

const pedir = (id = "a1") => GET(new Request(`http://localhost/api/arquivos/${id}/miniatura`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  estado.ctx = { userId: "u1", tenantId: "t1", role: "SECTOR_USER", sectors: ["fiscal"] };
  estado.moduloLigado = true;
  estado.arquivo = { arquivo: { id: "a1", name: "Recibo.jpg", mimeType: "image/jpeg", storageKey: "s3:t1/abc.jpg", thumbnailKey: "s3:t1/def.webp" } };
  estado.lerAnexo.mockReset().mockResolvedValue(Buffer.from("RIFF....WEBP"));
});

describe("GET /api/arquivos/[id]/miniatura", () => {
  it("devolve o WebP da miniatura, com cache privado e sem sniffing", async () => {
    const r = await pedir();
    expect(r.status).toBe(200);
    expect(estado.lerAnexo).toHaveBeenCalledWith("s3:t1/def.webp");
    expect(r.headers.get("content-type")).toBe("image/webp");
    expect(r.headers.get("cache-control")).toBe("private, max-age=86400");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("sem sessão: 401, sem tocar no armazenamento", async () => {
    estado.ctx = { userId: null, tenantId: null };
    expect((await pedir()).status).toBe(401);
    expect(estado.lerAnexo).not.toHaveBeenCalled();
  });

  it("Arquivos desligados no escritório: 404", async () => {
    estado.moduloLigado = false;
    expect((await pedir()).status).toBe(404);
    expect(estado.lerAnexo).not.toHaveBeenCalled();
  });

  it("arquivo fora do alcance de quem pede (outro setor, outro escritório, lixeira): 404, sem ler a miniatura", async () => {
    estado.arquivo = null;
    expect((await pedir()).status).toBe(404);
    expect(estado.lerAnexo).not.toHaveBeenCalled();
  });

  it("arquivo sem miniatura gerada: 404 (a grade mostra o ícone)", async () => {
    estado.arquivo!.arquivo.thumbnailKey = null;
    expect((await pedir()).status).toBe(404);
    expect(estado.lerAnexo).not.toHaveBeenCalled();
  });

  it("miniatura que sumiu do armazenamento: 404", async () => {
    estado.lerAnexo.mockResolvedValue(null);
    expect((await pedir()).status).toBe(404);
  });
});
