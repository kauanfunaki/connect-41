import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";

// As gravações das Questões fiscais e da procedência das regras com o gate de
// verdade (`podeNoModulo`), para um usuário só do Fiscal: só os setores dos
// módulos e o banco são simulados.

vi.mock("server-only", () => ({}));
const so = (setores: string[], role: AuthContext["role"] = "SECTOR_USER"): AuthContext => ({
  userId: "u1", tenantId: "t1", homeTenantId: "t1", role, sectors: setores,
  subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: null,
});
const m = vi.hoisted(() => ({
  ctx: null as unknown as AuthContext,
  audit: vi.fn(),
  db: {
    company: { findFirst: vi.fn() },
    spedFiscalQuestion: { create: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn() },
    spedFiscalRuleSource: { upsert: vi.fn(), deleteMany: vi.fn() },
  },
}));
vi.mock("@/lib/auth/context", async (original) => ({ ...(await original<typeof import("@/lib/auth/context")>()), getAuthContext: async () => m.ctx }));
// O Fiscal opera os módulos do SPED neste escritório.
vi.mock("@/lib/modules", () => ({
  setoresDoModulo: async (_t: string, codigo: string) => (codigo.startsWith("fiscal_") ? ["fiscal"] : ["bpo"]),
  isModuleEnabled: async () => true,
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => m.db }));
vi.mock("@/lib/audit", () => ({ logAudit: m.audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/fiscal/motor/servidor", () => ({ abrirMotor: async () => ({ raizes: ["12345678"], escrita: false, cliente: {} }) }));

const { anotarProcedenciaDaRegra, criarQuestaoFiscal, reabrirQuestaoFiscal, responderQuestaoFiscal } = await import("./questoes-actions");
const { regrasFiscais } = await import("@/lib/fiscal/sped/regras");

const nova = { raiz: "12345678", companyId: "c1", competencia: "2026-11", pergunta: "O crédito do item entra?", contexto: "Nota de exemplo", valor: "1.234,56", bloqueia: true };

beforeEach(() => {
  vi.clearAllMocks();
  m.ctx = so(["fiscal"]);
  m.db.company.findFirst.mockResolvedValue({ cnpj: "12.345.678/0001-90" });
  m.db.spedFiscalQuestion.create.mockResolvedValue({ id: "q1" });
  m.db.spedFiscalQuestion.findFirst.mockResolvedValue({ id: "q1", raiz: "12345678", status: "aberta", question: "O crédito do item entra?" });
  m.db.spedFiscalQuestion.updateMany.mockResolvedValue({ count: 1 });
  m.db.spedFiscalRuleSource.deleteMany.mockResolvedValue({ count: 1 });
});

describe("Questões fiscais pelo Connect", () => {
  it("quem é só do Fiscal registra; quem pergunta é o usuário da sessão, nunca o que veio no pedido", async () => {
    const r = await criarQuestaoFiscal({ ...nova, askedById: "outra-pessoa" });
    expect(r).toEqual({ ok: true, mensagem: "Questão registrada." });
    expect(m.db.company.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "c1", tenantId: "t1" } }));
    expect(m.db.spedFiscalQuestion.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      tenantId: "t1", raiz: "12345678", companyId: "c1", competence: "2026-11", amount: 1234.56, blocksDelivery: true, askedById: "u1",
    }) }));
    expect(m.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "fiscal.sped.questao.criada", entityType: "SpedFiscalQuestion", entityId: "q1" }));
  });
  it("quem não é do Fiscal não grava, nem com perfil que só lê", async () => {
    m.ctx = so(["bpo"]);
    expect((await criarQuestaoFiscal(nova)).ok).toBe(false);
    m.ctx = so([], "READONLY");
    expect((await criarQuestaoFiscal(nova)).ok).toBe(false);
    expect((await responderQuestaoFiscal({ id: "q1", resposta: "Entra, sim." })).ok).toBe(false);
    expect(m.db.spedFiscalQuestion.create).not.toHaveBeenCalled();
    expect(m.db.spedFiscalQuestion.updateMany).not.toHaveBeenCalled();
  });
  it("recusa raiz fora do alcance e estabelecimento de outra raiz ou de outro escritório", async () => {
    expect(await criarQuestaoFiscal({ ...nova, raiz: "87654321" })).toMatchObject({ ok: false, mensagem: "Empresa não encontrada." });
    m.db.company.findFirst.mockResolvedValueOnce({ cnpj: "98765432000110" });
    expect((await criarQuestaoFiscal(nova)).ok).toBe(false);
    m.db.company.findFirst.mockResolvedValueOnce(null);
    expect((await criarQuestaoFiscal(nova)).ok).toBe(false);
    expect(m.db.spedFiscalQuestion.create).not.toHaveBeenCalled();
  });
  it("sem estabelecimento e sem competência a questão vale para a raiz toda, em qualquer mês; valor em branco é nulo", async () => {
    await criarQuestaoFiscal({ ...nova, companyId: null, competencia: null, valor: "" });
    expect(m.db.company.findFirst).not.toHaveBeenCalled();
    expect(m.db.spedFiscalQuestion.create.mock.calls[0][0].data).toMatchObject({ companyId: null, competence: null, amount: null });
  });
  it("aponta o campo errado", async () => {
    expect(await criarQuestaoFiscal({ ...nova, pergunta: "x" })).toMatchObject({ ok: false, campos: { pergunta: expect.any(String) } });
    expect(await criarQuestaoFiscal({ ...nova, valor: "abc" })).toMatchObject({ ok: false, campos: { valor: expect.any(String) } });
  });
  it("responde só a questão do escritório, com o usuário da sessão", async () => {
    expect(await responderQuestaoFiscal({ id: "q1", resposta: "Entra, sim." })).toMatchObject({ ok: true });
    expect(m.db.spedFiscalQuestion.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "q1", tenantId: "t1" } }));
    expect(m.db.spedFiscalQuestion.updateMany).toHaveBeenCalledWith({ where: { id: "q1", tenantId: "t1" }, data: expect.objectContaining({ status: "respondida", answer: "Entra, sim.", answeredById: "u1" }) });
    m.db.spedFiscalQuestion.findFirst.mockResolvedValueOnce(null);
    expect(await responderQuestaoFiscal({ id: "q-de-outro", resposta: "Entra, sim." })).toMatchObject({ ok: false, mensagem: "Questão não encontrada." });
  });
  it("reabre só a respondida, e guarda a resposta", async () => {
    expect((await reabrirQuestaoFiscal({ id: "q1" })).ok).toBe(false);
    m.db.spedFiscalQuestion.findFirst.mockResolvedValueOnce({ id: "q1", raiz: "12345678", status: "respondida", question: "x" });
    expect((await reabrirQuestaoFiscal({ id: "q1" })).ok).toBe(true);
    expect(m.db.spedFiscalQuestion.updateMany).toHaveBeenCalledWith({ where: { id: "q1", tenantId: "t1" }, data: { status: "aberta" } });
    expect(m.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "fiscal.sped.questao.reaberta" }));
  });
  it("sem a tabela, a mensagem diz que falta a migration", async () => {
    m.db.spedFiscalQuestion.create.mockRejectedValueOnce(Object.assign(new Error("tabela"), { code: "P2021" }));
    expect(await criarQuestaoFiscal(nova)).toMatchObject({ ok: false, mensagem: expect.stringMatching(/migration/) });
  });
});

