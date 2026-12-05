import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ pode: vi.fn(), motor: null as unknown, fetch: vi.fn(), visiveis: [] as { cnpj: string }[] }));
vi.mock("@/lib/auth/context", () => ({ getAuthContext: async () => ({ tenantId: "t1", userId: "u1" }) }));
vi.mock("@/lib/auth/modulo", () => ({ podeNoModulo: m.pode }));
vi.mock("@/lib/fiscal/motor/servidor", () => ({ abrirMotor: async () => m.motor, estabelecimentosDaRaiz: async () => ({ visiveis: m.visiveis, semCadastro: [], semMotor: [] }) }));
const { criarClienteDoMotor } = await import("@/lib/sped/motor");
const { GET } = await import("./route");

// Relatório da pré-validação na aba Validação (04/12/2026, MIG-1056, fase 4). Dados de exemplo.
const ARQUIVO = { id: 301, obrigacao: "icms_ipi", cnpj: "11222333000181", empresa_id: 1, competencia: "2026-11", data_ini: "2026-11-01", data_fim: "2026-11-30", versao: 1, considerado: true, superado_por: null, gerado_em: "2026-12-01T12:00:00+00:00", nome_arquivo: "x.txt", validacao: { estado: "ok" }, entrega: { estado: "nao_registrada" }, defasado: false };
const RELATORIO = "Registro C170 · linha 12: campo obrigatório vazio\n";

function pedido(url: string, id = "301") {
  const req = new Request(url) as never;
  Object.assign(req, { nextUrl: new URL(url) });
  return [req, { params: Promise.resolve({ id }) }] as const;
}

beforeEach(() => {
  vi.clearAllMocks();
  m.pode.mockResolvedValue(true);
  m.visiveis = [{ cnpj: "11222333000181" }];
  m.fetch.mockImplementation(async (url: string) => String(url).includes("/validacao/relatorio")
    ? new Response(RELATORIO, { headers: { "Content-Type": "text/plain; charset=utf-8" } })
    : new Response(JSON.stringify(ARQUIVO), { headers: { "Content-Type": "application/json" } }));
  m.motor = { raizes: ["11222333"], escrita: false, cliente: criarClienteDoMotor({ baseUrl: "https://motor", token: "t", tokenEscrita: null }, { fetch: m.fetch as never }) };
});

describe("relatório da pré-validação", () => {
  it("abre o texto do motor na aba; com baixar=1 vem como arquivo", async () => {
    const r = await GET(...pedido("http://connect/api/fiscal/sped/arquivos/301/validacao/relatorio?raiz=11222333&validacao=78"));
    expect(r.status).toBe(200);
    expect(await r.text()).toBe(RELATORIO);
    expect(r.headers.get("Content-Disposition")).toBe('inline; filename="validacao-sped-301.txt"');
    expect(m.fetch.mock.calls.map((c) => String(c[0]))).toContain("https://motor/api/connect/v1/arquivos/301/validacao/relatorio?cnpj_raiz=11222333&validacao_id=78");
    const baixado = await GET(...pedido("http://connect/api/fiscal/sped/arquivos/301/validacao/relatorio?raiz=11222333&baixar=1"));
    expect(baixado.headers.get("Content-Disposition")).toBe('attachment; filename="validacao-sped-301.txt"');
  });
  it("sem o módulo, raiz fora do escritório ou id inválido: 404 sem chamar o motor", async () => {
    expect((await GET(...pedido("http://connect/x?raiz=99999999"))).status).toBe(404);
    expect((await GET(...pedido("http://connect/x?raiz=11222333", "abc"))).status).toBe(404);
    m.pode.mockResolvedValue(false);
    expect((await GET(...pedido("http://connect/x?raiz=11222333"))).status).toBe(404);
    expect(m.fetch).not.toHaveBeenCalled();
  });
  it("arquivo de estabelecimento que a pessoa não vê: 404, sem ler o relatório", async () => {
    m.visiveis = [{ cnpj: "11222333000262" }];
    expect((await GET(...pedido("http://connect/x?raiz=11222333"))).status).toBe(404);
    expect(m.fetch.mock.calls.some((c) => String(c[0]).includes("/relatorio"))).toBe(false);
  });
});
