import { beforeEach, describe, expect, it, vi } from "vitest";

// Os gatilhos de registro novo (02/12/2026, funcionalidade-955, 3º grupo em
// diante): o que foi criado depois de ligado o gatilho vira uma tarefa só.
const prisma = {
  gatilhoDoQuadro: { findMany: vi.fn() },
  disparoDoGatilho: { findMany: vi.fn(), create: vi.fn() },
  pipeline: { findFirst: vi.fn() },
  // A tarefa que a origem já abriu (18/12/2026, FUN-1472).
  pipelineItem: { findFirst: vi.fn() },
  serviceRequest: { findMany: vi.fn() },
  dp2Rescisao: { findMany: vi.fn() },
  dp2Ferias: { findMany: vi.fn() },
  dp2EventoEsocial: { findMany: vi.fn() },
  vaga: { findMany: vi.fn() },
  candidatura: { findMany: vi.fn() },
  robotTask: { findMany: vi.fn() },
  spedFiscalGeneration: { findMany: vi.fn() },
  company: { findMany: vi.fn() },
  clientRequest: { findMany: vi.fn() },
  financeApprovalEvent: { findMany: vi.fn() },
  lead: { findMany: vi.fn() },
  handoffSector: { findMany: vi.fn() },
  person: { findMany: vi.fn() },
};
vi.mock("@/lib/prisma", () => ({ getPrisma: () => prisma }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const modulos = vi.hoisted(() => ({ isModuleEnabled: vi.fn() }));
vi.mock("@/lib/modules", () => modulos);
vi.mock("@/lib/sectors", async (original) => ({ ...(await original<typeof import("@/lib/sectors")>()), getSectorMaps: vi.fn().mockResolvedValue({ labels: { societario: "Societário" } }) }));
vi.mock("@/lib/sectorUsers", () => ({ getSectorUsers: vi.fn().mockResolvedValue([]) }));
const criadas: ({ title: string; description: string; dueDate: Date | null; origemId: string; origemTipo: string } & Record<string, unknown>)[] = [];
vi.mock("@/lib/enderecoCurtoNumeracao", () => ({
  criarComNumero: vi.fn(async (_tipo: string, _tenant: string, fn: (tx: unknown, n: number) => Promise<unknown>) => {
    let item: { title: string; description: string; dueDate: Date | null } | null = null;
    const tx = {
      pipelineItem: { create: vi.fn(async ({ data }: { data: { title: string; description: string; dueDate: Date | null } }) => { item = data; return { id: "item" }; }) },
      disparoDoGatilho: { create: vi.fn(async ({ data }: { data: { origemId: string; origemTipo: string } }) => { criadas.push({ ...item!, origemId: data.origemId, origemTipo: data.origemTipo }); }) },
    };
    return fn(tx, 1);
  }),
}));

const { rodarGatilhosDosQuadros } = await import("./gatilhosServidor");

const ligadoEm = new Date("2026-12-01T12:00:00Z");
const gatilho = (evento: string, sectorCode: string) => ({ id: `g-${evento}`, tenantId: "t1", sectorCode, pipelineId: "q1", evento, stageId: null, responsavelId: null, createdAt: ligadoEm });

beforeEach(() => {
  vi.clearAllMocks();
  criadas.length = 0;
  modulos.isModuleEnabled.mockResolvedValue(true);
  prisma.pipeline.findFirst.mockResolvedValue({ stages: [{ id: "entrada" }] });
  prisma.disparoDoGatilho.findMany.mockResolvedValue([]);
  prisma.disparoDoGatilho.create.mockResolvedValue({});
  prisma.pipelineItem.findFirst.mockResolvedValue(null);
});

describe("solicitação do portal chegou ao setor", () => {
  it("busca só as do setor do gatilho, depois de ligado, e abre a tarefa com o prazo de resposta", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("solicitacao.no_setor", "fiscal")]);
    const prazo = new Date("2026-12-04T20:00:00Z");
    prisma.serviceRequest.findMany.mockResolvedValue([
      { id: "s1", number: 12, description: "Preciso da   segunda via\n da guia <urgente>", responseDue: prazo, subject: { label: "Segunda via de guia" }, company: { name: "PADARIA EXEMPLO LTDA", displayName: "Padaria Exemplo" } },
    ]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(1);
    const where = prisma.serviceRequest.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ tenantId: "t1", sectorCode: "fiscal" });
    expect(where.createdAt.gte.getTime()).toBeGreaterThanOrEqual(ligadoEm.getTime());
    expect(criadas).toEqual([expect.objectContaining({ title: "Solicitação nº 12 — Segunda via de guia · Padaria Exemplo", origemId: "s1", origemTipo: "ServiceRequest", dueDate: prazo })]);
    expect(criadas[0].description).toContain("Preciso da segunda via da guia &lt;urgente&gt;");
    expect(criadas[0].description).toContain('href="/solicitacoes/');
  });

  it("o que já abriu fica de fora da busca", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("solicitacao.no_setor", "fiscal")]);
    prisma.disparoDoGatilho.findMany.mockResolvedValue([{ origemId: "s1" }]);
    prisma.serviceRequest.findMany.mockResolvedValue([]);
    await rodarGatilhosDosQuadros();
    expect(prisma.serviceRequest.findMany.mock.calls[0][0].where.id).toEqual({ notIn: ["s1"] });
    expect(criadas).toEqual([]);
  });

  it("sem o módulo de solicitações, não lê", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("solicitacao.no_setor", "fiscal")]);
    modulos.isModuleEnabled.mockResolvedValue(false);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(0);
    expect(prisma.serviceRequest.findMany).not.toHaveBeenCalled();
  });
});

