import { beforeEach, describe, expect, it, vi } from "vitest";

// O lançamento de atestados e faltas em DP › Colaboradores (08/12/2026,
// decisão do Kauan no DP único): quem pode, de qual empresa, o mesmo dia duas
// vezes, a falta injustificada indo para a folha e a auditoria sem o CID.

const m = vi.hoisted(() => ({
  acesso: vi.fn(),
  semAcesso: vi.fn(),
  empresaDoEscritorio: vi.fn(),
  lancarFaltaNaFolha: vi.fn(),
  tirarFaltaDaFolha: vi.fn(),
  guardarAnexoDoAtestado: vi.fn(),
  logAudit: vi.fn(),
  db: {
    person: { findFirst: vi.fn() },
    dp2Ausencia: { findFirst: vi.fn(), create: vi.fn(), delete: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({ getPrisma: () => m.db }));
vi.mock("@/lib/audit", () => ({ logAudit: m.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/dp2/acoesComuns", async () => ({
  ...(await vi.importActual<typeof import("@/lib/dp2/acoesComuns")>("@/lib/dp2/acoesComuns")),
  acesso: m.acesso,
  semAcesso: m.semAcesso,
  empresaDoEscritorio: m.empresaDoEscritorio,
}));
vi.mock("@/lib/dp2/ausenciasServidor", async () => ({
  ...(await vi.importActual<typeof import("@/lib/dp2/ausenciasServidor")>("@/lib/dp2/ausenciasServidor")),
  lancarFaltaNaFolha: m.lancarFaltaNaFolha,
  tirarFaltaDaFolha: m.tirarFaltaDaFolha,
  guardarAnexoDoAtestado: m.guardarAnexoDoAtestado,
}));

const { registrarAusenciaAction, excluirAusenciaAction } = await import("./ausencias");

const ACESSO = { ctx: {}, tenantId: "t1", userId: "u1" };

function form(campos: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ companyId: "e1", personId: "p1", ...campos })) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  m.acesso.mockResolvedValue(ACESSO);
  m.semAcesso.mockResolvedValue({ ok: false, texto: "Sem permissão para isto no DP." });
  m.empresaDoEscritorio.mockResolvedValue(null);
  m.db.person.findFirst.mockResolvedValue({ id: "p1", name: "Ana" });
  m.db.dp2Ausencia.findFirst.mockResolvedValue(null);
  m.db.dp2Ausencia.create.mockResolvedValue({ id: "a1" });
  m.lancarFaltaNaFolha.mockResolvedValue({ lancada: true, competenciaId: "c-dez" });
  m.tirarFaltaDaFolha.mockResolvedValue({ ficouNaFechada: false });
});

