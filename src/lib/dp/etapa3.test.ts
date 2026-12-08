import { beforeEach, describe, expect, it, vi } from "vitest";
import { mesDaHoraExtra, papelDaHoraExtra, textoDaEspera } from "./horasExtras";
import { rubricaFixaDaCarga, rubricasDaCarga, tipoDaCarga } from "./beneficiosNaFolha";

// A etapa 3 do DP único (07/12/2026, MIG-1173): a hora extra aprovada vira
// lançamento na competência, e o VR e o VA viram rubrica fixa do contrato.

const db = vi.hoisted(() => ({
  overtimeEntry: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  dp2Competencia: { findFirst: vi.fn(), update: vi.fn() },
  dp2Evento: { findFirst: vi.fn(), create: vi.fn() },
  dp2Rubrica: { findFirst: vi.fn() },
  $transaction: vi.fn(async (ops: unknown[]) => ops),
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => db }));
vi.mock("@/lib/dp2/servidor", () => ({ garantirRubricas: vi.fn() }));

const { lancarHoraExtraNaFolha } = await import("./horasExtrasServidor");

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const horaExtra = (p: Record<string, unknown> = {}) => ({
  id: "he1",
  status: "APROVADO",
  date: dia("2026-12-05"),
  dayType: "UTIL",
  additionalRate: null,
  overtimeHours: 2.5,
  personId: "p1",
  person: { currentCompanyId: "c1", dp2Vinculo: { companyId: "c1" } },
  ...p,
});

beforeEach(() => {
  vi.clearAllMocks();
  db.dp2Rubrica.findFirst.mockResolvedValue({ id: "r-he50" });
  db.dp2Evento.findFirst.mockResolvedValue(null);
  db.dp2Competencia.findFirst.mockResolvedValue({ id: "comp1", situacao: "ABERTA" });
});

describe("a hora extra aprovada na folha", () => {
  it("domingo, feriado e adicional de 100% vão na de 100%; o resto, na de 50%", () => {
    expect(papelDaHoraExtra("UTIL", null)).toBe("HE50");
    expect(papelDaHoraExtra("NOTURNO", 50)).toBe("HE50");
    expect(papelDaHoraExtra("DOMINGO", null)).toBe("HE100");
    expect(papelDaHoraExtra("FERIADO", 50)).toBe("HE100");
    expect(papelDaHoraExtra("UTIL", 100)).toBe("HE100");
    expect(mesDaHoraExtra(dia("2026-12-31"))).toEqual({ ano: 2026, mes: 12 });
    expect(textoDaEspera("SEM_COMPETENCIA", 2026, 12)).toContain("12/2026");
  });

  it("entra na competência aberta do mês, com a origem e o id da hora extra, e passa a enviada", async () => {
    db.overtimeEntry.findFirst.mockResolvedValue(horaExtra());
    expect(await lancarHoraExtraNaFolha("t1", "he1", "u1")).toEqual({ lancada: true, competenciaId: "comp1" });
    expect(db.dp2Competencia.findFirst.mock.calls[0][0].where).toMatchObject({ tenantId: "t1", companyId: "c1", ano: 2026, mes: 12, tipo: "MENSAL" });
    expect(db.dp2Evento.create.mock.calls[0][0].data).toMatchObject({ competenciaId: "comp1", personId: "p1", rubricaId: "r-he50", quantidade: 2.5, origem: "HORA_EXTRA", origemId: "he1" });
    expect(db.overtimeEntry.update.mock.calls[0][0]).toMatchObject({ data: { status: "ENVIADO_FOLHA" } });
  });

  it("não entra duas vezes, nem sem competência, nem com a folha fechada, nem sem contrato", async () => {
    db.overtimeEntry.findFirst.mockResolvedValue(horaExtra());
    db.dp2Evento.findFirst.mockResolvedValueOnce({ id: "ev" });
    expect(await lancarHoraExtraNaFolha("t1", "he1", null)).toEqual({ lancada: false, motivo: "JA_LANCADA" });
    db.dp2Competencia.findFirst.mockResolvedValueOnce(null);
    expect(await lancarHoraExtraNaFolha("t1", "he1", null)).toEqual({ lancada: false, motivo: "SEM_COMPETENCIA" });
    db.dp2Competencia.findFirst.mockResolvedValueOnce({ id: "comp1", situacao: "FECHADA" });
    expect(await lancarHoraExtraNaFolha("t1", "he1", null)).toEqual({ lancada: false, motivo: "COMPETENCIA_FECHADA" });
    db.overtimeEntry.findFirst.mockResolvedValueOnce(horaExtra({ person: { currentCompanyId: "c1", dp2Vinculo: null } }));
    expect(await lancarHoraExtraNaFolha("t1", "he1", null)).toEqual({ lancada: false, motivo: "SEM_CONTRATO" });
    db.overtimeEntry.findFirst.mockResolvedValueOnce(horaExtra({ status: "PENDENTE_APROVACAO" }));
    expect(await lancarHoraExtraNaFolha("t1", "he1", null)).toEqual({ lancada: false, motivo: "NAO_APROVADA" });
    expect(db.dp2Evento.create).not.toHaveBeenCalled();
  });

  it("a competência calculada volta a aberta", async () => {
    db.overtimeEntry.findFirst.mockResolvedValue(horaExtra());
    db.dp2Competencia.findFirst.mockResolvedValueOnce({ id: "comp1", situacao: "CALCULADA" });
    await lancarHoraExtraNaFolha("t1", "he1", null);
    expect(db.dp2Competencia.update).toHaveBeenCalledWith({ where: { id: "comp1" }, data: { situacao: "ABERTA" } });
  });
});

describe("o VR e o VA como rubrica fixa", () => {
  it("só o vale-refeição e o vale-alimentação entram, cada um na sua rubrica de desconto", () => {
    expect(tipoDaCarga("VALE_REFEICAO")).toBe("VR");
    expect(tipoDaCarga("VALE_ALIMENTACAO")).toBe("VA");
    expect(tipoDaCarga("PLANO_SAUDE")).toBeNull();
    expect(rubricasDaCarga(["VA"])).toEqual([{ tipo: "VA", nome: "Vale-alimentação (desconto)" }]);
  });

  it("o desconto do empregado, do mês de início ao de fim, com o valor da empresa na observação", () => {
    const r = rubricaFixaDaCarga({ personId: "p1", tipo: "VR", desconto: 45.5, valorDaEmpresa: 600, inicio: dia("2026-03-10"), fim: null, beneficio: "VR Exemplo" });
    expect(r).toMatchObject({ valor: 45.5, inicio: "2026-03", fim: null });
    expect(r.observacao).toContain("R$ 600,00");
  });
});