describe("transferência chegou ao setor (FUN-1425)", () => {
  const parte = (extra: object = {}) => ({
    id: "p1", instruction: "Conferir o <saldo>", assignees: [{ userId: "ana" }], tasks: [{ title: "Baixar a inscrição" }],
    handoff: { number: 8, subject: "Baixa de CNPJ", description: "Geral", fromSector: "societario", priority: "HIGH", prazo: new Date("2026-12-20T00:00:00Z"), entityType: "COMPANY", entityId: "c1" },
    ...extra,
  });

  it("abre a tarefa da parte do setor, com a empresa, o prazo, a prioridade e quem responde pela parte", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("transferencia.no_setor", "fiscal")]);
    prisma.handoffSector.findMany.mockResolvedValue([parte()]);
    prisma.company.findMany.mockResolvedValue([{ id: "c1", name: "PADARIA EXEMPLO LTDA", displayName: "Padaria Exemplo" }]);
    prisma.person.findMany.mockResolvedValue([]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(1);
    expect(prisma.handoffSector.findMany.mock.calls[0][0].where).toMatchObject({ tenantId: "t1", sectorCode: "fiscal", status: { in: ["NEW", "IN_PROGRESS"] } });
    expect(criadas[0]).toMatchObject({
      title: "Transferência nº 8 — Baixa de CNPJ · Padaria Exemplo", origemTipo: "HandoffSector", origemId: "p1", priority: 1,
      entityType: "COMPANY", entityId: "c1", dueDate: new Date("2026-12-20T00:00:00Z"), assignees: { create: [{ userId: "ana" }] },
    });
    expect(criadas[0].description).toContain("Conferir o &lt;saldo&gt;");
    expect(criadas[0].description).toContain("<li>Baixar a inscrição</li>");
    expect(criadas[0].description).toContain("pelo setor Societário");
    // A parte fica na coluna única da tarefa (18/12/2026, FUN-1472).
    expect(criadas[0]).toMatchObject({ handoffSectorId: "p1" });
  });

  it("a parte que já virou tarefa (pela abertura automática do setor) não abre outra: só registra o disparo", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("transferencia.no_setor", "fiscal")]);
    prisma.handoffSector.findMany.mockResolvedValue([parte()]);
    prisma.company.findMany.mockResolvedValue([]);
    prisma.person.findMany.mockResolvedValue([]);
    prisma.pipelineItem.findFirst.mockResolvedValue({ id: "ja-existe" });
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(0);
    expect(criadas).toHaveLength(0);
    expect(prisma.pipelineItem.findFirst.mock.calls[0][0].where).toEqual({ tenantId: "t1", handoffSectorId: "p1" });
    expect(prisma.disparoDoGatilho.create.mock.calls[0][0].data).toMatchObject({ gatilhoId: "g-transferencia.no_setor", origemTipo: "HandoffSector", origemId: "p1", pipelineItemId: "ja-existe" });
  });

  it("empresa que não existe mais: abre sem vínculo e sem responsável", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("transferencia.no_setor", "fiscal")]);
    prisma.handoffSector.findMany.mockResolvedValue([parte({ assignees: [], tasks: [] })]);
    prisma.company.findMany.mockResolvedValue([]);
    prisma.person.findMany.mockResolvedValue([]);
    await rodarGatilhosDosQuadros();
    expect(criadas[0].title).toBe("Transferência nº 8 — Baixa de CNPJ");
    expect(criadas[0]).not.toHaveProperty("entityId");
  });
});