describe("registrarAusenciaAction", () => {
  it("sem o módulo para agir: recusa sem gravar", async () => {
    m.acesso.mockResolvedValue(null);
    const r = await registrarAusenciaAction(null, form({ tipo: "ATESTADO", inicio: "2026-12-07" }));
    expect(r?.ok).toBe(false);
    expect(m.db.dp2Ausencia.create).not.toHaveBeenCalled();
  });

  it("só pelo \"Também em…\" (o Recrutamento): recusa com o texto da folha, sem gravar (BUG-1273)", async () => {
    const { TEXTO_DA_FOLHA_SO_DO_DONO } = await import("@/lib/dp2/folhaPeloTambemEm");
    m.acesso.mockResolvedValue(null);
    m.semAcesso.mockResolvedValue({ ok: false, texto: TEXTO_DA_FOLHA_SO_DO_DONO });
    expect(await registrarAusenciaAction(null, form({ tipo: "FALTA", inicio: "2026-12-07" }))).toEqual({ ok: false, texto: TEXTO_DA_FOLHA_SO_DO_DONO });
    expect(m.semAcesso).toHaveBeenCalledWith("dp2_colaboradores", "agir");
    expect(m.db.dp2Ausencia.create).not.toHaveBeenCalled();
  });

  it("empresa fora do escritório (ou do foco): recusa sem gravar", async () => {
    m.empresaDoEscritorio.mockResolvedValue("Empresa fora do escritório.");
    expect(await registrarAusenciaAction(null, form({ tipo: "ATESTADO", inicio: "2026-12-07" }))).toEqual({ ok: false, texto: "Empresa fora do escritório." });
    expect(m.db.person.findFirst).not.toHaveBeenCalled();
  });

  it("colaborador de outra empresa ou de outro escritório não é achado", async () => {
    m.db.person.findFirst.mockResolvedValue(null);
    expect((await registrarAusenciaAction(null, form({ tipo: "ATESTADO", inicio: "2026-12-07" })))?.ok).toBe(false);
    expect(m.db.person.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: "t1", currentCompanyId: "e1" }) }));
  });

  it("atestado: grava, e a auditoria não leva o CID", async () => {
    const r = await registrarAusenciaAction(null, form({ tipo: "ATESTADO", inicio: "2026-12-07", fim: "2026-12-09", cid: "J11" }));
    expect(r).toMatchObject({ ok: true });
    expect(m.db.dp2Ausencia.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tenantId: "t1", companyId: "e1", personId: "p1", tipo: "ATESTADO", abonada: true, cid: "J11" }) }));
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "folha.ausencia_registrada" }));
    expect(JSON.stringify(m.logAudit.mock.calls[0][0])).not.toContain("J11");
    expect(m.lancarFaltaNaFolha).not.toHaveBeenCalled();
  });

  it("falta injustificada: grava e vai para a folha; abonada, não", async () => {
    expect(await registrarAusenciaAction(null, form({ tipo: "FALTA", inicio: "2026-12-07", motivo: "Não avisou" }))).toMatchObject({ ok: true, texto: expect.stringContaining("rubrica de faltas") });
    expect(m.lancarFaltaNaFolha).toHaveBeenCalledWith("t1", "a1", "u1");
    m.lancarFaltaNaFolha.mockClear();
    await registrarAusenciaAction(null, form({ tipo: "FALTA", inicio: "2026-12-08", motivo: "Consulta", abonada: "on" }));
    expect(m.lancarFaltaNaFolha).not.toHaveBeenCalled();
  });

  it("o mesmo dia lançado duas vezes: recusa", async () => {
    m.db.dp2Ausencia.findFirst.mockResolvedValue({ tipo: "FALTA", inicio: new Date("2026-12-07T00:00:00Z"), fim: new Date("2026-12-07T00:00:00Z") });
    const r = await registrarAusenciaAction(null, form({ tipo: "ATESTADO", inicio: "2026-12-06", fim: "2026-12-08" }));
    expect(r).toMatchObject({ ok: false, texto: expect.stringContaining("já tem falta") });
    expect(m.db.dp2Ausencia.create).not.toHaveBeenCalled();
  });
});

describe("excluirAusenciaAction", () => {
  it("lançamento de outro escritório não é achado", async () => {
    m.db.dp2Ausencia.findFirst.mockResolvedValue(null);
    expect((await excluirAusenciaAction(null, form({ ausenciaId: "x" })))?.ok).toBe(false);
    expect(m.db.dp2Ausencia.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "x", tenantId: "t1" } }));
    expect(m.db.dp2Ausencia.delete).not.toHaveBeenCalled();
  });

  it("tira da folha, apaga e registra na auditoria", async () => {
    m.db.dp2Ausencia.findFirst.mockResolvedValue({ id: "a1", companyId: "e1", personId: "p1", tipo: "FALTA", abonada: false, inicio: new Date("2026-12-07T00:00:00Z"), fim: new Date("2026-12-07T00:00:00Z") });
    expect(await excluirAusenciaAction(null, form({ ausenciaId: "a1" }))).toEqual({ ok: true, texto: "Lançamento excluído." });
    expect(m.tirarFaltaDaFolha).toHaveBeenCalledWith("t1", "a1");
    expect(m.db.dp2Ausencia.delete).toHaveBeenCalledWith({ where: { id: "a1" } });
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "folha.ausencia_excluida", entityId: "p1" }));
  });
});
