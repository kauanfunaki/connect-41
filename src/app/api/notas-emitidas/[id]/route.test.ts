import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ pode: vi.fn(), nota: vi.fn(), arquivo: vi.fn(), foco: vi.fn(), audit: vi.fn(async () => undefined) }));
vi.mock("@/lib/audit", () => ({ logAudit: m.audit }));
vi.mock("@/lib/auth/context", () => ({ getAuthContext: async () => ({ tenantId: "t1", userId: "u1" }) }));
vi.mock("@/lib/auth/modulo", () => ({ podeNoModulo: m.pode }));
vi.mock("@/lib/empresas/focoServidor", () => ({ recusaDoFoco: m.foco }));
vi.mock("@/lib/bpo/arquivosDaNotaServidor", () => ({ notaEmitidaParaArquivo: m.nota, arquivoDaNotaEmitida: m.arquivo }));
const { GET } = await import("./route");

// O PDF e o XML de uma nota das Notas emitidas (09/12/2026, MEL-1293). Dados de exemplo.

const NOTA = { id: "n1", companyId: "c1", daEmpresa: true };
const pedir = (query: string, accept?: string) => {
  const url = `http://connect/api/notas-emitidas/n1?${query}`;
  return Object.assign(new Request(url, { headers: accept ? { accept } : {} }), { nextUrl: new URL(url) }) as never;
};
const ctx = { params: Promise.resolve({ id: "n1" }) };

beforeEach(() => {
  vi.clearAllMocks();
  m.pode.mockResolvedValue(true);
  m.nota.mockResolvedValue(NOTA);
  m.foco.mockResolvedValue(null);
  m.arquivo.mockResolvedValue({ ok: true, fonte: "omie_nfe", nome: "nfe-9001-1.xml", bytes: new TextEncoder().encode("<nfeProc/>"), tipo: "application/xml; charset=utf-8" });
});

describe("GET /api/notas-emitidas/[id]", () => {
  it("entrega o arquivo como anexo e registra o download na Auditoria", async () => {
    const r = await GET(pedir("formato=xml"), ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Disposition")).toBe('attachment; filename="nfe-9001-1.xml"');
    expect(await r.text()).toBe("<nfeProc/>");
    expect(m.nota).toHaveBeenCalledWith("t1", "n1");
    expect(m.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "financeiro.download.xml_nota_emitida", entityType: "FiscalDocument", entityId: "n1", metadata: { companyId: "c1", arquivo: "nfe-9001-1.xml", fonte: "omie_nfe" } })
    );
  });
  it("sem o módulo (setor ou ligado): 404, sem ler a nota", async () => {
    m.pode.mockResolvedValue(false);
    expect((await GET(pedir("formato=pdf"), ctx)).status).toBe(404);
    expect(m.nota).not.toHaveBeenCalled();
  });
  it("formato fora de pdf/xml: 400", async () => {
    expect((await GET(pedir("formato=zip"), ctx)).status).toBe(400);
  });
  it("nota de outro escritório, inexistente ou que a empresa não emitiu: 404", async () => {
    m.nota.mockResolvedValue(null);
    expect((await GET(pedir("formato=pdf"), ctx)).status).toBe(404);
    m.nota.mockResolvedValue({ ...NOTA, daEmpresa: false });
    expect((await GET(pedir("formato=pdf"), ctx)).status).toBe(404);
    expect(m.arquivo).not.toHaveBeenCalled();
  });
  it("empresa fora do foco: 403, sem buscar o arquivo nem registrar", async () => {
    m.foco.mockResolvedValue("Você está trabalhando na empresa Exemplo.");
    const r = await GET(pedir("formato=pdf"), ctx);
    expect(r.status).toBe(403);
    expect(m.foco).toHaveBeenCalledWith(expect.anything(), ["c1"]);
    expect(m.arquivo).not.toHaveBeenCalled();
    expect(m.audit).not.toHaveBeenCalled();
  });
  it("a falha da fonte volta com o status e o motivo, sem registrar download", async () => {
    m.arquivo.mockResolvedValue({ ok: false, status: 502, erro: "O Omie não devolveu o arquivo: fora do ar." });
    const r = await GET(pedir("formato=pdf"), ctx);
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: "O Omie não devolveu o arquivo: fora do ar." });
    expect(m.audit).not.toHaveBeenCalled();
  });
  it("link de fora do Omie: a tela recebe o link em JSON; o endereço digitado redireciona", async () => {
    m.arquivo.mockResolvedValue({ ok: true, fonte: "link_nfse", nome: "nfse-1.pdf", link: "https://nfse.exemplo.gov.br/1" });
    const json = await GET(pedir("formato=pdf", "application/json"), ctx);
    expect(await json.json()).toEqual({ link: "https://nfse.exemplo.gov.br/1", nome: "nfse-1.pdf" });
    const direto = await GET(pedir("formato=pdf"), ctx);
    expect(direto.status).toBe(302);
    expect(direto.headers.get("location")).toBe("https://nfse.exemplo.gov.br/1");
  });
});
