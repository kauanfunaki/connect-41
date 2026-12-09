import { beforeEach, describe, expect, it, vi } from "vitest";

// A falta injustificada na folha (08/12/2026, decisão do Kauan no DP único):
// 1 dia na rubrica de faltas da competência mensal do mês, com o id da falta
// em `origemId`, sem lançar duas vezes; a abonada e o atestado não descontam;
// a competência fechada fica como está; excluir tira o lançamento.

const m = vi.hoisted(() => {
  const db = {
    dp2Ausencia: { findFirst: vi.fn(), findMany: vi.fn() },
    dp2Competencia: { findFirst: vi.fn(), update: vi.fn((x: unknown) => ({ update: x })) },
    dp2Evento: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn((x: unknown) => ({ create: x })), delete: vi.fn((x: unknown) => ({ delete: x })) },
    dp2Rubrica: { findFirst: vi.fn() },
    $transaction: vi.fn(async (ops: unknown[]) => ops),
  };
  return { db };
});

vi.mock("@/lib/prisma", () => ({ getPrisma: () => m.db }));
vi.mock("@/lib/dp2/servidor", () => ({ garantirRubricas: vi.fn(async () => {}) }));
vi.mock("@/lib/documents", () => ({ PASTA_DOS_DOCUMENTOS: "/tmp/nao-usado" }));

const { lancarFaltaNaFolha, lancarFaltasDaCompetencia, tirarFaltaDaFolha, ausenciasDoDpDasPessoas, ausenciasDoDpNaJanela, recusaDoAnexo } = await import("./ausenciasServidor");
const { diasAusentesNaJanela } = await import("@/lib/dp/ciclo");

describe("o absenteísmo conta os atestados e as faltas (BUG-1273)", () => {
  it("lê atestado e falta, abonada ou não, que tocam a janela, das empresas do recorte", async () => {
    m.db.dp2Ausencia.findMany.mockResolvedValue([
      { personId: "p1", inicio: dia("2026-11-20"), fim: dia("2026-11-22") },
      { personId: "p2", inicio: dia("2026-12-01"), fim: dia("2026-12-01") },
    ]);
    expect(await ausenciasDoDpNaJanela("t1", { de: "2026-11-08", ate: "2026-12-08" }, ["e1"])).toEqual([
      { personId: "p1", inicio: "2026-11-20", fim: "2026-11-22" },
      { personId: "p2", inicio: "2026-12-01", fim: "2026-12-01" },
    ]);
    const where = m.db.dp2Ausencia.findMany.mock.calls.at(-1)![0].where;
    expect(where).toEqual({ tenantId: "t1", companyId: { in: ["e1"] }, inicio: { lte: dia("2026-12-08") }, fim: { gte: dia("2026-11-08") } });
    expect(where).not.toHaveProperty("tipo");
    expect(where).not.toHaveProperty("abonada");
  });

  it("os dias na janela somam as pessoas, sem contar duas vezes o mesmo dia da mesma pessoa", () => {
    const periodos = [
      // Atestado de 20 dias e o S-2230 a partir do 16º: os dias em comum contam uma vez.
      { personId: "p1", inicio: "2026-11-01", fim: "2026-11-20" },
      { personId: "p1", inicio: "2026-11-16", fim: null },
      // Falta de um dia.
      { personId: "p2", inicio: "2026-12-01", fim: "2026-12-01" },
      // Fora da janela.
      { personId: "p3", inicio: "2026-10-01", fim: "2026-10-05" },
    ];
    // p1: 09/11 a 08/12 = 30 dias; p2: 1 dia.
    expect(diasAusentesNaJanela(periodos, "2026-11-09", "2026-12-08")).toBe(31);
    expect(diasAusentesNaJanela([], "2026-11-09", "2026-12-08")).toBe(0);
  });
});

