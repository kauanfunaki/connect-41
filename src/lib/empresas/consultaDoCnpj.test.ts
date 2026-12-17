import { describe, expect, it } from "vitest";
import { enderecoDiferenteNaReceita } from "./consultaDoCnpj";

const gravado = { zipCode: "80000-000", city: "Curitiba", stateCode: "PR" };

describe("enderecoDiferenteNaReceita (BUG-1424)", () => {
  it("avisa quando a cidade é outra", () => {
    expect(enderecoDiferenteNaReceita(gravado, { zipCode: "83400-000", city: "COLOMBO", stateCode: "PR" })).toEqual({ naReceita: "COLOMBO – PR", aqui: "Curitiba – PR" });
  });
  it("não avisa por caixa, acento ou máscara do CEP", () => {
    expect(enderecoDiferenteNaReceita({ zipCode: "83000000", city: "São José dos Pinhais", stateCode: "PR" }, { zipCode: "83000-000", city: "SAO JOSE DOS PINHAIS", stateCode: "PR" })).toBeNull();
  });
  it("na mesma cidade, mostra o CEP", () => {
    expect(enderecoDiferenteNaReceita(gravado, { zipCode: "81000-000", city: "CURITIBA", stateCode: "PR" })).toEqual({ naReceita: "CURITIBA – PR, CEP 81000-000", aqui: "Curitiba – PR, CEP 80000-000" });
  });
  it("sem cidade gravada, oferece a da Receita; sem endereço na consulta, não avisa", () => {
    expect(enderecoDiferenteNaReceita({}, { city: "COLOMBO", stateCode: "PR" })?.aqui).toBe("sem cidade");
    expect(enderecoDiferenteNaReceita(gravado, { name: "EMPRESA" })).toBeNull();
  });
});