// O 4º grupo (02/12/2026): o DP. Desde 07/12/2026 (MIG-1173, etapa 2 do DP
// único) a origem é o DP que calcula a folha: rescisão e férias gravadas e o
// S-2230 do eSocial.
describe("gatilhos do DP", () => {
  const pessoa = { name: "Ana Souza", currentCompany: { name: "PADARIA EXEMPLO LTDA", displayName: "Padaria Exemplo" } };

  it("rescisão registrada: a rescisão gravada no DP, com o prazo no desligamento e o link da tela de Rescisões", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("dp.rescisao", "dp")]);
    const dia = new Date("2026-12-15T00:00:00Z");
    prisma.dp2Rescisao.findMany.mockResolvedValue([{ id: "r1", companyId: "c1", personId: "p1", motivo: "DISPENSA_SEM_JUSTA_CAUSA", desligamento: dia, person: pessoa }]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(1);
    expect(prisma.dp2Rescisao.findMany.mock.calls[0][0].where).toMatchObject({ tenantId: "t1" });
    expect(criadas).toEqual([expect.objectContaining({ title: "Rescisão — Ana Souza · Padaria Exemplo", origemTipo: "Dp2Rescisao", dueDate: dia })]);
    expect(criadas[0].description).toContain('href="/dp/rescisoes?empresa=c1&amp;pessoa=p1"');
    expect(criadas[0].description).toContain("15/12/2026");
  });

  it("férias registradas: o prazo é o início do gozo; sem empresa, o nome fica só com a pessoa", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("dp.ferias", "dp")]);
    const inicio = new Date("2027-01-05T00:00:00Z");
    prisma.dp2Ferias.findMany.mockResolvedValue([{ id: "f1", companyId: "c1", personId: "p1", inicioGozo: inicio, diasGozo: 30, person: { name: "Ana Souza", currentCompany: null } }]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(1);
    expect(criadas).toEqual([expect.objectContaining({ title: "Férias — Ana Souza", origemTipo: "Dp2Ferias", dueDate: inicio })]);
    expect(criadas[0].description).toContain("de 05/01/2027 a 03/02/2027");
  });

  it("afastamento lançado: o S-2230 do eSocial, sem o motivo; o recusado e o excluído ficam de fora", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("dp.afastamento", "dp")]);
    prisma.dp2EventoEsocial.findMany.mockResolvedValue([
      { id: "a1", companyId: "c1", xml: "<evtAfastTemp><dtIniAfast>2026-12-02</dtIniAfast><codMotAfast>03</codMotAfast></evtAfastTemp>", person: pessoa },
    ]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(1);
    const consulta = prisma.dp2EventoEsocial.findMany.mock.calls[0][0];
    expect(consulta.where).toMatchObject({ tipo: "S-2230", situacao: { notIn: ["REJEITADO", "EXCLUIDO", "TESTE"] } });
    expect(criadas[0].title).toBe("Afastamento — Ana Souza · Padaria Exemplo");
    expect(criadas[0].description).toContain("02/12/2026");
    expect(criadas[0].description).not.toContain("doença");
    expect(criadas[0].origemTipo).toBe("Dp2EventoEsocial");
  });

  it("sem o módulo do DP, não lê", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("dp.rescisao", "dp"), gatilho("dp.afastamento", "dp")]);
    modulos.isModuleEnabled.mockResolvedValue(false);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(0);
    expect(prisma.dp2Rescisao.findMany).not.toHaveBeenCalled();
    expect(prisma.dp2EventoEsocial.findMany).not.toHaveBeenCalled();
  });
});

