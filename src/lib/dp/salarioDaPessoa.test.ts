import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { salarioDaPessoa } from "./salarioDaPessoa";

// O salário de uma fonte só (08/12/2026, BUG-1273): com contrato no DP, o do
// contrato; sem contrato, o "Salário atual" da ficha.

const contrato = (p: Partial<{ salarioBase: unknown; tipoSalario: string; horasMensais: number }> = {}) => ({ salarioBase: "3200.00", tipoSalario: "MENSAL", horasMensais: 220, ...p });

describe("salarioDaPessoa", () => {
  it("com contrato, o do contrato — mesmo com outro valor na ficha", () => {
    expect(salarioDaPessoa({ currentSalary: "2500.00", dp2Vinculo: contrato() })).toBe(3200);
  });

  it("o horista vira mês pelas horas do contrato", () => {
    expect(salarioDaPessoa({ currentSalary: null, dp2Vinculo: contrato({ salarioBase: 20, tipoSalario: "HORISTA", horasMensais: 180 }) })).toBe(3600);
  });

  it("sem contrato, o da ficha; sem nenhum, nulo", () => {
    expect(salarioDaPessoa({ currentSalary: "2500.00", dp2Vinculo: null })).toBe(2500);
    expect(salarioDaPessoa({ currentSalary: null })).toBeNull();
  });
});

describe("quem lê o salário da pessoa", () => {
  const ler = (...p: string[]) => readFileSync(path.join(process.cwd(), ...p), "utf8");

  it("a Distorção salarial e a ficha leem pelo contrato (o rascunho do S-2200 saiu em 09/12/2026, F3)", () => {
    expect(ler("src", "lib", "relatoriosRH.ts")).toMatch(/const salary = salarioDaPessoa\(p\)/);
    // A aba Trabalho da ficha mostra o salário do contrato, com a restrição do DP.
    const ficha = ler("src", "lib", "pessoas", "fichaDoDpServidor.ts");
    expect(ficha).toMatch(/Number\(vinculo\.salarioBase\)/);
    expect(ficha).toMatch(/salarioRestritoNoModulo\(ctx, "dp2_colaboradores", vinculo\.companyId\)/);
    expect(ficha).toMatch(/restrito \? \{ restrito: TEXTO_DO_SALARIO_RESTRITO\[restrito\] \}/);
  });

  it("editar a pessoa com contrato não grava o salário da ficha; o campo fica travado", () => {
    expect(ler("src", "app", "(app)", "pessoas", "actions.ts")).toMatch(/\.\.\.\(existing\.dp2Vinculo \? \{ \.\.\.semAusentes, currentSalary: undefined \} : semAusentes\)/);
    expect(ler("src", "components", "pessoas", "PessoaForm.tsx")).toMatch(/salarioDoContrato \? \(\s*<CampoForm[\s\S]{0,120}travado=/);
  });
});
