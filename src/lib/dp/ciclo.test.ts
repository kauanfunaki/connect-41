import { describe, expect, it, vi } from "vitest";
import {
  afastamentoAbertoNoDia,
  dadosDoDesligamento,
  DESFAZ_O_DESLIGAMENTO,
  diasDeAfastamentoNaJanela,
  emGozoNoDia,
  enderecoNoDp,
  pessoaForaDaTela,
  type PessoaPedidaNaTela,
  fimDoGozo,
  periodosEmAberto,
  prazoDaRescisao,
  rescisaoEmAndamento,
  retornoDoGozo,
} from "./ciclo";

// O ciclo do colaborador no DP único (07/12/2026, MIG-1173, etapa 2).
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe("férias gravadas", () => {
  it("o gozo vai do início ao início mais os dias menos um, e a volta é no dia seguinte", () => {
    expect(fimDoGozo(dia("2026-12-01"), 30)).toBe("2026-12-30");
    expect(retornoDoGozo(dia("2026-12-01"), 30)).toBe("2026-12-31");
    expect(emGozoNoDia(dia("2026-12-01"), 30, "2026-12-30")).toBe(true);
    expect(emGozoNoDia(dia("2026-12-01"), 30, "2026-12-31")).toBe(false);
    expect(emGozoNoDia(dia("2026-12-01"), 30, "2026-11-30")).toBe(false);
  });

  it("o período completo com saldo está em aberto; o em aquisição, não", () => {
    const p = { admissao: dia("2024-09-16"), desligamento: null, ferias: [] };
    // Em 01/09/2026: o 1º período (até 15/09/2025) está a gozar; o 2º ainda em aquisição.
    expect(periodosEmAberto(p, dia("2026-09-01"))).toEqual([
      { aquisitivoInicio: "2024-09-16", concessivoFim: dia("2026-09-15"), saldo: 30, situacao: "A_GOZAR" },
    ]);
    // Em 20/09/2026: o 1º passou do concessivo (em dobro) e o 2º completou.
    expect(periodosEmAberto(p, dia("2026-09-20")).map((x) => x.situacao)).toEqual(["EM_DOBRO", "A_GOZAR"]);
  });

  it("as férias gravadas quitam o período; sem admissão ou desligado, nada em aberto", () => {
    const gozo = { aquisitivoInicio: "2024-09-16", diasGozo: 20, diasAbono: 10, faltas: 0, terco: 0, tercoAbono: 0 };
    expect(periodosEmAberto({ admissao: dia("2024-09-16"), desligamento: null, ferias: [gozo] }, dia("2026-09-01"))).toEqual([]);
    expect(periodosEmAberto({ admissao: null, desligamento: null, ferias: [] }, dia("2026-09-01"))).toEqual([]);
    expect(periodosEmAberto({ admissao: dia("2024-09-16"), desligamento: dia("2026-08-01"), ferias: [] }, dia("2026-09-01"))).toEqual([]);
  });
});

describe("rescisão gravada", () => {
  it("grava o desligamento na ficha, e excluir a rescisão desfaz", () => {
    expect(dadosDoDesligamento(dia("2026-12-10"))).toEqual({ dismissalDate: dia("2026-12-10"), employmentStatus: "DESLIGADO" });
    expect(DESFAZ_O_DESLIGAMENTO).toEqual({ dismissalDate: null, employmentStatus: "ATIVO" });
  });

  it("o prazo de pagamento é de 10 dias do desligamento (CLT art. 477 §6º)", () => {
    const p = prazoDaRescisao(dia("2026-12-01"), null, dia("2026-12-08"));
    expect(p.ate).toEqual(dia("2026-12-11"));
    expect(p).toMatchObject({ diasRestantes: 3, status: "NO_PRAZO", pago: false });
    expect(prazoDaRescisao(dia("2026-12-01"), null, dia("2026-12-12")).status).toBe("VENCIDO");
    expect(prazoDaRescisao(dia("2026-12-01"), dia("2026-12-05"), dia("2026-12-12")).pago).toBe(true);
  });

  it("está em andamento sem pagamento gravado, até 30 dias depois do prazo", () => {
    expect(rescisaoEmAndamento(dia("2026-12-01"), null, dia("2026-12-08"))).toBe(true);
    expect(rescisaoEmAndamento(dia("2026-12-01"), dia("2026-12-05"), dia("2026-12-08"))).toBe(false);
    expect(rescisaoEmAndamento(dia("2026-10-01"), null, dia("2026-12-08"))).toBe(false);
  });
});

describe("afastamento (S-2230)", () => {
  const doenca = { motivo: "03", inicio: "2026-12-01", fim: "2026-12-10" };
  it("está em aberto do início ao fim, ou sem fim", () => {
    expect(afastamentoAbertoNoDia(doenca, "2026-12-10")).toBe(true);
    expect(afastamentoAbertoNoDia(doenca, "2026-12-11")).toBe(false);
    expect(afastamentoAbertoNoDia({ ...doenca, fim: null }, "2027-03-01")).toBe(true);
  });

  it("conta os dias corridos dentro da janela", () => {
    expect(diasDeAfastamentoNaJanela(doenca, "2026-11-08", "2026-12-08")).toBe(8);
    expect(diasDeAfastamentoNaJanela({ ...doenca, fim: null }, "2026-11-08", "2026-12-08")).toBe(8);
    expect(diasDeAfastamentoNaJanela(doenca, "2026-12-11", "2026-12-20")).toBe(0);
  });
});

