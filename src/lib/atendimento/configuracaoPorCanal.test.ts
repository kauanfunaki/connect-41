import { beforeEach, describe, expect, it, vi } from "vitest";

// A configuração por canal (08/12/2026, MEL-1211, decisão 2.4 do Kauan): o
// número do escritório e o do Recrutamento têm Horário, Desfechos e Mensagens
// prontas separados. Editar um canal não muda o outro, e nada passa de um
// escritório (tenant) para outro. Banco em memória, com os comandos de verdade.

type Linha = Record<string, unknown> & { id: string; tenantId: string; canal: string };

const banco = { configs: [] as Linha[], desfechos: [] as Linha[], mensagens: [] as Linha[] };
let seq = 0;
const novoId = () => `id${++seq}`;
const casa = (l: Linha, where: Record<string, unknown>) => Object.entries(where).every(([k, v]) => l[k] === v);
const daChave = (where: { tenantId_canal?: { tenantId: string; canal: string } }) => where.tenantId_canal!;

const prisma = {
  atendimentoConfig: {
    findUnique: vi.fn(async ({ where }) => banco.configs.find((l) => casa(l, daChave(where))) ?? null),
    upsert: vi.fn(async ({ where, create }) => {
      const achada = banco.configs.find((l) => casa(l, daChave(where)));
      if (achada) return achada;
      const nova = { id: novoId(), canal: "escritorio", diasDaSemana: "1,2,3,4,5", abreAs: "08:00", fechaAs: "18:00", boasVindas: null, foraDoHorario: null, ...create };
      banco.configs.push(nova);
      return nova;
    }),
    update: vi.fn(async ({ where, data }) => {
      const achada = banco.configs.find((l) => casa(l, daChave(where)));
      if (!achada) throw new Error("linha não existe");
      Object.assign(achada, data);
      return achada;
    }),
  },
  atendimentoDesfecho: {
    count: vi.fn(async ({ where }) => banco.desfechos.filter((l) => casa(l, where)).length),
    createMany: vi.fn(async ({ data }) => {
      for (const d of data) banco.desfechos.push({ id: novoId(), ativo: true, ...d });
      return { count: data.length };
    }),
    findMany: vi.fn(async ({ where }) =>
      banco.desfechos.filter((l) => casa(l, where)).sort((a, b) => (a.ordem as number) - (b.ordem as number))
    ),
    create: vi.fn(async ({ data }) => {
      const nova = { id: novoId(), ativo: true, ...data };
      banco.desfechos.push(nova);
      return nova;
    }),
    findFirst: vi.fn(async ({ where }) => banco.desfechos.find((l) => casa(l, where)) ?? null),
    update: vi.fn(async ({ where, data }) => Object.assign(banco.desfechos.find((l) => l.id === where.id)!, data)),
  },
  atendimentoMensagemPadrao: {
    findFirst: vi.fn(async ({ where }) => banco.mensagens.find((l) => casa(l, where)) ?? null),
    create: vi.fn(async ({ data }) => {
      const nova = { id: novoId(), ...data };
      banco.mensagens.push(nova);
      return nova;
    }),
    update: vi.fn(async ({ where, data }) => Object.assign(banco.mensagens.find((l) => l.id === where.id)!, data)),
  },
  user: { findMany: vi.fn(async () => []) },
  $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
};

vi.mock("@/lib/prisma", () => ({ getPrisma: () => prisma }));
vi.mock("@/lib/audit", () => ({ logAudit: vi.fn() }));
vi.mock("@/lib/sectors", () => ({
  getSectorMaps: async () => ({ options: [{ value: "fiscal" }, { value: "controladoria" }], labels: {}, colors: {} }),
  sectorLabel: (_: unknown, c: string) => c,
}));
vi.mock("./avisos", () => ({}));
vi.mock("./transporte", () => ({ conexaoPeloId: vi.fn(async () => null), enviarNoAtendimento: vi.fn(), podeEnviarNaConversa: vi.fn() }));

const cmd = await import("./comandos");

const admin = (tenantId = "t1") =>
  ({
    ctx: { userId: "kauan", tenantId, role: "ADMIN", sectors: [], subscriptionReadOnly: false, activeSector: null },
    cfg: { enabled: true, triagem: "controladoria" },
  }) as never;
const doSetor = () =>
  ({
    ctx: { userId: "bia", tenantId: "t1", role: "SECTOR_USER", sectors: ["fiscal"], subscriptionReadOnly: false, activeSector: null },
    cfg: { enabled: true, triagem: "controladoria" },
  }) as never;

