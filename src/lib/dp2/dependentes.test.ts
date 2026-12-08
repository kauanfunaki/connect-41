import { describe, expect, it } from "vitest";
import { lerDependente } from "./dependentes";

const base = { nome: "  Ana   Souza ", cpf: "529.982.247-25", nascimento: "2020-03-01", parentesco: "FILHO", irrf: true, salarioFamilia: true };
const hoje = "2026-12-07";

describe("cadastro do dependente pelo nome (achados das funcionalidades 762 e 776)", () => {
  it("lê o dependente", () => {
    expect(lerDependente(base, hoje)).toEqual({
      ok: true,
      dependente: { nome: "Ana Souza", cpf: "52998224725", nascimento: "2020-03-01", parentesco: "FILHO", irrf: true, salarioFamilia: true },
    });
    // Só para o plano: sem CPF nem nascimento.
    expect(lerDependente({ ...base, cpf: "", nascimento: "", parentesco: "CONJUGE", irrf: false, salarioFamilia: false }, hoje)).toMatchObject({ ok: true, dependente: { cpf: null, nascimento: null } });
  });

  it("recusa com o motivo", () => {
    const erro = (e: Partial<typeof base>) => {
      const r = lerDependente({ ...base, ...e }, hoje);
      return r.ok ? null : r.erro;
    };
    expect(erro({ nome: "A" })).toBe("Informe o nome do dependente.");
    expect(erro({ parentesco: "PRIMO" })).toBe("Escolha o parentesco.");
    expect(erro({ cpf: "111.111.111-11" })).toMatch(/não confere/);
    expect(erro({ nascimento: "01/03/2020" })).toBe("Informe a data de nascimento.");
    expect(erro({ nascimento: "2027-01-01" })).toBe("A data de nascimento é depois de hoje.");
    expect(erro({ parentesco: "CONJUGE" })).toBe("O salário-família é só de filho ou enteado.");
    expect(erro({ cpf: "", salarioFamilia: false })).toMatch(/pede o CPF/);
    expect(erro({ nascimento: "" })).toMatch(/data de nascimento/);
  });
});
