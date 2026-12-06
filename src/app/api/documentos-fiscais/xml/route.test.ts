import { beforeEach, describe, expect, it, vi } from "vitest";

// A Auditoria (FUN-1111) tem teste próprio. Sem o mock, o logAudit tentaria o
// banco de verdade: no CI não há banco e o teste estoura o prazo.
vi.mock("@/lib/audit", () => ({ logAudit: vi.fn(async () => undefined) }));

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ pode: vi.fn(), grupo: vi.fn(), zip: vi.fn() }));
vi.mock("@/lib/auth/context", () => ({ getAuthContext: async () => ({ tenantId: "t1", userId: "u1" }) }));
vi.mock("@/lib/fiscal/chavesServidor", () => ({ podeVerOAcervo: m.pode, grupoDaEmpresa: m.grupo }));
vi.mock("@/lib/fiscal/zipDoAcervoServidor", () => ({ zipDoAcervo: m.zip }));
const { ErroDoZip } = await import("@/lib/fiscal/zipDoAcervo");
const { GET, POST } = await import("./route");

// O ZIP dos XML do acervo (04/12/2026, MIG-1056, fase 4). Dados de exemplo.
const GRUPO = { empresa: { id: "c1", nome: "Exemplo", cnpj: "11222333000181" }, ids: ["c1"], raizes: new Set(["11222333"]), nomes: new Map() };
const CHAVE = "41261111222333000181550010000182041000000197";

const get = (query: string) => {
  const url = `http://connect/api/documentos-fiscais/xml?${query}`;
  return Object.assign(new Request(url), { nextUrl: new URL(url) }) as never;
};
const post = (corpo: unknown) => new Request("http://connect/api/documentos-fiscais/xml", { method: "POST", body: JSON.stringify(corpo) }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  m.pode.mockResolvedValue(true);
  m.grupo.mockResolvedValue(GRUPO);
  m.zip.mockResolvedValue({ bytes: new Uint8Array([0x50, 0x4b]), noZip: 12, fora: 1 });
});

describe("ZIP dos XML do acervo", () => {
  it("a lista filtrada: os filtros da tela, conferidos, viram o pedido", async () => {
    const r = await GET(get("empresa=c1&competencia=2026-11&tipo=CTE&destino=OUTRO&q=frete"));
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Disposition")).toBe('attachment; filename="xmls-2026-11-12.zip"');
    expect(r.headers.get("X-Fora-Do-Zip")).toBe("1");
    expect(m.grupo).toHaveBeenCalledWith("t1", "c1");
    expect(m.zip).toHaveBeenCalledWith("t1", GRUPO, { filtro: { competencia: "2026-11", tipo: "CTE", destino: undefined, finalidade: undefined, busca: "frete" } });
  });
  it("as chaves da conferência vão por POST", async () => {
    const r = await POST(post({ empresa: "c1", chaves: [CHAVE] }));
    expect(r.status).toBe(200);
    expect(m.zip).toHaveBeenCalledWith("t1", GRUPO, { chaves: [CHAVE] });
    expect((await POST(post({ empresa: "c1", chaves: [] }))).status).toBe(400);
  });
  it("sem acesso ao acervo ou empresa de fora: 404, sem montar nada", async () => {
    m.pode.mockResolvedValue(false);
    expect((await GET(get("empresa=c1"))).status).toBe(404);
    m.pode.mockResolvedValue(true);
    m.grupo.mockResolvedValue(null);
    expect((await GET(get("empresa=outra"))).status).toBe(404);
    expect(m.zip).not.toHaveBeenCalled();
  });
  it("o motivo do ZIP que não sai vem em português, com o status", async () => {
    m.zip.mockRejectedValue(new ErroDoZip("A lista tem mais de 2.000 documentos.", 422));
    const r = await GET(get("empresa=c1"));
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: "A lista tem mais de 2.000 documentos." });
  });
});