const dia = (s: string) => new Date(`${s}T00:00:00Z`);
const falta = (abonada = false, tipo = "FALTA") => ({ id: "f1", tipo, abonada, inicio: dia("2026-12-07"), companyId: "e1", personId: "p1", person: { dp2Vinculo: { id: "v1" } } });

beforeEach(() => {
  vi.clearAllMocks();
  m.db.dp2Ausencia.findFirst.mockResolvedValue(falta());
  m.db.dp2Competencia.findFirst.mockResolvedValue({ id: "c-dez", situacao: "ABERTA" });
  m.db.dp2Evento.findFirst.mockResolvedValue(null);
  m.db.dp2Rubrica.findFirst.mockResolvedValue({ id: "r-faltas" });
});

describe("lancarFaltaNaFolha", () => {
  it("falta injustificada: 1 dia na rubrica de faltas da competência de dezembro", async () => {
    expect(await lancarFaltaNaFolha("t1", "f1", "u1")).toEqual({ lancada: true, competenciaId: "c-dez" });
    expect(m.db.dp2Competencia.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "t1", companyId: "e1", ano: 2026, mes: 12, tipo: "MENSAL" } }));
    expect(m.db.dp2Rubrica.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "t1", papel: "FALTA", ativa: true } }));
    expect(m.db.dp2Evento.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ competenciaId: "c-dez", personId: "p1", rubricaId: "r-faltas", quantidade: 1, origem: "AUSENCIA", origemId: "f1" }),
    });
    expect(m.db.dp2Competencia.update).not.toHaveBeenCalled();
  });

  it("a competência calculada volta a aberta", async () => {
    m.db.dp2Competencia.findFirst.mockResolvedValue({ id: "c-dez", situacao: "CALCULADA" });
    await lancarFaltaNaFolha("t1", "f1", "u1");
    expect(m.db.dp2Competencia.update).toHaveBeenCalledWith({ where: { id: "c-dez" }, data: { situacao: "ABERTA" } });
  });

  it("falta abonada e atestado não descontam", async () => {
    m.db.dp2Ausencia.findFirst.mockResolvedValue(falta(true));
    expect(await lancarFaltaNaFolha("t1", "f1", "u1")).toEqual({ lancada: false, motivo: "NAO_DESCONTA" });
    m.db.dp2Ausencia.findFirst.mockResolvedValue(falta(true, "ATESTADO"));
    expect(await lancarFaltaNaFolha("t1", "f1", "u1")).toEqual({ lancada: false, motivo: "NAO_DESCONTA" });
    expect(m.db.dp2Evento.create).not.toHaveBeenCalled();
  });

  it("sem competência, fechada ou já lançada: não lança", async () => {
    m.db.dp2Competencia.findFirst.mockResolvedValueOnce(null);
    expect(await lancarFaltaNaFolha("t1", "f1", "u1")).toEqual({ lancada: false, motivo: "SEM_COMPETENCIA" });
    m.db.dp2Competencia.findFirst.mockResolvedValueOnce({ id: "c-dez", situacao: "FECHADA" });
    expect(await lancarFaltaNaFolha("t1", "f1", "u1")).toEqual({ lancada: false, motivo: "COMPETENCIA_FECHADA" });
    m.db.dp2Evento.findFirst.mockResolvedValueOnce({ id: "ev" });
    expect(await lancarFaltaNaFolha("t1", "f1", "u1")).toEqual({ lancada: false, motivo: "JA_LANCADA" });
    expect(m.db.dp2Evento.create).not.toHaveBeenCalled();
  });

  it("a abertura da competência lança as faltas injustificadas do mês que esperavam", async () => {
    m.db.dp2Competencia.findFirst.mockResolvedValueOnce({ companyId: "e1", ano: 2026, mes: 12 });
    m.db.dp2Ausencia.findMany.mockResolvedValue([{ id: "f1" }]);
    expect(await lancarFaltasDaCompetencia("t1", "c-dez", "u1")).toBe(1);
    expect(m.db.dp2Ausencia.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ tenantId: "t1", companyId: "e1", tipo: "FALTA", abonada: false, inicio: { gte: dia("2026-12-01"), lt: dia("2027-01-01") } }) })
    );
  });

  it("sem a tabela (deploy antes da migration), a competência abre sem as faltas", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.db.dp2Competencia.findFirst.mockResolvedValueOnce({ companyId: "e1", ano: 2026, mes: 12 });
    m.db.dp2Ausencia.findMany.mockRejectedValue(new Error("The table `dp2_ausencias` does not exist"));
    expect(await lancarFaltasDaCompetencia("t1", "c-dez", "u1")).toBe(0);
  });
});

