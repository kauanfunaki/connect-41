import { beforeEach, describe, expect, it, vi } from "vitest";
import { CABECALHO_DO_CAMINHO, caminhoComSlug, destinoDoSlugAntigo } from "./slugAnterior";

// Os links antigos do slug do tenant (08/12/2026, MIG-1195, decisão 2.5 do
// Kauan): `/carreiras/<antigo>/…` e `/pedido/<antigo>/…` redirecionam (308)
// para o slug de agora, com o resto do caminho e a query.

describe("para onde vai o link antigo", () => {
  it("troca só o slug e mantém o resto do caminho e a query", () => {
    expect(destinoDoSlugAntigo("/carreiras/antigo", "carreiras", "antigo", "novo")).toBe("/carreiras/novo");
    expect(destinoDoSlugAntigo("/carreiras/antigo/vagas?area=fiscal&p=2", "carreiras", "antigo", "novo")).toBe("/carreiras/novo/vagas?area=fiscal&p=2");
    expect(destinoDoSlugAntigo("/carreiras/antigo/v123", "carreiras", "antigo", "novo")).toBe("/carreiras/novo/v123");
    expect(destinoDoSlugAntigo("/carreiras/antigo/minha-conta/entrar?t=abc", "carreiras", "antigo", "novo")).toBe("/carreiras/novo/minha-conta/entrar?t=abc");
    expect(destinoDoSlugAntigo("/carreiras/antigo?utm_source=x", "carreiras", "antigo", "novo")).toBe("/carreiras/novo?utm_source=x");
    expect(destinoDoSlugAntigo("/pedido/antigo/assunto-1?nome=Ana", "pedido", "antigo", "novo")).toBe("/pedido/novo/assunto-1?nome=Ana");
  });

  it("não confunde slug que só começa igual, nem o outro prefixo", () => {
    expect(destinoDoSlugAntigo("/carreiras/antigo-2/vagas", "carreiras", "antigo", "novo")).toBeNull();
    expect(destinoDoSlugAntigo("/pedido/antigo/assunto", "carreiras", "antigo", "novo")).toBeNull();
    expect(destinoDoSlugAntigo("/carreiras/outro", "carreiras", "antigo", "novo")).toBeNull();
  });

  it("nunca monta endereço para fora do Connect", () => {
    expect(destinoDoSlugAntigo("/carreiras/antigo//evil.example", "carreiras", "antigo", "novo")).toBeNull();
    expect(destinoDoSlugAntigo("/carreiras/antigo", "carreiras", "antigo", "//evil.example")).toBeNull();
    expect(destinoDoSlugAntigo("/carreiras/antigo", "carreiras", "antigo", "https://evil.example")).toBeNull();
    expect(destinoDoSlugAntigo(null, "carreiras", "antigo", "novo")).toBeNull();
    expect(destinoDoSlugAntigo("", "carreiras", "antigo", "novo")).toBeNull();
  });

  it("o proxy só passa o caminho dos links com slug", () => {
    expect(caminhoComSlug("/carreiras/antigo/vagas")).toBe(true);
    expect(caminhoComSlug("/pedido/antigo/assunto")).toBe(true);
    expect(caminhoComSlug("/carreiras")).toBe(false);
    expect(caminhoComSlug("/home")).toBe(false);
  });
});

// ─── O lado do servidor (layouts) ────────────────────────────────────────────

const prisma = {
  tenant: { findUnique: vi.fn() },
  tenantSlugAnterior: { findUnique: vi.fn() },
};
const cabecalhos = new Map<string, string>();
const permanentRedirect = vi.fn((destino: string) => {
  throw new Error(`NEXT_REDIRECT ${destino}`);
});
vi.mock("@/lib/prisma", () => ({ getPrisma: () => prisma }));
vi.mock("next/headers", () => ({ headers: async () => ({ get: (n: string) => cabecalhos.get(n) ?? null }) }));
vi.mock("next/navigation", () => ({ permanentRedirect: (d: string) => permanentRedirect(d) }));
const { redirecionarSeSlugAntigo, slugAtualDoAnterior } = await import("./slugAnteriorServidor");

/** Banco: o tenant t1 se chamava "antigo" e hoje é "novo". */
function banco(o: { ativo?: boolean; antigoEhDeAlguem?: boolean } = {}) {
  prisma.tenant.findUnique.mockImplementation(async ({ where }: { where: { slug?: string; id?: string } }) => {
    if (where.slug === "novo") return { id: "t1" };
    if (where.slug === "antigo") return o.antigoEhDeAlguem ? { id: "t2" } : null;
    if (where.id === "t1") return { slug: "novo", active: o.ativo ?? true };
    return null;
  });
  prisma.tenantSlugAnterior.findUnique.mockImplementation(async ({ where }: { where: { slug: string } }) => (where.slug === "antigo" ? { tenantId: "t1" } : null));
}

beforeEach(() => {
  vi.clearAllMocks();
  cabecalhos.clear();
  banco();
});

describe("o slug de agora de um slug antigo", () => {
  it("acha o escritório pelo slug anterior", async () => {
    expect(await slugAtualDoAnterior("antigo")).toBe("novo");
  });

  it("slug de um escritório de hoje vale ele, mesmo que já tenha sido de outro", async () => {
    banco({ antigoEhDeAlguem: true });
    expect(await slugAtualDoAnterior("antigo")).toBeNull();
    expect(await slugAtualDoAnterior("novo")).toBeNull();
  });

  it("slug que nunca existiu, ou escritório desligado, não redireciona", async () => {
    expect(await slugAtualDoAnterior("nunca")).toBeNull();
    banco({ ativo: false });
    expect(await slugAtualDoAnterior("antigo")).toBeNull();
  });
});

describe("o redirecionamento no layout", () => {
  it("o link antigo do portal vai para o novo (308), com o resto e a query", async () => {
    cabecalhos.set(CABECALHO_DO_CAMINHO, "/carreiras/antigo/vagas?area=fiscal");
    await expect(redirecionarSeSlugAntigo("carreiras", "antigo")).rejects.toThrow("NEXT_REDIRECT /carreiras/novo/vagas?area=fiscal");
    expect(permanentRedirect).toHaveBeenCalledWith("/carreiras/novo/vagas?area=fiscal");
  });

  it("o link antigo do pedido público vai para o novo, com o assunto", async () => {
    cabecalhos.set(CABECALHO_DO_CAMINHO, "/pedido/antigo/assunto-1");
    await expect(redirecionarSeSlugAntigo("pedido", "antigo")).rejects.toThrow("NEXT_REDIRECT /pedido/novo/assunto-1");
  });

  it("o slug de agora segue sem redirecionar", async () => {
    cabecalhos.set(CABECALHO_DO_CAMINHO, "/carreiras/novo/vagas");
    await redirecionarSeSlugAntigo("carreiras", "novo");
    expect(permanentRedirect).not.toHaveBeenCalled();
  });

  it("sem o cabeçalho do proxy (o endereço próprio do 41 Carreiras), não faz nada nem lê o banco", async () => {
    await redirecionarSeSlugAntigo("carreiras", "antigo");
    expect(permanentRedirect).not.toHaveBeenCalled();
    expect(prisma.tenant.findUnique).not.toHaveBeenCalled();
  });
});
