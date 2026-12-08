import { beforeEach, describe, expect, it, vi } from "vitest";
import { diaDaHoraExtra, mesDaHoraExtra, papelDaRubricaDeHoraExtra, partesDaHoraExtra, textoDaEspera, type PercentuaisDaConvencao } from "./horasExtras";
import { rubricaFixaDaCarga, rubricasDaCarga, tipoDaCarga } from "./beneficiosNaFolha";
import { ehPapel, percentualDaHoraExtraFixa, regraDeLancamento, rubricaDaHoraExtraFixa } from "@/lib/dp2/rubricas";

// A etapa 3 do DP único (07/12/2026, MIG-1173): a hora extra aprovada vira
// lançamento na competência, e o VR e o VA viram rubrica fixa do contrato.
// O percentual da hora extra vem da convenção da empresa (08/12/2026, decisão
// do Kauan: "depende do sindicato do funcionário, pode ser 50, 75, 100").

type Rubrica = { id: string; tenantId: string; codigo: string; papel: string; ativa: boolean };

const db = vi.hoisted(() => ({
  overtimeEntry: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  dp2Competencia: { findFirst: vi.fn(), update: vi.fn() },
  dp2EmpresaConfig: { findFirst: vi.fn() },
  dp2Evento: { findFirst: vi.fn(), create: vi.fn() },
  dp2Rubrica: { findFirst: vi.fn(), create: vi.fn() },
  $transaction: vi.fn(async (ops: unknown[]) => ops),
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => db }));
vi.mock("@/lib/dp2/servidor", () => ({ garantirRubricas: vi.fn() }));

const { lancarHoraExtraNaFolha } = await import("./horasExtrasServidor");

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
// 03/12/2026 é quinta; 05/12, sábado; 06/12, domingo.
const horaExtra = (p: Record<string, unknown> = {}) => ({
  id: "he1",
  status: "APROVADO",
  date: dia("2026-12-03"),
  dayType: "UTIL",
  overtimeHours: 2.5,
  personId: "p1",
  person: { currentCompanyId: "c1", dp2Vinculo: { companyId: "c1" } },
  ...p,
});

const CLT: PercentuaisDaConvencao = { he50: 50, he100: 100, heSabado: null, heFeriado: null, heExcedenteHoras: null, heExcedente: null };
/** Duas convenções de sindicatos diferentes: o comércio (50/100) e outra com 75% no dia útil e 60% no sábado. */
const COMERCIO = { nome: "Comércio", he50: 50, he100: 100, heSabado: null, heFeriado: null, heExcedenteHoras: null, heExcedente: null };
const METALURGICOS = { nome: "Metalúrgicos", he50: 75, he100: 100, heSabado: 60, heFeriado: 150, heExcedenteHoras: null, heExcedente: null };
const CONVENCAO_DA_EMPRESA: Record<string, unknown> = { c1: COMERCIO, c2: METALURGICOS };

// O catálogo de rubricas de mentira: a HE50 e a HE100 da lista padrão; as de percentual fixo nascem no create.
let catalogo: Rubrica[];

beforeEach(() => {
  vi.clearAllMocks();
  catalogo = [
    { id: "r-he50", tenantId: "t1", codigo: "002", papel: "HE50", ativa: true },
    { id: "r-he100", tenantId: "t1", codigo: "003", papel: "HE100", ativa: true },
  ];
  db.dp2Rubrica.findFirst.mockImplementation(async ({ where }: { where: { tenantId: string; papel?: string; codigo?: string } }) => {
    const r = catalogo.find((x) => x.tenantId === where.tenantId && (where.papel ? x.papel === where.papel : x.codigo === where.codigo));
    return r ? { ...r, incideInss: true, incideFgts: true, incideIrrf: true, mediaFerias: true, mediaDecimo: true, mediaRescisao: false } : null;
  });
  db.dp2Rubrica.create.mockImplementation(async ({ data }: { data: Rubrica }) => {
    const r = { ...data, id: `r-${data.papel}`, ativa: true };
    catalogo.push(r);
    return r;
  });
  db.dp2EmpresaConfig.findFirst.mockImplementation(async ({ where }: { where: { companyId: string } }) => ({ convencao: CONVENCAO_DA_EMPRESA[where.companyId] ?? null }));
  db.dp2Evento.findFirst.mockResolvedValue(null);
  db.dp2Competencia.findFirst.mockResolvedValue({ id: "comp1", situacao: "ABERTA" });
});

const eventosCriados = () => db.dp2Evento.create.mock.calls.map(([a]) => a.data as { rubricaId: string; quantidade: number; personId: string; observacao: string });