describe("tirarFaltaDaFolha", () => {
  it("apaga o lançamento da competência aberta ou calculada (que volta a aberta); a fechada fica", async () => {
    m.db.dp2Evento.findMany.mockResolvedValue([
      { id: "ev1", competenciaId: "c-dez", competencia: { situacao: "CALCULADA" } },
      { id: "ev2", competenciaId: "c-nov", competencia: { situacao: "FECHADA" } },
    ]);
    expect(await tirarFaltaDaFolha("t1", "f1")).toEqual({ ficouNaFechada: true });
    expect(m.db.dp2Evento.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "t1", origem: "AUSENCIA", origemId: "f1" } }));
    expect(m.db.dp2Evento.delete).toHaveBeenCalledTimes(1);
    expect(m.db.dp2Evento.delete).toHaveBeenCalledWith({ where: { id: "ev1" } });
    expect(m.db.dp2Competencia.update).toHaveBeenCalledWith({ where: { id: "c-dez" }, data: { situacao: "ABERTA" } });
  });
});

describe("ausenciasDoDpDasPessoas", () => {
  it("devolve os períodos do atestado e da falta abonada; a injustificada fica de fora", async () => {
    m.db.dp2Ausencia.findMany.mockResolvedValue([
      { personId: "p1", tipo: "ATESTADO", abonada: true, inicio: dia("2026-12-07"), fim: dia("2026-12-09") },
      { personId: "p2", tipo: "FALTA", abonada: true, inicio: dia("2026-12-08"), fim: dia("2026-12-08") },
      { personId: "p3", tipo: "FALTA", abonada: false, inicio: dia("2026-12-08"), fim: dia("2026-12-08") },
    ]);
    expect(await ausenciasDoDpDasPessoas("t1", ["p1", "p2", "p3"])).toEqual([
      { personId: "p1", tipo: "ATESTADO", inicio: "2026-12-07", fim: "2026-12-09" },
      { personId: "p2", tipo: "FALTA", inicio: "2026-12-08", fim: "2026-12-08" },
    ]);
  });

  it("sem pessoas não consulta; com o banco fora, nenhum", async () => {
    expect(await ausenciasDoDpDasPessoas("t1", [])).toEqual([]);
    expect(m.db.dp2Ausencia.findMany).not.toHaveBeenCalled();
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.db.dp2Ausencia.findMany.mockRejectedValue(new Error("fora"));
    expect(await ausenciasDoDpDasPessoas("t1", ["p1"])).toEqual([]);
  });
});

describe("recusaDoAnexo", () => {
  it("PDF ou imagem até o teto; sem arquivo, nada a recusar", () => {
    expect(recusaDoAnexo(null)).toBeNull();
    expect(recusaDoAnexo(new File(["%PDF"], "atestado.pdf", { type: "application/pdf" }))).toBeNull();
    expect(recusaDoAnexo(new File(["x"], "atestado.docx", { type: "application/msword" }))).toMatch(/PDF ou imagem/);
    expect(recusaDoAnexo(new File([new Uint8Array(9 * 1024 * 1024)], "grande.pdf", { type: "application/pdf" }))).toMatch(/MB/);
  });
});
