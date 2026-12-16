import { beforeEach, describe, expect, it, vi } from "vitest";

// A importação em segundo plano (16/12/2026, FUN-1372), com o Acessórias
// simulado: nenhuma chamada de verdade.
type Linha = Record<string, unknown> & { status: string; pagina: number };
let linha: Linha;
const prisma = {
  contactImport: {
    findMany: vi.fn(async () => (["LENDO", "GRAVANDO"].includes(linha.status) ? [{ id: "i1" }] : [])),
    findUniqueOrThrow: vi.fn(async () => ({ ...linha })),
    updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      // A limpeza das prévias vencidas não acha nenhuma aqui.
      if (!("id" in where)) return { count: 0 };
      if (typeof where.status === "string" && where.status !== linha.status) return { count: 0 };
      aplicar(data);
      return { count: 1 };
    }),
    update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      aplicar(data);
      return { ...linha };
    }),
  },
  company: { findMany: vi.fn(async () => [{ id: "emp-a", cnpj: "11.111.111/0001-11", name: "Empresa A", displayName: null }]) },
  contact: { findMany: vi.fn(async (): Promise<unknown[]> => []), createMany: vi.fn(async () => ({})), updateMany: vi.fn(async () => ({ count: 1 })) },
  contactCompany: { createMany: vi.fn(async () => ({})) },
  $transaction: vi.fn(async (l: Promise<unknown>[]) => Promise.all(l)),
};
function aplicar(data: Record<string, unknown>) {
  for (const [k, v] of Object.entries(data)) {
    linha[k] = v && typeof v === "object" && "increment" in v ? Number(linha[k] ?? 0) + (v as { increment: number }).increment : v;
  }
}
vi.mock("@/lib/prisma", () => ({ getPrisma: () => prisma }));
vi.mock("@/lib/audit", () => ({ logAudit: vi.fn() }));
const api = vi.hoisted(() => ({ listarPaginaComContatos: vi.fn() }));
vi.mock("@/lib/honorarios/servidor/acessoriasClient", () => ({
  ...api,
  conexaoDoEscritorio: async () => ({ pronta: true, conexao: { token: "x", base: "https://exemplo.test" } }),
  ErroAcessorias: class extends Error {},
}));
const { rodarImportacoesDeContatos } = await import("./acessoriasServidor");

const ficha = { Identificador: "11111111000111", Razao: "Empresa A", ContatosNaEmpresa: [{ Nome: "Ana Souza", "E-mail": "ana@cliente.test", Celular: "41999990001" }] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  linha = { id: "i1", tenantId: "t1", status: "LENDO", pagina: 1, lidos: null, empresas: 0, comGenericos: false, criados: 0, ligados: 0, completados: 0, tentativas: 0, startedById: "u1" };
});

describe("importação dos contatos", () => {
  it("lê até a página vazia e para na prévia, sem gravar contato", async () => {
    api.listarPaginaComContatos.mockResolvedValueOnce([ficha]).mockResolvedValueOnce([]);
    expect(await rodarImportacoesDeContatos()).toBe(1);
    expect(linha).toMatchObject({ status: "PREVIA", empresas: 1, pagina: 3, reservadaEm: null });
    expect(prisma.contact.createMany).not.toHaveBeenCalled();
  });

  it("a API que repete a mesma página não vira laço sem fim", async () => {
    api.listarPaginaComContatos.mockResolvedValue([ficha]);
    await rodarImportacoesDeContatos();
    expect(api.listarPaginaComContatos).toHaveBeenCalledTimes(2);
    expect(linha.status).toBe("PREVIA");
  });

  it("falha no meio: tenta de novo da página em que parou e desiste na terceira", async () => {
    api.listarPaginaComContatos.mockResolvedValueOnce([ficha]).mockRejectedValue(new Error("fora do ar"));
    await rodarImportacoesDeContatos();
    expect(linha).toMatchObject({ status: "LENDO", pagina: 2, tentativas: 1 });
    await rodarImportacoesDeContatos();
    expect(api.listarPaginaComContatos.mock.calls.at(-1)![1]).toBe(2);
    await rodarImportacoesDeContatos();
    expect(linha.status).toBe("FALHOU");
  });

  it("sem o campo dos contatos na resposta, acusa em vez de mostrar prévia vazia", async () => {
    api.listarPaginaComContatos.mockResolvedValue([{ Identificador: "11111111000111", Razao: "Empresa A" }]);
    await rodarImportacoesDeContatos();
    expect(linha).toMatchObject({ status: "LENDO", tentativas: 1 });
  });

  it("confirmada, grava sem papel; retomada, o que já entrou não duplica", async () => {
    const lidos = [{ cnpj: "11111111000111", nome: "Empresa A", contatos: [{ nome: "Ana Souza", email: "ana@cliente.test", telefone: "(41) 99999-0001" }] }];
    Object.assign(linha, { status: "GRAVANDO", lidos });
    await rodarImportacoesDeContatos();
    expect(linha).toMatchObject({ status: "CONCLUIDA", criados: 1 });
    const vinculo = (prisma.contactCompany.createMany.mock.calls as unknown as [{ data: Record<string, unknown>[] }][])[0][0].data[0];
    expect(vinculo).not.toHaveProperty("roles");

    Object.assign(linha, { status: "GRAVANDO", lidos });
    prisma.contact.findMany.mockResolvedValueOnce([{ id: "c1", name: "Ana Souza", email: "ana@cliente.test", phone: "(41) 99999-0001", companies: [{ companyId: "emp-a" }] }]);
    await rodarImportacoesDeContatos();
    expect(prisma.contact.createMany).toHaveBeenCalledTimes(1);
    expect(linha.criados).toBe(1);
  });
});