describe("o percentual da hora extra pela convenção", () => {
  it("o tipo de dia: feriado e domingo como o DP marcou, o sábado pela data, o resto é dia útil", () => {
    expect(diaDaHoraExtra("UTIL", dia("2026-12-03"))).toBe("UTIL");
    expect(diaDaHoraExtra("NOTURNO", dia("2026-12-03"))).toBe("UTIL");
    expect(diaDaHoraExtra("UTIL", dia("2026-12-05"))).toBe("SABADO");
    expect(diaDaHoraExtra("FOLGA", dia("2026-12-05"))).toBe("SABADO");
    expect(diaDaHoraExtra("DOMINGO", dia("2026-12-06"))).toBe("DOMINGO");
    expect(diaDaHoraExtra("FERIADO", dia("2026-12-05"))).toBe("FERIADO");
  });

  it("cada tipo de dia com o seu percentual; sem o do sábado e o do feriado, valem o do dia útil e o do domingo", () => {
    const c: PercentuaisDaConvencao = { ...CLT, he50: 60, he100: 100, heSabado: 75, heFeriado: 150 };
    expect(partesDaHoraExtra(c, "UTIL", 2)).toEqual([{ percentual: 60, horas: 2 }]);
    expect(partesDaHoraExtra(c, "SABADO", 2)).toEqual([{ percentual: 75, horas: 2 }]);
    expect(partesDaHoraExtra(c, "DOMINGO", 2)).toEqual([{ percentual: 100, horas: 2 }]);
    expect(partesDaHoraExtra(c, "FERIADO", 2)).toEqual([{ percentual: 150, horas: 2 }]);
    expect(partesDaHoraExtra(CLT, "SABADO", 2)).toEqual([{ percentual: 50, horas: 2 }]);
    expect(partesDaHoraExtra(CLT, "FERIADO", 2)).toEqual([{ percentual: 100, horas: 2 }]);
  });

  it("o excedente: a partir de N horas no dia útil e no sábado, o outro percentual; no domingo, não", () => {
    const c: PercentuaisDaConvencao = { ...CLT, heExcedenteHoras: 2, heExcedente: 100 };
    expect(partesDaHoraExtra(c, "UTIL", 3.5)).toEqual([{ percentual: 50, horas: 2 }, { percentual: 100, horas: 1.5 }]);
    expect(partesDaHoraExtra(c, "UTIL", 2)).toEqual([{ percentual: 50, horas: 2 }]);
    expect(partesDaHoraExtra(c, "SABADO", 3)).toEqual([{ percentual: 50, horas: 2 }, { percentual: 100, horas: 1 }]);
    expect(partesDaHoraExtra(c, "DOMINGO", 3)).toEqual([{ percentual: 100, horas: 3 }]);
  });

  it("a rubrica: HE50 e HE100 quando pagam exatamente isso; senão, a de percentual fixo", () => {
    expect(papelDaRubricaDeHoraExtra(50, CLT)).toBe("HE50");
    expect(papelDaRubricaDeHoraExtra(100, CLT)).toBe("HE100");
    expect(papelDaRubricaDeHoraExtra(75, CLT)).toBe("HE_75");
    expect(papelDaRubricaDeHoraExtra(62.5, CLT)).toBe("HE_62.5");
    // Com o dia útil a 60% na convenção, a HE50 pagaria 60: a hora de 50% (do sábado, por exemplo) vai na fixa.
    expect(papelDaRubricaDeHoraExtra(50, { he50: 60, he100: 100 })).toBe("HE_50");
    expect(percentualDaHoraExtraFixa("HE_75")).toBe(75);
    expect(percentualDaHoraExtraFixa("HE50")).toBeNull();
    expect(ehPapel("HE_80")).toBe(true);
    expect(regraDeLancamento({ papel: "HE_80", tipo: "PROVENTO", lancamento: "HORAS" })).toEqual({ lancavel: true, porQuantidade: true });
    expect(rubricaDaHoraExtraFixa(75)).toMatchObject({ codigo: "HE75", nome: "Horas extras 75%", papel: "HE_75", lancamento: "HORAS", naturezaEsocial: "1003", incideInss: true });
  });

});