// O 5º grupo (02/12/2026): o Recrutamento.
describe("gatilhos do Recrutamento", () => {
  it("vaga aberta: só aberta ou em andamento, com a empresa no nome e o link da vaga", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("recrutamento.vaga", "recrutamento")]);
    prisma.vaga.findMany.mockResolvedValue([{ id: "v1", title: "Auxiliar administrativo", company: { name: "PADARIA EXEMPLO LTDA", displayName: "Padaria Exemplo" } }]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(1);
    expect(prisma.vaga.findMany.mock.calls[0][0].where).toMatchObject({ status: { in: ["ABERTA", "EM_ANDAMENTO"] } });
    expect(criadas).toEqual([expect.objectContaining({ title: "Vaga — Auxiliar administrativo · Padaria Exemplo", origemTipo: "Vaga" })]);
    expect(criadas[0].description).toContain('href="/vagas/v1"');
  });

  it("candidatura nova: a pessoa, a vaga e a origem do portal", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("recrutamento.candidatura", "recrutamento")]);
    prisma.candidatura.findMany.mockResolvedValue([{ id: "c1", origin: "PORTAL", person: { name: "Bruno Lima" }, vaga: { id: "v1", title: "Auxiliar administrativo" } }]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(1);
    expect(criadas).toEqual([expect.objectContaining({ title: "Candidatura — Bruno Lima · Auxiliar administrativo", origemTipo: "Candidatura" })]);
    expect(criadas[0].description).toContain("(Portal de vagas)");
  });
});

// O 6º grupo (02/12/2026): o Fiscal.
describe("gatilho do SPED parado", () => {
  it("a geração que pede alguém vira tarefa com a obrigação, a competência e o aviso do agente", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("fiscal.sped_precisa_de_gente", "fiscal")]);
    prisma.robotTask.findMany.mockResolvedValue([{ id: "rt1", companyId: "c1", reason: "O Domínio pediu a senha da base" }]);
    prisma.spedFiscalGeneration.findMany.mockResolvedValue([{ robotTaskId: "rt1", competence: "2026-11", obligation: "icms_ipi" }]);
    prisma.company.findMany.mockResolvedValue([{ id: "c1", name: "PADARIA EXEMPLO LTDA", displayName: "Padaria Exemplo" }]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(1);
    expect(prisma.robotTask.findMany.mock.calls[0][0].where).toMatchObject({ kind: "gerar_sped", status: "PRECISA_DE_GENTE" });
    expect(criadas).toEqual([expect.objectContaining({ title: "EFD ICMS/IPI 11/2026 parou — Padaria Exemplo", origemTipo: "RobotTask", origemId: "rt1" })]);
    expect(criadas[0].description).toContain("O Domínio pediu a senha da base");
  });

  it("sem tarefa parada, não busca as gerações", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("fiscal.sped_precisa_de_gente", "fiscal")]);
    prisma.robotTask.findMany.mockResolvedValue([]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(0);
    expect(prisma.spedFiscalGeneration.findMany).not.toHaveBeenCalled();
  });
});

