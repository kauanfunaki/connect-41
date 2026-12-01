import { describe, expect, it } from "vitest";
import { aniversario, contagensEmDia, idade, lerRenovacao, lerRotina, rotinaDeveRodar, vencimentoDoDependente, type DependenteParaVencimento } from "./utilitarios";
import { colunasDaPessoa, recusaDaUnificacaoDePessoas, recusaDaUnificacaoDeRubricas } from "./unificar";
import { LIGACOES } from "@/lib/exclusao/registro";

const filho = (o: Partial<DependenteParaVencimento>): DependenteParaVencimento => ({
  id: "d1",
  nome: "Lia",
  nascimento: "2020-05-10",
  filho: true,
  salarioFamilia: true,
  irrf: true,
  vencimentoSalarioFamilia: null,
  vencimentoIrrf: null,
  ...o,
});

describe("utilitários do DP 2 (funcionalidade-765)", () => {
  it("idade e aniversário", () => {
    expect(idade("2020-05-10", "2027-05-09")).toBe(6);
    expect(idade("2020-05-10", "2027-05-10")).toBe(7);
    expect(aniversario("2020-05-10", 14)).toBe("2034-05-10");
  });

  it("salário-família: comprovante pela idade, vencimento e fim aos 14 anos", () => {
    const pequeno = vencimentoDoDependente(filho({ vencimentoSalarioFamilia: "2027-12-31" }), "2027-01-15");
    expect(pequeno.salarioFamilia).toMatchObject({ situacao: "EM_DIA", comprovante: expect.stringContaining("vacinação") });
    const escolar = vencimentoDoDependente(filho({ nascimento: "2016-03-01", vencimentoSalarioFamilia: "2027-01-31" }), "2027-01-15");
    expect(escolar.salarioFamilia).toMatchObject({ situacao: "VENCE_EM_BREVE", comprovante: expect.stringContaining("escolar") });
    expect(vencimentoDoDependente(filho({ vencimentoSalarioFamilia: "2026-12-31" }), "2027-01-15").salarioFamilia?.situacao).toBe("VENCIDO");
    expect(vencimentoDoDependente(filho({ vencimentoSalarioFamilia: null }), "2027-01-15").salarioFamilia?.situacao).toBe("SEM_DATA");
    expect(vencimentoDoDependente(filho({ nascimento: "2012-01-01" }), "2027-01-15").salarioFamilia?.situacao).toBe("SEM_DIREITO");
    // O comprovante não passa dos 14 anos.
    expect(vencimentoDoDependente(filho({ nascimento: "2013-03-01", vencimentoSalarioFamilia: "2028-01-01" }), "2027-01-15").salarioFamilia?.vence).toBe("2027-03-01");
  });

  it("IRRF: filho até 21 anos, renovado até os 24 como estudante; cônjuge sem limite", () => {
    expect(vencimentoDoDependente(filho({ nascimento: "2006-02-01" }), "2027-01-15").irrf).toMatchObject({ situacao: "VENCE_EM_BREVE", vence: "2027-02-01" });
    expect(vencimentoDoDependente(filho({ nascimento: "2005-02-01" }), "2027-01-15").irrf?.situacao).toBe("VENCIDO");
    expect(vencimentoDoDependente(filho({ nascimento: "2005-02-01", vencimentoIrrf: "2028-12-31" }), "2027-01-15").irrf).toMatchObject({ situacao: "EM_DIA", motivo: expect.stringContaining("Estudante") });
    // Passar dos 24 não vale.
    expect(vencimentoDoDependente(filho({ nascimento: "2003-02-01", vencimentoIrrf: "2028-12-31" }), "2027-01-15").irrf?.situacao).toBe("VENCIDO");
    expect(vencimentoDoDependente(filho({ filho: false, nascimento: "1990-01-01", salarioFamilia: false }), "2027-01-15").irrf?.situacao).toBe("EM_DIA");
  });

  it("os contratos contam só os dependentes em dia", () => {
    const hoje = "2027-01-15";
    const lista = [
      vencimentoDoDependente(filho({ id: "a", vencimentoSalarioFamilia: "2027-06-30" }), hoje),
      vencimentoDoDependente(filho({ id: "b", vencimentoSalarioFamilia: "2026-06-30" }), hoje),
      vencimentoDoDependente(filho({ id: "c", nascimento: "2005-01-01", salarioFamilia: false }), hoje),
    ];
    expect(contagensEmDia(lista)).toEqual({ filhosSalarioFamilia: 1, dependentesIrrf: 2 });
  });

  it("renovação para data futura", () => {
    expect(lerRenovacao({ vence: "2027-07-31" }, "2027-01-15")).toEqual({ ok: true, vence: "2027-07-31" });
    expect(lerRenovacao({ vence: "2027-01-10" }, "2027-01-15")).toMatchObject({ ok: false });
    expect(lerRenovacao({ vence: "" }, "2027-01-15")).toMatchObject({ ok: false });
  });

  it("rotina automática: dia 1 a 28, uma vez por mês, a partir do dia", () => {
    expect(lerRotina("")).toEqual({ ok: true, dia: null });
    expect(lerRotina("5")).toEqual({ ok: true, dia: 5 });
    expect(lerRotina("30")).toMatchObject({ ok: false });
    const r = { companyId: "c", dia: 5, calcular: true, ultima: null };
    expect(rotinaDeveRodar(r, "2027-03-04")).toEqual({ roda: false, competencia: "2027-03" });
    expect(rotinaDeveRodar(r, "2027-03-05")).toEqual({ roda: true, competencia: "2027-03" });
    expect(rotinaDeveRodar(r, "2027-03-09")).toEqual({ roda: true, competencia: "2027-03" });
    expect(rotinaDeveRodar({ ...r, ultima: "2027-03" }, "2027-03-09").roda).toBe(false);
  });

  it("unificar: recusas e o que muda de dono", () => {
    expect(recusaDaUnificacaoDePessoas({ id: "a", cpf: "111.111.111-11", temContrato: false }, { id: "b", cpf: "22222222222", temContrato: false })).toMatch(/CPFs diferentes/);
    expect(recusaDaUnificacaoDePessoas({ id: "a", cpf: null, temContrato: true }, { id: "b", cpf: null, temContrato: true })).toMatch(/contrato/);
    expect(recusaDaUnificacaoDePessoas({ id: "a", cpf: "111.111.111-11", temContrato: true }, { id: "b", cpf: "11111111111", temContrato: false })).toBeNull();
    expect(recusaDaUnificacaoDeRubricas({ id: "a", tipo: "PROVENTO", papel: null }, { id: "b", tipo: "PROVENTO", papel: "HE50" })).toMatch(/motor/);
    expect(recusaDaUnificacaoDeRubricas({ id: "a", tipo: "PROVENTO", papel: null }, { id: "b", tipo: "DESCONTO", papel: null })).toMatch(/mesmo tipo/);
    expect(recusaDaUnificacaoDeRubricas({ id: "a", tipo: "PROVENTO", papel: "HE50" }, { id: "b", tipo: "PROVENTO", papel: null })).toBeNull();
    // Toda ligação da pessoa com chave entra na unificação; as trilhas "manter" ficam de fora.
    const colunas = colunasDaPessoa();
    for (const l of LIGACOES.Person) expect(colunas).toContainEqual({ modelo: l.modelo, coluna: l.fk });
    expect(colunas.some((c) => c.modelo === "AuditLog")).toBe(false);
  });
});
