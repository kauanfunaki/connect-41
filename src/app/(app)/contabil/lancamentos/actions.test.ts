import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const EMPRESA = "00000000-0000-4000-8000-000000000001";
const MATRIZ = "00000000-0000-4000-8000-000000000009";
const C1 = "00000000-0000-4000-8000-0000000000c1";
const C2 = "00000000-0000-4000-8000-0000000000c2";
const m = vi.hoisted(() => ({
  pode: vi.fn(), empresa: vi.fn(), audit: vi.fn(),
  contas: { findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn() },
  lote: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  partida: { createMany: vi.fn(), deleteMany: vi.fn(), groupBy: vi.fn() },
  fechados: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), delete: vi.fn() },
  role: "ADMIN",
}));
vi.mock("@/lib/auth/context", () => ({ getAuthContext: async () => ({ tenantId: "t1", userId: "u1", role: m.role, sectors: ["contabil"] }) }));
vi.mock("@/lib/auth/modulo", () => ({ podeNoModulo: m.pode }));
vi.mock("@/lib/audit", () => ({ logAudit: m.audit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/contabil/servidor", () => ({ empresaContabilVisivel: m.empresa }));
vi.mock("@/lib/prisma", () => {
  const banco = () => ({ contabilPlanoConta: m.contas, contabilLote: m.lote, contabilPartida: m.partida, contabilPeriodoFechado: m.fechados });
  return { getPrisma: () => ({ ...banco(), $transaction: async (fn: (tx: unknown) => unknown) => fn(banco()) }) };
});
const a = await import("./actions");

const conta = (id: string) => ({ id, classificacao: `1.1.1.01.000${id.slice(-1)}`, descricao: "Conta", analitica: true, ativa: true, situacaoDesde: null, reduzido: id.slice(-1) });
const partida = (contaId: string, natureza: "D" | "C", centavos: number) => ({ contaId, natureza, centavos, historico: "Histórico de teste" });

beforeEach(() => {
  vi.clearAllMocks();
  m.pode.mockResolvedValue(true);
  m.empresa.mockResolvedValue({ id: EMPRESA, baseId: MATRIZ, cnpj: "" });
  m.contas.findMany.mockResolvedValue([conta(C1), conta(C2)]);
  m.lote.findFirst.mockResolvedValue({ numero: 7 });
  m.role = "ADMIN";
  m.fechados.findMany.mockResolvedValue([]);
  m.lote.create.mockImplementation(async ({ data }) => ({ id: "00000000-0000-4000-8000-00000000000a", numero: data.numero }));
});

describe("salvarLote", () => {
  it("lança com o número seguinte, as contas do plano da matriz e o lote na empresa", async () => {
    const r = await a.salvarLote({ empresa: EMPRESA, data: "2026-12-10", partidas: [partida(C1, "D", 1500), partida(C2, "C", 1500)] });
    expect(r).toMatchObject({ ok: true, mensagem: "Lote 8 lançado." });
    expect(m.contas.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: "t1", companyId: MATRIZ }) }));
    expect(m.lote.create).toHaveBeenCalledWith({ data: expect.objectContaining({ tenantId: "t1", companyId: EMPRESA, numero: 8 }) });
    expect(m.partida.createMany.mock.calls[0][0].data.map((p: { valor: string; natureza: string }) => [p.natureza, p.valor])).toEqual([["D", "15.00"], ["C", "15.00"]]);
  });

  it("recusa débito diferente do crédito sem gravar", async () => {
    const r = await a.salvarLote({ empresa: EMPRESA, data: "2026-12-10", partidas: [partida(C1, "D", 1500), partida(C2, "C", 1000)] });
    expect(r.ok).toBe(false);
    expect(m.lote.create).not.toHaveBeenCalled();
  });

  it("recusa conta de fora do plano da empresa", async () => {
    m.contas.findMany.mockResolvedValue([conta(C1)]);
    const r = await a.salvarLote({ empresa: EMPRESA, data: "2026-12-10", partidas: [partida(C1, "D", 100), partida(C2, "C", 100)] });
    expect(r).toMatchObject({ ok: false, erro: expect.stringContaining("escolha a conta") });
  });

  it("empresa de outro escritório e perfil sem permissão não gravam", async () => {
    m.empresa.mockResolvedValue(null);
    expect(await a.salvarLote({ empresa: EMPRESA, data: "2026-12-10", partidas: [partida(C1, "D", 1), partida(C2, "C", 1)] })).toEqual({ ok: false, erro: "Empresa não encontrada." });
    m.pode.mockResolvedValue(false);
    expect(await a.salvarLote({ empresa: EMPRESA, data: "2026-12-10", partidas: [partida(C1, "D", 1), partida(C2, "C", 1)] })).toEqual({ ok: false, erro: "Seu perfil não permite esta ação." });
    expect(m.lote.create).not.toHaveBeenCalled();
  });

  it("editar lote de outra empresa não acha o lote", async () => {
    m.lote.findFirst.mockResolvedValue(null);
    const r = await a.salvarLote({ empresa: EMPRESA, id: "00000000-0000-4000-8000-00000000000b", data: "2026-12-10", partidas: [partida(C1, "D", 1), partida(C2, "C", 1)] });
    expect(r).toEqual({ ok: false, erro: "Lote não encontrado." });
    expect(m.lote.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: "t1", companyId: EMPRESA }) }));
  });
});

