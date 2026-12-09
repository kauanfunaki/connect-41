import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ conta: vi.fn() }));
vi.mock("@/lib/integracoes/omie/emissaoServidor", () => ({ contaDaEmpresa: m.conta }));

const { arquivoDaNotaEmitida } = await import("./arquivosDaNotaServidor");
const { fetchDoOmieSimulado } = await import("@/lib/integracoes/omie/simulado");
const { esquecerFilasEPausas } = await import("@/lib/integracoes/omie/fila");

// MEL-1293 (09/12/2026): o PDF e o XML da nota lida do Omie, pelo Omie
// simulado do localhost (scripts/omie-simulado/produtos/dfedocs/ObterNfe.json).
// Dados de exemplo.

const PASTA = path.resolve(__dirname, "..", "..", "..", "scripts", "omie-simulado");
const NOTA = {
  id: "n1",
  companyId: "c1",
  daEmpresa: true,
  empresaCnpj: "12345678000190",
  matrizId: null as string | null,
  tipo: "NFE",
  numero: "9001",
  serie: "1",
  chave: null,
  renderizavel: false,
  spedTipo: null,
  spedIdentificador: null,
  omieIdNF: "9300000001",
  nfseUrl: null as string | null,
};
const CONTA = { ok: true, conta: { cred: { appKey: "exemplo", appSecret: "exemplo" }, empresa: { id: "c1" } } };

beforeEach(() => {
  vi.clearAllMocks();
  esquecerFilasEPausas();
  m.conta.mockResolvedValue(CONTA);
});

describe("arquivo da nota lida do Omie (simulado)", () => {
  it("o XML vem do cXmlNfe, com o nome da nota", async () => {
    const r = await arquivoDaNotaEmitida("t1", NOTA, "xml", { fetch: fetchDoOmieSimulado(PASTA) });
    expect(r.ok && "bytes" in r).toBe(true);
    if (!r.ok || !("bytes" in r)) return;
    expect(r.fonte).toBe("omie_nfe");
    expect(r.nome).toBe("nfe-9001-1.xml");
    expect(r.tipo).toBe("application/xml; charset=utf-8");
    expect(new TextDecoder().decode(r.bytes)).toMatch(/^<\?xml[\s\S]*<nNF>9001<\/nNF>/);
  });
  it("o PDF vem do cPdf (data: no simulado) e é um PDF", async () => {
    const r = await arquivoDaNotaEmitida("t1", NOTA, "pdf", { fetch: fetchDoOmieSimulado(PASTA) });
    expect(r.ok && "bytes" in r).toBe(true);
    if (!r.ok || !("bytes" in r)) return;
    expect(r.tipo).toBe("application/pdf");
    expect(Buffer.from(r.bytes).subarray(0, 5).toString()).toBe("%PDF-");
  });
  it("pede ao Omie o ObterNfe com o nIdNfe da nota", async () => {
    const f = vi.fn(fetchDoOmieSimulado(PASTA));
    await arquivoDaNotaEmitida("t1", NOTA, "xml", { fetch: f as unknown as typeof fetch });
    const [url, init] = f.mock.calls[0]!;
    expect(String(url)).toMatch(/\/produtos\/dfedocs\/$/);
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({ call: "ObterNfe", param: [{ nIdNfe: 9300000001 }] });
  });
  it("a nota da filial usa a conta do Omie da matriz", async () => {
    m.conta.mockImplementation(async (_t: string, id: string) => (id === "matriz" ? CONTA : { ok: false, erro: "sem conta" }));
    const r = await arquivoDaNotaEmitida("t1", { ...NOTA, companyId: "filial", matrizId: "matriz" }, "xml", { fetch: fetchDoOmieSimulado(PASTA) });
    expect(r.ok).toBe(true);
    expect(m.conta).toHaveBeenLastCalledWith("t1", "matriz");
  });
  it("sem conta do Omie: 503 com o motivo; sem fonte: 409 sem chamar nada", async () => {
    m.conta.mockResolvedValue({ ok: false, erro: "Esta empresa não tem conta do Omie cadastrada." });
    expect(await arquivoDaNotaEmitida("t1", NOTA, "pdf", { fetch: fetchDoOmieSimulado(PASTA) })).toEqual({
      ok: false,
      status: 503,
      erro: "O arquivo desta nota está no Omie, mas: Esta empresa não tem conta do Omie cadastrada.",
    });
    const f = vi.fn();
    const r = await arquivoDaNotaEmitida("t1", { ...NOTA, tipo: "NFSE", omieIdNF: null }, "xml", { fetch: f as unknown as typeof fetch });
    expect(r).toMatchObject({ ok: false, status: 409 });
    expect(f).not.toHaveBeenCalled();
  });
  it("link de fora do Omie (a NFS-e da prefeitura): redireciona, sem o servidor buscar", async () => {
    const f = vi.fn();
    const r = await arquivoDaNotaEmitida("t1", { ...NOTA, tipo: "NFSE", omieIdNF: null, nfseUrl: "https://nfse.exemplo.gov.br/danfse/1" }, "pdf", { fetch: f as unknown as typeof fetch });
    expect(r).toEqual({ ok: true, fonte: "link_nfse", nome: "nfse-9001-1.pdf", link: "https://nfse.exemplo.gov.br/danfse/1" });
    expect(f).not.toHaveBeenCalled();
  });
  it("link do Omie: o servidor busca os bytes", async () => {
    const f = vi.fn(async () => new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46]), { status: 200 }));
    const r = await arquivoDaNotaEmitida("t1", { ...NOTA, tipo: "NFSE", omieIdNF: null, nfseUrl: "https://app.omie.com.br/danfse/1" }, "pdf", { fetch: f as unknown as typeof fetch });
    expect(r.ok && "bytes" in r && Buffer.from(r.bytes).toString()).toBe("%PDF");
    expect(f).toHaveBeenCalledWith("https://app.omie.com.br/danfse/1", expect.objectContaining({ redirect: "error" }));
  });
});