describe("procedência das regras", () => {
  const chave = regrasFiscais()[0].id;
  it("anota pela chave da regra, no escritório, com o usuário da sessão", async () => {
    expect(await anotarProcedenciaDaRegra({ chave, fonte: "Parecer de exemplo, 01/12/2026", observacao: "" })).toMatchObject({ ok: true });
    expect(m.db.spedFiscalRuleSource.upsert).toHaveBeenCalledWith({
      where: { tenantId_ruleKey: { tenantId: "t1", ruleKey: chave } },
      create: { tenantId: "t1", ruleKey: chave, source: "Parecer de exemplo, 01/12/2026", note: null, updatedById: "u1" },
      update: { source: "Parecer de exemplo, 01/12/2026", note: null, updatedById: "u1" },
    });
    expect(m.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "fiscal.sped.procedencia.anotada", entityId: chave }));
  });
  it("em branco tira a anotação", async () => {
    expect(await anotarProcedenciaDaRegra({ chave, fonte: "  " })).toMatchObject({ ok: true });
    expect(m.db.spedFiscalRuleSource.deleteMany).toHaveBeenCalledWith({ where: { tenantId: "t1", ruleKey: chave } });
    expect(m.db.spedFiscalRuleSource.upsert).not.toHaveBeenCalled();
  });
  it("não grava chave inventada nem para quem não é do Fiscal", async () => {
    expect(await anotarProcedenciaDaRegra({ chave: "cfop:0000", fonte: "x" })).toMatchObject({ ok: false, mensagem: "Regra não encontrada." });
    m.ctx = so(["bpo"]);
    expect((await anotarProcedenciaDaRegra({ chave, fonte: "x" })).ok).toBe(false);
    expect(m.db.spedFiscalRuleSource.upsert).not.toHaveBeenCalled();
  });
});