describe("a hora extra aprovada na folha", () => {
  it("o mês e o texto da espera", () => {
    expect(mesDaHoraExtra(dia("2026-12-31"))).toEqual({ ano: 2026, mes: 12 });
    expect(textoDaEspera("SEM_COMPETENCIA", 2026, 12)).toContain("12/2026");
    expect(textoDaEspera("SEM_CONVENCAO", 2026, 12)).toContain("Configuração da empresa");
  });

  it("entra na competência aberta do mês, com a origem e o id da hora extra, e passa a enviada", async () => {
    db.overtimeEntry.findFirst.mockResolvedValue(horaExtra());
    expect(await lancarHoraExtraNaFolha("t1", "he1", "u1")).toEqual({ lancada: true, competenciaId: "comp1" });
    expect(db.dp2Competencia.findFirst.mock.calls[0][0].where).toMatchObject({ tenantId: "t1", companyId: "c1", ano: 2026, mes: 12, tipo: "MENSAL" });
    expect(db.dp2Evento.create.mock.calls[0][0].data).toMatchObject({ competenciaId: "comp1", personId: "p1", rubricaId: "r-he50", quantidade: 2.5, origem: "HORA_EXTRA", origemId: "he1" });
    expect(eventosCriados()[0].observacao).toContain("50% pela convenção Comércio");
    expect(db.overtimeEntry.update.mock.calls[0][0]).toMatchObject({ data: { status: "ENVIADO_FOLHA" } });
  });

  it("dois colaboradores de sindicatos diferentes, no mesmo dia, com percentuais diferentes", async () => {
    db.overtimeEntry.findFirst
      .mockResolvedValueOnce(horaExtra({ id: "he-a", personId: "pa", person: { currentCompanyId: "c1", dp2Vinculo: { companyId: "c1" } } }))
      .mockResolvedValueOnce(horaExtra({ id: "he-b", personId: "pb", person: { currentCompanyId: "c2", dp2Vinculo: { companyId: "c2" } } }));
    await lancarHoraExtraNaFolha("t1", "he-a", "u1");
    await lancarHoraExtraNaFolha("t1", "he-b", "u1");
    const [a, b] = eventosCriados();
    expect(a).toMatchObject({ personId: "pa", rubricaId: "r-he50", quantidade: 2.5 });
    // O dia útil dos metalúrgicos é 75%: a rubrica de 75% nasce, com o código HE75 e a natureza 1003.
    expect(b).toMatchObject({ personId: "pb", rubricaId: "r-HE_75", quantidade: 2.5 });
    expect(db.dp2Rubrica.create.mock.calls[0][0].data).toMatchObject({ tenantId: "t1", codigo: "HE75", papel: "HE_75", nome: "Horas extras 75%", naturezaEsocial: "1003", mediaRescisao: false });
  });

  it("domingo e feriado: o percentual de cada convenção", async () => {
    db.overtimeEntry.findFirst
      .mockResolvedValueOnce(horaExtra({ dayType: "DOMINGO", date: dia("2026-12-06") }))
      .mockResolvedValueOnce(horaExtra({ dayType: "FERIADO", date: dia("2026-12-08"), person: { currentCompanyId: "c2", dp2Vinculo: { companyId: "c2" } } }))
      .mockResolvedValueOnce(horaExtra({ date: dia("2026-12-05"), person: { currentCompanyId: "c2", dp2Vinculo: { companyId: "c2" } } }));
    await lancarHoraExtraNaFolha("t1", "he1", null);
    await lancarHoraExtraNaFolha("t1", "he1", null);
    await lancarHoraExtraNaFolha("t1", "he1", null);
    expect(eventosCriados().map((e) => e.rubricaId)).toEqual(["r-he100", "r-HE_150", "r-HE_60"]);
  });

  it("o excedente da convenção divide a hora extra do dia em duas rubricas, com o mesmo id de origem", async () => {
    CONVENCAO_DA_EMPRESA.c3 = { ...COMERCIO, nome: "Com excedente", heExcedenteHoras: 2, heExcedente: 100 };
    db.overtimeEntry.findFirst.mockResolvedValue(horaExtra({ overtimeHours: 3, person: { currentCompanyId: "c3", dp2Vinculo: { companyId: "c3" } } }));
    await lancarHoraExtraNaFolha("t1", "he1", null);
    expect(eventosCriados().map((e) => [e.rubricaId, e.quantidade])).toEqual([["r-he50", 2], ["r-he100", 1]]);
  });

  it("sem convenção na empresa: não lança (não chuta 50 ou 100), e o motivo é o aviso da aprovação", async () => {
    db.overtimeEntry.findFirst.mockResolvedValue(horaExtra({ person: { currentCompanyId: "c9", dp2Vinculo: { companyId: "c9" } } }));
    expect(await lancarHoraExtraNaFolha("t1", "he1", "u1")).toEqual({ lancada: false, motivo: "SEM_CONVENCAO" });
    expect(db.dp2Evento.create).not.toHaveBeenCalled();
    expect(db.overtimeEntry.update).not.toHaveBeenCalled();
  });

  it("a rubrica do percentual desativada pelo escritório não volta sozinha: a hora extra espera", async () => {
    catalogo.push({ id: "r-75-inativa", tenantId: "t1", codigo: "HE75", papel: "HE_75", ativa: false });
    db.overtimeEntry.findFirst.mockResolvedValue(horaExtra({ person: { currentCompanyId: "c2", dp2Vinculo: { companyId: "c2" } } }));
    expect(await lancarHoraExtraNaFolha("t1", "he1", null)).toEqual({ lancada: false, motivo: "RUBRICA_INATIVA" });
    expect(db.dp2Rubrica.create).not.toHaveBeenCalled();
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
