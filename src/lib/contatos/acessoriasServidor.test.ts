import { beforeEach, describe, expect, it, vi } from "vitest";

// A importação em segundo plano (16/12/2026, FUN-1372), com o Acessórias
// simulado: nenhuma chamada de verdade.
type Linha = Record<string, unknown> & { status: string; pagina: number };
let linha: Linha;
type Empresa = { id: string; number: number; cnpj: string; name: string; displayName: string | null; status: string };
let cadastradas: Empresa[];
const prisma = {
  contactImport: {
    findFirst: vi.fn(async ({ where }: { where: { status: string } }) => (where.status === linha.status ? { ...linha } : null)),
    findMany: vi.fn(async () => (["LENDO", "CADASTRANDO", "GRAVANDO"].includes(linha.status) ? [{ id: "i1" }] : [])),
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
  company: { findMany: vi.fn(async () => cadastradas) },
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
const api = vi.hoisted(() => ({ listarPaginaComContatos: vi.fn(), buscarEmpresa: vi.fn() }));
// A gravação tem teste próprio (empresas/cadastro.test.ts); aqui ela só põe a empresa na lista.
const cadastro = vi.hoisted(() => ({ cadastrarEmpresa: vi.fn() }));
vi.mock("@/lib/empresas/cadastro", () => cadastro);
const receita = vi.hoisted(() => ({ consultarCnpjNaReceita: vi.fn() }));
vi.mock("@/lib/empresas/consultaDoCnpj", () => receita);
vi.mock("@/lib/empresas/contabilistaPadraoDb", () => ({ lerContabilistaPadrao: async () => ({ contabilistaNome: "Contador Exemplo", contabilistaCpf: null, contabilistaCrc: null }) }));
vi.mock("@/lib/honorarios/servidor/acessoriasClient", () => ({
  ...api,
  conexaoDoEscritorio: async () => ({ pronta: true, conexao: { token: "x", base: "https://exemplo.test" } }),
  ErroAcessorias: class extends Error {
    constructor(
      m: string,
      public status: number | null
    ) {
      super(m);
    }
  },
}));
const { confirmarImportacao, pedirCadastroDasEmpresas, previaDaImportacao, rodarImportacoesDeContatos } = await import("./acessoriasServidor");
const { ErroAcessorias } = await import("@/lib/honorarios/servidor/acessoriasClient");

const ficha = { Identificador: "11111111000111", Razao: "Empresa A", ContatosNaEmpresa: [{ Nome: "Ana Souza", "E-mail": "ana@cliente.test", Celular: "41999990001" }] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  cadastradas = [{ id: "emp-a", number: 1, cnpj: "11.111.111/0001-11", name: "Empresa A", displayName: null, status: "ACTIVE" }];
  cadastro.cadastrarEmpresa.mockImplementation(async ({ data }: { data: { cnpj: string; name: string } }) => {
    const nova = { id: `nova-${data.cnpj}`, number: cadastradas.length + 1, cnpj: data.cnpj, name: data.name, displayName: null, status: "ACTIVE" };
    cadastradas.push(nova);
    return { id: nova.id, number: nova.number, extra: undefined };
  });
  receita.consultarCnpjNaReceita.mockResolvedValue({ campos: { city: "Curitiba" }, situacao: "ATIVA" });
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

describe("empresas que só estão no Acessórias", () => {
  const MATRIZ = "22222222000122";
  const FILIAL = "22222222000203";
  const PARADA = "33333333000133";
  const pessoa = (nome: string) => [{ nome, email: `${nome.split(" ")[0].toLowerCase()}@cliente.test`, telefone: null }];
  const ficha = (cnpj: string) => ({ ID: 9, Identificador: cnpj, Razao: "Empresa Nova", Status: "Ativa", Regime: "Lucro Real - Sem Movimento" });
  const previa = () => previaDaImportacao(linha as unknown as { tenantId: string; lidos: unknown }, { comGenericos: false });

  beforeEach(() => {
    cadastradas.push({ id: "emp-p", number: 2, cnpj: PARADA, name: "Empresa Parada", displayName: null, status: "INACTIVE" });
    Object.assign(linha, {
      status: "PREVIA",
      lidos: [
        { cnpj: FILIAL, nome: "Empresa Nova - Filial", contatos: pessoa("Bia Reis") },
        { cnpj: MATRIZ, nome: "Empresa Nova", contatos: pessoa("Caio Luz") },
        { cnpj: PARADA, nome: "Empresa Parada", contatos: pessoa("Davi Sá") },
      ],
    });
    api.buscarEmpresa.mockImplementation(async (_c: unknown, cnpj: string) => ficha(cnpj));
  });

  it("cadastra a matriz antes, liga a filial, e a prévia passa a trazer os contatos", async () => {
    expect((await previa()).plano.criar).toEqual([]);
    expect(await pedirCadastroDasEmpresas("t1", "u2", "i1", [FILIAL, MATRIZ])).toEqual({ pedidas: 2 });
    await rodarImportacoesDeContatos();
    expect(linha.status).toBe("PREVIA");
    // Na Auditoria, quem pediu, e não quem começou a leitura.
    expect(cadastro.cadastrarEmpresa.mock.calls[0][0].userId).toBe("u2");
    const dados = cadastro.cadastrarEmpresa.mock.calls.map((c) => c[0].data);
    expect(dados.map((d) => [d.cnpj, d.parentCompanyId])).toEqual([
      [MATRIZ, null],
      [FILIAL, `nova-${MATRIZ}`],
    ]);
    expect(dados[0]).toMatchObject({ status: "ACTIVE", source: "Acessórias", externalId: "9", taxNoMovement: true, city: "Curitiba", contabilistaNome: "Contador Exemplo" });
    const p = await previa();
    expect(p.plano.criar.map((c) => c.nome).sort()).toEqual(["Bia Reis", "Caio Luz"]);
    expect(p.empresas.cadastradas).toHaveLength(2);
    expect(p.empresas.fora.map((e) => e.existente?.situacao)).toEqual(["inativa"]);
  });

  it("a que já existe inativa não é cadastrada em dobro, nem o segundo clique cadastra de novo", async () => {
    expect(await pedirCadastroDasEmpresas("t1", "u2", "i1", [PARADA])).toHaveProperty("error");
    expect(linha.status).toBe("PREVIA");
    await pedirCadastroDasEmpresas("t1", "u2", "i1", [MATRIZ]);
    expect(await pedirCadastroDasEmpresas("t1", "u2", "i1", [MATRIZ])).toHaveProperty("error");
    await rodarImportacoesDeContatos();
    expect(cadastro.cadastrarEmpresa).toHaveBeenCalledTimes(1);
  });

  it("a passada que caiu depois de gravar não cadastra outra vez", async () => {
    await pedirCadastroDasEmpresas("t1", "u2", "i1", [MATRIZ]);
    cadastradas.push({ id: "ja", number: 3, cnpj: MATRIZ, name: "Empresa Nova", displayName: null, status: "ACTIVE" });
    await rodarImportacoesDeContatos();
    expect(cadastro.cadastrarEmpresa).not.toHaveBeenCalled();
    expect(linha.status).toBe("PREVIA");
  });

  it("sem a Receita, cadastra do mesmo jeito e avisa", async () => {
    receita.consultarCnpjNaReceita.mockResolvedValue(null);
    await pedirCadastroDasEmpresas("t1", "u2", "i1", [MATRIZ]);
    await rodarImportacoesDeContatos();
    expect((await previa()).empresas.cadastradas[0].nota).toContain("complete o endereço");
  });

  it("a que saiu do Acessórias fica com o motivo, e as outras seguem", async () => {
    api.buscarEmpresa.mockImplementation(async (_c: unknown, cnpj: string) => (cnpj === MATRIZ ? { ...ficha(cnpj), Status: "Inativa" } : ficha(cnpj)));
    await pedirCadastroDasEmpresas("t1", "u2", "i1", [MATRIZ, FILIAL]);
    await rodarImportacoesDeContatos();
    const { fora, cadastradas: feitas } = (await previa()).empresas;
    expect(fora.find((e) => e.cnpj === MATRIZ)?.erro).toContain("ativa no Acessórias");
    expect(feitas[0].nota).toContain("filial sem a matriz");
  });

  it("Acessórias fora do ar: na terceira volta para a prévia, sem perder a leitura", async () => {
    api.buscarEmpresa.mockRejectedValue(new ErroAcessorias("fora do ar", null));
    await pedirCadastroDasEmpresas("t1", "u2", "i1", [MATRIZ]);
    for (let n = 0; n < 3; n++) await rodarImportacoesDeContatos();
    expect(linha).toMatchObject({ status: "PREVIA", erro: "fora do ar" });
    expect((await previa()).empresas.fora).toHaveLength(3);
  });

  it("confirmar com os do BPO guarda a escolha para a gravação", async () => {
    linha.lidos = [{ cnpj: "11111111000111", nome: "Empresa A", contatos: [{ nome: "BPO", email: "exemplo@41bpo.com.br", telefone: null }] }];
    expect(await confirmarImportacao("t1", "i1", { comGenericos: false, comBpo: true })).toBe(true);
    await rodarImportacoesDeContatos();
    expect(linha).toMatchObject({ status: "CONCLUIDA", criados: 1 });
  });
});
