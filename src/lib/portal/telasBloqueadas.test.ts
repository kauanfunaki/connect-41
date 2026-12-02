import { beforeEach, describe, expect, it, vi } from "vitest";

// A leitura das telas bloqueadas (14/10/2026): só as do escritório pedido, só
// as que podem ser bloqueadas, e nunca derruba o portal — sem a tabela
// (deploy antes da migration) ou com erro de banco, nada fica bloqueado.

const m = vi.hoisted(() => ({ findMany: vi.fn(), excecoes: vi.fn(), empresa: vi.fn(), daConta: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    portalTelaBloqueada: { findMany: m.findMany },
    portalTelaDaEmpresa: { findMany: m.excecoes },
    company: { findFirst: m.empresa },
  }),
}));
vi.mock("./empresasDaContaDb", () => ({ lerEmpresasDaConta: m.daConta }));

const { lerExcecoesDeTelas, lerTelasBloqueadas, telaBloqueadaNoPortal, telasBloqueadasDoPortal } = await import("./telasBloqueadas");

const semTabela = () => Object.assign(new Error("The table `portal_telas_bloqueadas` does not exist"), { code: "P2021" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("lerTelasBloqueadas", () => {
  it("lê só o escritório pedido", async () => {
    m.findMany.mockResolvedValueOnce([{ href: "/portal/dre" }, { href: "/portal/pendencias" }]);
    const r = await lerTelasBloqueadas("escritorio-a");
    expect(m.findMany).toHaveBeenCalledWith({ where: { tenantId: "escritorio-a" }, select: { href: true } });
    expect(r.situacao).toBe("ok");
    expect([...r.bloqueadas].sort()).toEqual(["/portal/dre", "/portal/pendencias"]);
  });

  it("linha do Início, de Minha conta, da Ajuda ou de tela que saiu do catálogo não bloqueia nada", async () => {
    m.findMany.mockResolvedValueOnce([
      { href: "/portal" },
      { href: "/portal/conta" },
      { href: "/portal/ajuda" },
      { href: "/portal/tela-que-saiu" },
      { href: "/portal/dre" },
    ]);
    expect([...(await lerTelasBloqueadas("escritorio-a")).bloqueadas]).toEqual(["/portal/dre"]);
  });

  it("sem escritório, nem consulta", async () => {
    expect((await lerTelasBloqueadas("")).bloqueadas.size).toBe(0);
    expect(m.findMany).not.toHaveBeenCalled();
  });

  it("sem a tabela (migration que ainda não rodou): nada bloqueado, sem lançar", async () => {
    m.findMany.mockRejectedValueOnce(semTabela());
    const r = await lerTelasBloqueadas("escritorio-a");
    expect(r).toEqual({ bloqueadas: new Set(), situacao: "sem-tabela" });
  });

  it("banco recusando a leitura: nada bloqueado, sem lançar", async () => {
    m.findMany.mockRejectedValueOnce(new Error("conexão"));
    const r = await lerTelasBloqueadas("escritorio-a");
    expect(r).toEqual({ bloqueadas: new Set(), situacao: "erro" });
    expect(console.error).toHaveBeenCalled();
  });
});

describe("telaBloqueadaNoPortal — a pergunta de cada tela", () => {
  it("bloqueada só a que o escritório bloqueou", async () => {
    m.findMany.mockResolvedValue([{ href: "/portal/aprovacoes" }]);
    expect(await telaBloqueadaNoPortal("escritorio-a", "/portal/aprovacoes")).toBe(true);
    expect(await telaBloqueadaNoPortal("escritorio-a", "/portal/dre")).toBe(false);
    expect(m.findMany).toHaveBeenLastCalledWith({ where: { tenantId: "escritorio-a" }, select: { href: true } });
  });

  it("sem a tabela, nenhuma tela bloqueada — o portal de antes", async () => {
    m.findMany.mockRejectedValue(semTabela());
    expect(await telaBloqueadaNoPortal("escritorio-a", "/portal/aprovacoes")).toBe(false);
    expect((await telasBloqueadasDoPortal("escritorio-a")).size).toBe(0);
  });
});

describe("a exceção por empresa (02/12/2026, FUN-968)", () => {
  it("pela conta: as empresas do acesso e as exceções delas (e da matriz de quem vem pela matriz)", async () => {
    m.findMany.mockResolvedValue([{ href: "/portal/dre" }]);
    m.daConta.mockResolvedValue(
      new Map([
        ["matriz", { tipo: "direto", incluiFiliais: true }],
        ["filial", { tipo: "matriz", matrizId: "matriz" }],
      ])
    );
    m.excecoes.mockResolvedValue([{ companyId: "matriz", href: "/portal/dre", liberada: true }]);
    const r = await lerTelasBloqueadas("escritorio-a", { conta: "conta-1" });
    expect(m.daConta).toHaveBeenCalledWith("escritorio-a", "conta-1");
    expect(m.excecoes).toHaveBeenCalledWith({
      where: { tenantId: "escritorio-a", companyId: { in: ["matriz", "filial"] } },
      select: { companyId: true, href: true, liberada: true },
    });
    expect(r.bloqueadas.has("/portal/dre")).toBe(false);
  });

  it("pela empresa: a dela, senão a da matriz", async () => {
    m.findMany.mockResolvedValue([]);
    m.empresa.mockResolvedValue({ parentCompanyId: "matriz" });
    m.excecoes.mockResolvedValue([{ companyId: "matriz", href: "/portal/fluxo-de-caixa", liberada: false }]);
    expect(await telaBloqueadaNoPortal("escritorio-a", "/portal/fluxo-de-caixa", { empresa: "filial" })).toBe(true);
    expect(await telaBloqueadaNoPortal("escritorio-a", "/portal/dre", { empresa: "filial" })).toBe(false);
  });

  it("sem a tabela das exceções (migration que ainda não rodou): vale o escritório, sem lançar", async () => {
    m.findMany.mockResolvedValue([{ href: "/portal/dre" }]);
    m.daConta.mockResolvedValue(new Map([["a", { tipo: "direto", incluiFiliais: true }]]));
    m.excecoes.mockRejectedValue(Object.assign(new Error("The table `portal_telas_empresa` does not exist"), { code: "P2021" }));
    const r = await lerTelasBloqueadas("escritorio-a", { conta: "conta-1" });
    expect([...r.bloqueadas]).toEqual(["/portal/dre"]);
    expect(r.situacao).toBe("ok");
  });

  it("erro ao ler as empresas do acesso: vale o escritório", async () => {
    m.findMany.mockResolvedValue([{ href: "/portal/dre" }]);
    m.daConta.mockRejectedValue(new Error("conexão"));
    expect([...(await lerTelasBloqueadas("escritorio-a", { conta: "conta-1" })).bloqueadas]).toEqual(["/portal/dre"]);
    expect(m.excecoes).not.toHaveBeenCalled();
  });

  it("lerExcecoesDeTelas: sem empresa pedida, nem consulta", async () => {
    expect((await lerExcecoesDeTelas("escritorio-a", [])).excecoes).toEqual([]);
    expect(m.excecoes).not.toHaveBeenCalled();
  });
});