const horarioDoEscritorio = {
  integrationId: null,
  diasDaSemana: [1, 2, 3, 4, 5],
  abreAs: "08:00",
  fechaAs: "18:00",
  boasVindas: "Bem-vindo ao escritório",
  foraDoHorario: "Estamos fechados",
  respostasAutomaticas: true,
  diasParaReabrir: 7,
  setores: [],
  ceciLigada: false,
  veemTudo: [],
};
const config = (tenantId: string, canal: string) => banco.configs.find((l) => l.tenantId === tenantId && l.canal === canal);

beforeEach(() => {
  banco.configs = [];
  banco.desfechos = [];
  banco.mensagens = [];
  seq = 0;
  vi.clearAllMocks();
});

describe("Horário por canal", () => {
  it("salvar o Recrutamento grava só a linha do Recrutamento", async () => {
    await cmd.salvarConfiguracao(admin(), horarioDoEscritorio);
    await cmd.salvarConfiguracaoDoRecrutamento(admin(), {
      diasDaSemana: [0, 1, 2, 3, 4, 5, 6],
      abreAs: "07:00",
      fechaAs: "22:00",
      boasVindas: "Oi! Sou o assistente da {escritorio}.",
      foraDoHorario: "A equipe responde amanhã cedo.",
    });
    expect(config("t1", "recrutamento")).toMatchObject({
      diasDaSemana: "0,1,2,3,4,5,6",
      abreAs: "07:00",
      fechaAs: "22:00",
      boasVindas: "Oi! Sou o assistente da {escritorio}.",
      foraDoHorario: "A equipe responde amanhã cedo.",
    });
    expect(config("t1", "escritorio")).toMatchObject({ diasDaSemana: "1,2,3,4,5", abreAs: "08:00", fechaAs: "18:00", boasVindas: "Bem-vindo ao escritório", foraDoHorario: "Estamos fechados" });
  });

  it("salvar o escritório não mexe no Recrutamento", async () => {
    await cmd.salvarConfiguracaoDoRecrutamento(admin(), { diasDaSemana: [6], abreAs: "09:00", fechaAs: "12:00", boasVindas: "", foraDoHorario: "Volto segunda." });
    await cmd.salvarConfiguracao(admin(), { ...horarioDoEscritorio, abreAs: "07:30" });
    expect(config("t1", "recrutamento")).toMatchObject({ diasDaSemana: "6", abreAs: "09:00", fechaAs: "12:00", boasVindas: null, foraDoHorario: "Volto segunda." });
    expect(config("t1", "escritorio")).toMatchObject({ abreAs: "07:30" });
  });

  it("o Recrutamento confere o horário e pede ao menos um dia", async () => {
    await expect(cmd.salvarConfiguracaoDoRecrutamento(admin(), { diasDaSemana: [1], abreAs: "18:00", fechaAs: "08:00", boasVindas: "", foraDoHorario: "" })).rejects.toThrow(/antes do de fechar/);
    await expect(cmd.salvarConfiguracaoDoRecrutamento(admin(), { diasDaSemana: [], abreAs: "08:00", fechaAs: "18:00", boasVindas: "", foraDoHorario: "" })).rejects.toThrow(/ao menos um dia/);
  });

  it("quem não configura não grava o Recrutamento", async () => {
    await expect(cmd.salvarConfiguracaoDoRecrutamento(doSetor(), { diasDaSemana: [1], abreAs: "08:00", fechaAs: "18:00", boasVindas: "", foraDoHorario: "" })).rejects.toThrow(/administrador/);
    expect(banco.configs).toHaveLength(0);
  });

  it("um escritório não grava a linha de outro", async () => {
    await cmd.salvarConfiguracaoDoRecrutamento(admin("t2"), { diasDaSemana: [1], abreAs: "08:00", fechaAs: "18:00", boasVindas: "", foraDoHorario: "Fora" });
    expect(config("t1", "recrutamento")).toBeUndefined();
    expect(config("t2", "recrutamento")).toMatchObject({ foraDoHorario: "Fora" });
  });
});