describe("encerramento", () => {
  it("lote com data em mês fechado é recusado, e editar lote de mês fechado também", async () => {
    m.fechados.findMany.mockResolvedValue([{ competencia: "2026-12" }]);
    const r = await a.salvarLote({ empresa: EMPRESA, data: "2026-12-10", partidas: [partida(C1, "D", 1), partida(C2, "C", 1)] });
    expect(r).toMatchObject({ ok: false, erro: expect.stringContaining("12/2026 está fechado") });
    m.fechados.findMany.mockResolvedValue([{ competencia: "2026-11" }]);
    m.lote.findFirst.mockResolvedValue({ id: "00000000-0000-4000-8000-00000000000b", numero: 3, data: new Date("2026-11-30T00:00:00Z"), origem: "manual" });
    const editar = await a.salvarLote({ empresa: EMPRESA, id: "00000000-0000-4000-8000-00000000000b", data: "2026-12-10", partidas: [partida(C1, "D", 1), partida(C2, "C", 1)] });
    expect(editar).toMatchObject({ ok: false, erro: expect.stringContaining("11/2026") });
    expect(m.lote.create).not.toHaveBeenCalled();
  });

  it("reabrir só para quem gere o Contábil, com motivo", async () => {
    m.role = "COLLABORATOR";
    expect(await a.reabrirMes({ empresa: EMPRESA, competencia: "2026-11", motivo: "Ajuste do auditor" })).toMatchObject({ ok: false, erro: expect.stringContaining("Só quem gere") });
    m.role = "ADMIN";
    m.fechados.findFirst.mockResolvedValue({ id: "f1", competencia: "2026-11" });
    expect(await a.reabrirMes({ empresa: EMPRESA, competencia: "2026-11", motivo: "Ajuste do auditor" })).toMatchObject({ ok: true });
    expect(m.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "contabil.razao.mes.reaberto", metadata: expect.objectContaining({ motivo: "Ajuste do auditor" }) }));
  });

  it("zeramento grava lote de origem zeramento, equilibrado, com a apuração", async () => {
    m.contas.findFirst.mockResolvedValue({ id: C2, classificacao: "2.4.01", descricao: "Apuração", analitica: true, ativa: true });
    m.partida.groupBy.mockResolvedValue([{ contaId: C1, natureza: "C", _sum: { valor: "100.00" } }]);
    m.contas.findMany.mockResolvedValue([{ id: C1, classificacao: "3.1.01", descricao: "Receita", analitica: true }]);
    const r = await a.gravarZeramento({ empresa: EMPRESA, data: "2026-12-31", apuracaoId: C2 });
    expect(r).toMatchObject({ ok: true, mensagem: "Zeramento lançado no lote 8." });
    expect(m.lote.create).toHaveBeenCalledWith({ data: expect.objectContaining({ origem: "zeramento" }) });
    expect(m.partida.createMany.mock.calls[0][0].data.map((p: { contaId: string; natureza: string; valor: string }) => [p.contaId, p.natureza, p.valor])).toEqual([[C1, "D", "100.00"], [C2, "C", "100.00"]]);
  });
});