describe("o endereço da tela do DP", () => {
  it("leva a empresa e a pessoa; o afastamento abre o eSocial da empresa", () => {
    expect(enderecoNoDp("ferias", { personId: "p1", companyId: "c1" })).toBe("/dp2/ferias?empresa=c1&pessoa=p1");
    expect(enderecoNoDp("rescisao", { personId: "p1", companyId: "c1" })).toBe("/dp2/rescisoes?empresa=c1&pessoa=p1");
    expect(enderecoNoDp("contrato", { personId: "p1", companyId: null })).toBe("/dp2/colaboradores?pessoa=p1");
    // O afastamento abre a fila do S-2230 da pessoa; o ASO, a janela do S-2220 com ela (09/12/2026, RD1).
    expect(enderecoNoDp("afastamento", { personId: "p1", companyId: "c1" })).toBe("/dp2/esocial?empresa=c1&tipo=S-2230&pessoa=p1");
    expect(enderecoNoDp("aso", { personId: "p1", companyId: "c1" })).toBe("/dp2/esocial?empresa=c1&gerar=S-2220&pessoa=p1");
  });
});

describe("a pessoa do atalho que não está na tela (BUG-1273)", () => {
  const p = (x: Partial<PessoaPedidaNaTela> = {}): PessoaPedidaNaTela => ({ nome: "Ana", companyId: "c1", temContrato: true, desligamento: null, semVinculoDeEmprego: false, emAdmissao: false, ...x });

  it("de outra empresa: diz e oferece abrir lá; sem empresa, diz onde escolher", () => {
    expect(pessoaForaDaTela(p({ companyId: "c2" }), "ferias", "c1")).toEqual({ texto: "Ana é de outra empresa, não desta.", outraEmpresa: "c2" });
    expect(pessoaForaDaTela(p({ companyId: null }), "rescisao", "c1").texto).toMatch(/não está em nenhuma empresa: escolha a empresa na ficha/);
  });

  it("sem contrato, em admissão, sem vínculo de emprego ou desligada: o motivo de cada tela", () => {
    expect(pessoaForaDaTela(p({ temContrato: false }), "ferias", "c1").texto).toBe("Ana ainda não tem contrato no DP: cadastre em DP › Colaboradores para lançar as férias.");
    expect(pessoaForaDaTela(p({ temContrato: false, emAdmissao: true }), "rescisao", "c1").texto).toMatch(/calcular a rescisão\. A admissão ainda está em andamento/);
    expect(pessoaForaDaTela(p({ semVinculoDeEmprego: true }), "ferias", "c1").texto).toMatch(/não tem férias/);
    expect(pessoaForaDaTela(p({ semVinculoDeEmprego: true }), "rescisao", "c1").texto).toMatch(/S-2399/);
    expect(pessoaForaDaTela(p({ desligamento: dia("2026-11-30") }), "ferias", "c1").texto).toMatch(/desligado\(a\) em 30\/11\/2026: as férias vencidas e proporcionais entram na rescisão/);
    expect(pessoaForaDaTela(p(), "ferias", "c1").outraEmpresa).toBeNull();
  });
});

describe("a admissão cria o contrato (garantirContratoDoDp)", () => {
  const tx = (pessoa: unknown) => {
    const criados: unknown[] = [];
    return {
      criados,
      db: {
        person: { findFirst: vi.fn(async () => pessoa) },
        dp2Vinculo: { create: vi.fn(async ({ data }: { data: unknown }) => criados.push(data)) },
      },
    };
  };

  it("com empresa e salário, cria o contrato com o salário da ficha", async () => {
    const { garantirContratoDoDp } = await import("./cicloServidor");
    const t = tx({ id: "p1", currentCompanyId: "c1", currentSalary: 2500, dp2Vinculo: null });
    expect(await garantirContratoDoDp("t1", "p1", { tx: t.db as never })).toEqual({ criado: true });
    expect(t.criados).toEqual([{ tenantId: "t1", companyId: "c1", personId: "p1", salarioBase: 2500 }]);
  });

  it("sem salário, sem empresa ou já com contrato, não cria", async () => {
    const { garantirContratoDoDp } = await import("./cicloServidor");
    expect(await garantirContratoDoDp("t1", "p1", { tx: tx({ id: "p1", currentCompanyId: "c1", currentSalary: null, dp2Vinculo: null }).db as never })).toEqual({ criado: false, motivo: "SEM_SALARIO" });
    expect(await garantirContratoDoDp("t1", "p1", { tx: tx({ id: "p1", currentCompanyId: null, currentSalary: 2500, dp2Vinculo: null }).db as never })).toEqual({ criado: false, motivo: "SEM_EMPRESA" });
    expect(await garantirContratoDoDp("t1", "p1", { tx: tx({ id: "p1", currentCompanyId: "c1", currentSalary: 2500, dp2Vinculo: { id: "v" } }).db as never })).toEqual({ criado: false, motivo: "JA_TEM" });
    expect(await garantirContratoDoDp("t1", "p1", { tx: tx(null).db as never })).toEqual({ criado: false, motivo: "NAO_ENCONTRADA" });
  });
});