describe("Desfechos por canal", () => {
  it("cada canal começa com a sua lista; o Recrutamento, com os de sempre da caixa dele", async () => {
    await cmd.criarDesfecho(admin(), "Entrevista marcada", "recrutamento");
    const doRecrutamento = banco.desfechos.filter((d) => d.canal === "recrutamento").map((d) => d.label);
    expect(doRecrutamento).toEqual(["Resolvido", "Candidato parou de responder", "Não era sobre vaga", "Teste interno", "Outro", "Entrevista marcada"]);
    expect(banco.desfechos.filter((d) => d.canal === "escritorio")).toHaveLength(0);
  });

  it("criar no escritório não aparece no Recrutamento, e o mesmo nome pode existir nos dois", async () => {
    await cmd.criarDesfecho(admin(), "Resolvido", "recrutamento").catch((e) => e);
    await cmd.criarDesfecho(admin(), "Reunião marcada");
    const nomes = (canal: string) => banco.desfechos.filter((d) => d.canal === canal).map((d) => d.label);
    expect(nomes("escritorio")).toContain("Reunião marcada");
    expect(nomes("recrutamento")).not.toContain("Reunião marcada");
    expect(nomes("escritorio")).toContain("Resolvido");
    expect(nomes("recrutamento")).toContain("Resolvido");
  });

  it("o nome de um desfecho do Recrutamento cabe na coluna do atendimento (40)", async () => {
    await expect(cmd.criarDesfecho(admin(), "x".repeat(41), "recrutamento")).rejects.toThrow(/1 a 40/);
    await cmd.criarDesfecho(admin(), "x".repeat(41));
    expect(banco.desfechos.some((d) => d.canal === "escritorio" && d.label === "x".repeat(41))).toBe(true);
  });

  it("reordenar o Recrutamento confere só a lista dele", async () => {
    await cmd.criarDesfecho(admin(), "Reunião marcada");
    await cmd.criarDesfecho(admin(), "Entrevista marcada", "recrutamento");
    const doRecrutamento = banco.desfechos.filter((d) => d.canal === "recrutamento").map((d) => d.id);
    const doEscritorio = banco.desfechos.filter((d) => d.canal === "escritorio").map((d) => d.id);
    await cmd.reordenarDesfechos(admin(), [...doRecrutamento].reverse(), "recrutamento");
    expect(banco.desfechos.find((d) => d.label === "Entrevista marcada")!.ordem).toBe(0);
    await expect(cmd.reordenarDesfechos(admin(), [...doRecrutamento, doEscritorio[0]!], "recrutamento")).rejects.toThrow(/lista mudou/);
  });

  it("editar um desfecho de outro escritório não acha nada", async () => {
    await cmd.criarDesfecho(admin(), "Entrevista marcada", "recrutamento");
    const id = banco.desfechos.find((d) => d.label === "Entrevista marcada")!.id;
    await expect(cmd.editarDesfecho(admin("t2"), id, { label: "Trocado" })).rejects.toThrow(/não encontrado/);
    expect(banco.desfechos.find((d) => d.id === id)!.label).toBe("Entrevista marcada");
  });
});

describe("Mensagens prontas por canal", () => {
  it("a do Recrutamento é criada no canal dele e sem setor", async () => {
    await cmd.salvarMensagemPadrao(admin(), { id: null, titulo: "Documentos", sectorCode: "fiscal", texto: "Oi {nome do contato}!", ativo: true }, "recrutamento");
    expect(banco.mensagens[0]).toMatchObject({ canal: "recrutamento", sectorCode: null, titulo: "Documentos" });
  });

  it("editar segue o canal da própria mensagem, não o da tela", async () => {
    await cmd.salvarMensagemPadrao(admin(), { id: null, titulo: "Boas-vindas", sectorCode: null, texto: "Olá", ativo: true });
    const id = banco.mensagens[0]!.id;
    await cmd.salvarMensagemPadrao(admin(), { id, titulo: "Boas-vindas", sectorCode: null, texto: "Olá de novo", ativo: true }, "recrutamento");
    expect(banco.mensagens).toHaveLength(1);
    expect(banco.mensagens[0]).toMatchObject({ canal: "escritorio", texto: "Olá de novo" });
  });

  it("o gestor de um setor não cria mensagem no Recrutamento", async () => {
    const gestor = {
      ctx: { userId: "bia", tenantId: "t1", role: "SECTOR_ADMIN", sectors: ["fiscal"], subscriptionReadOnly: false, activeSector: null },
      cfg: { enabled: true, triagem: "controladoria" },
    } as never;
    await expect(cmd.salvarMensagemPadrao(gestor, { id: null, titulo: "X", sectorCode: "fiscal", texto: "Y", ativo: true }, "recrutamento")).rejects.toThrow(/não pode/);
    expect(banco.mensagens).toHaveLength(0);
  });

  it("editar a mensagem de outro escritório não acha nada", async () => {
    await cmd.salvarMensagemPadrao(admin(), { id: null, titulo: "A", sectorCode: null, texto: "B", ativo: true }, "recrutamento");
    const id = banco.mensagens[0]!.id;
    await expect(cmd.salvarMensagemPadrao(admin("t2"), { id, titulo: "A", sectorCode: null, texto: "trocado", ativo: true }, "recrutamento")).rejects.toThrow(/não encontrada/);
    expect(banco.mensagens[0]!.texto).toBe("B");
  });
});
