import { describe, expect, it } from "vitest";
import { linkParaCorrigir } from "./corrigir";

describe("linkParaCorrigir (MEL-1349)", () => {
  it("leva o CPF, o nascimento e o endereço à edição da pessoa, no campo", () => {
    expect(linkParaCorrigir({ texto: "Marcos Vinícius Souza: CPF inválido ou ausente.", link: "/pessoas/abc" })).toBe("/pessoas/abc/editar?campo=cpf");
    expect(linkParaCorrigir({ texto: "Marcos Vinícius Souza: sem data de nascimento no cadastro.", link: "/pessoas/abc" })).toBe("/pessoas/abc/editar?campo=birthDate");
    expect(linkParaCorrigir({ texto: "Ana: sem data de nascimento no cadastro (vai no S-1200 de quem não tem S-2300).", link: "/pessoas/abc" })).toBe("/pessoas/abc/editar?campo=birthDate");
    expect(linkParaCorrigir({ texto: "Paulo Roberto Nunes: endereço incompleto no cadastro (logradouro, CEP e UF).", link: "/pessoas/abc" })).toBe("/pessoas/abc/editar?campo=zipCode");
  });

  it("abre a rubrica pelo código, na natureza", () => {
    expect(linkParaCorrigir({ texto: "Rubrica 090 · FGTS do mês: informe a natureza (Tabela 3 do eSocial, 4 dígitos).", link: "/dp/rubricas" })).toBe("/dp/rubricas?codigo=090&campo=naturezaEsocial");
  });

  it("deixa como estava o que não sabe levar ao campo", () => {
    expect(linkParaCorrigir({ texto: "Ana: dependente Bia sem data de nascimento.", link: "/pessoas/abc" })).toBe("/pessoas/abc");
    expect(linkParaCorrigir({ texto: "Ana: informe a matrícula do eSocial no contrato.", link: "/dp/colaboradores?pessoa=abc" })).toBe("/dp/colaboradores?pessoa=abc");
    expect(linkParaCorrigir({ texto: "Rubrica 090 · FGTS: confira o código de incidência de INSS sugerido.", link: "/dp/rubricas" })).toBe("/dp/rubricas");
    expect(linkParaCorrigir({ texto: "CNPJ da empresa inválido ou ausente no cadastro.", link: null })).toBeNull();
  });
});