// O 7º grupo (02/12/2026): a pendência respondida pelo cliente.
describe("gatilho da pendência respondida", () => {
  it("busca a pendência do setor com resposta do portal depois de ligado; o prazo é o da pendência", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("pendencia.respondida", "contabil")]);
    const prazo = new Date("2026-12-10T12:00:00Z");
    prisma.clientRequest.findMany.mockResolvedValue([{ id: "p1", number: 8, title: "Extrato de novembro", dueDate: prazo, company: { name: "PADARIA EXEMPLO LTDA", displayName: "Padaria Exemplo" } }]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(1);
    const where = prisma.clientRequest.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ tenantId: "t1", sectorCode: "contabil" });
    expect(where.messages.some.authorPortalUserId).toEqual({ not: null });
    expect(where.messages.some.createdAt.gte.getTime()).toBeGreaterThanOrEqual(ligadoEm.getTime());
    expect(criadas).toEqual([expect.objectContaining({ title: "Pendência nº 8 respondida — Extrato de novembro · Padaria Exemplo", origemTipo: "ClientRequest", dueDate: prazo })]);
    expect(criadas[0].description).toContain('href="/pendencias/');
  });

  it("no BPO, a pendência sem setor também conta", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("pendencia.respondida", "bpo")]);
    prisma.clientRequest.findMany.mockResolvedValue([]);
    await rodarGatilhosDosQuadros();
    expect(prisma.clientRequest.findMany.mock.calls[0][0].where.OR).toEqual([{ sectorCode: "bpo" }, { sectorCode: null }]);
  });
});

// O 8º grupo (02/12/2026): a aprovação de pagamento pedida.
describe("gatilho da aprovação pedida", () => {
  it("cada envio para aprovação vira tarefa com o valor, o fornecedor e a empresa", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("bpo.aprovacao_pedida", "bpo")]);
    const vence = new Date("2026-12-08T00:00:00Z");
    prisma.financeApprovalEvent.findMany.mockResolvedValue([{ id: "e1", entry: { amount: 1234.5, dueDate: vence, description: "Aluguel", counterparty: { name: "Imobiliária" }, company: { name: "PADARIA EXEMPLO LTDA", displayName: "Padaria Exemplo" } } }]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(1);
    expect(prisma.financeApprovalEvent.findMany.mock.calls[0][0].where).toMatchObject({ decision: "ENVIADO", entry: { tenantId: "t1" } });
    expect(criadas[0].title).toMatch(/^Aprovação de R\$\s?1\.234,50 — Imobiliária · Padaria Exemplo$/);
    expect(criadas[0]).toMatchObject({ origemTipo: "FinanceApprovalEvent", dueDate: vence });
  });
});

// O 9º grupo (02/12/2026): o Comercial.
describe("gatilho do lead novo", () => {
  it("o lead novo vira tarefa com o nome, a empresa e a origem", async () => {
    prisma.gatilhoDoQuadro.findMany.mockResolvedValue([gatilho("comercial.lead", "comercial")]);
    prisma.lead.findMany.mockResolvedValue([{ id: "l1", name: "Maria", companyName: "Padaria Exemplo", source: "PORTAL_FICHA" }]);
    expect((await rodarGatilhosDosQuadros()).abertas).toBe(1);
    expect(prisma.lead.findMany.mock.calls[0][0].where).toMatchObject({ status: "NOVO" });
    expect(criadas).toEqual([expect.objectContaining({ title: "Lead — Maria · Padaria Exemplo", origemTipo: "Lead" })]);
    expect(criadas[0].description).toContain("Ficha do portal");
    expect(criadas[0].description).toContain('href="/leads/l1"');
  });
});
