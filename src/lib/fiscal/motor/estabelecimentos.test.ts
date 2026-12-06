import { describe, expect, it } from "vitest";
import { competenciaPadrao, contextoDaUrl, contextoDoFoco, mapearEstabelecimentos, pedidaForaDaFaixa, raizDaEmpresaNoMotor, type EstabelecimentoVisivel } from "./estabelecimentos";
import type { EmpresaDoMotor } from "@/lib/sped/motor";

const emp = (id: number, cnpj: string, matriz = cnpj.slice(8, 12) === "0001"): EmpresaDoMotor => ({
  id, cnpj, matriz, rotulo: `E${id}`, razao_social: "BLD", nome_fantasia: "", apelido: "", codigo_externo: "", codigo_dominio: "",
  uf: "SP", ie: "", cod_mun: "", ativo: true, obrigacoes: ["icms_ipi"], config: {}, atualizado_em: null, atualizado_por: null,
});

describe("Company ↔ estabelecimento (J1.2)", () => {
  it("casa pelo CNPJ inteiro, com máscara ou sem, e expõe as divergências", () => {
    const m = mapearEstabelecimentos("17122471", [emp(3, "17122471001147"), emp(1, "17122471000175"), emp(9, "17122471009999"), emp(5, "99999999000100")], [
      { id: "matriz", nome: "BLD Matriz", cnpj: "17.122.471/0001-75", regime: "Lucro real" },
      { id: "sp", nome: "BLD SP", cnpj: "17122471001147", regime: null },
      { id: "pr", nome: "BLD PR", cnpj: "17122471002200", regime: null },
      { id: "outra", nome: "Outra", cnpj: "11111111000100", regime: null },
    ]);
    expect(m.visiveis.map((v) => [v.id, v.companyId])).toEqual([[1, "matriz"], [3, "sp"]]);
    expect(m.semCadastro.map((e) => e.id)).toEqual([9]);
    expect(m.semMotor.map((c) => c.id)).toEqual(["pr"]);
  });
});

describe("contexto da URL", () => {
  const visiveis = (raiz: string) => (raiz === "17122471" ? [{ id: 3 }] : []);
  it("aceita só o que a pessoa alcança", () => {
    expect(contextoDaUrl({ raiz: "17122471", estab: "3", competencia: "2026-09" }, ["17122471"], visiveis)).toEqual({ raiz: "17122471", estabelecimentoId: 3, competencia: "2026-09" });
    expect(contextoDaUrl({ raiz: "99999999", estab: "77", competencia: "2026-13" }, ["17122471"], visiveis, new Date("2026-10-22T12:00:00Z")))
      .toEqual({ raiz: "17122471", estabelecimentoId: null, competencia: "2026-09" });
    expect(contextoDaUrl({}, [], visiveis)).toBeNull();
  });
  it("competência padrão é o mês anterior, inclusive em janeiro", () => {
    expect(competenciaPadrao(new Date("2027-01-10T12:00:00Z"))).toBe("2026-12");
  });
});

// O recorte pela faixa "Trabalhando em" (06/12/2026, MEL-1132): a raiz e o
// estabelecimento saem da empresa em foco, e a URL só traz a competência.
const visivel = (id: number, cnpj: string, companyId: string, companyNome: string): EstabelecimentoVisivel => ({
  id, cnpj, rotulo: `E${id}`, uf: "SC", matriz: cnpj.slice(8, 12) === "0001", ativo: true, obrigacoes: ["icms_ipi"], companyId, companyNome, regime: null,
});
const RAIZ = "12345678";
const VISIVEIS = [visivel(1, "12345678000190", "matriz", "Empresa Exemplo"), visivel(2, "12345678000200", "filial", "Empresa Exemplo SC"), visivel(7, "12345678000300", "solta", "Outra Exemplo")];

describe("o recorte pela faixa", () => {
  it("a raiz são os 8 primeiros dígitos do CNPJ da empresa em foco, com máscara ou sem", () => {
    expect(raizDaEmpresaNoMotor("12.345.678/0002-00", [RAIZ])).toEqual({ raiz: RAIZ });
    expect(raizDaEmpresaNoMotor("12345678000190", [RAIZ])).toEqual({ raiz: RAIZ });
  });

  it("sem CNPJ completo, ou com a raiz fora do motor, diz o que falta", () => {
    expect(raizDaEmpresaNoMotor(null, [RAIZ])).toEqual({ falta: "sem_cnpj" });
    expect(raizDaEmpresaNoMotor("123456780001", [RAIZ])).toEqual({ falta: "sem_cnpj" });
    expect(raizDaEmpresaNoMotor("99999999000100", [RAIZ])).toEqual({ falta: "raiz_nao_liberada" });
  });

  it("o estabelecimento é o da empresa em foco, e a competência é a da URL", () => {
    const r = contextoDoFoco("filial", RAIZ, VISIVEIS, "2026-10");
    expect(r?.estabelecimento.id).toBe(2);
    expect(r?.contexto).toEqual({ raiz: RAIZ, estabelecimentoId: 2, competencia: "2026-10" });
  });

  it("competência malformada vira a padrão", () => {
    expect(contextoDoFoco("matriz", RAIZ, VISIVEIS, "2026-13", new Date("2026-11-15T12:00:00Z"))?.contexto.competencia).toBe("2026-10");
  });

  it("empresa sem estabelecimento no motor não tem recorte", () => {
    expect(contextoDoFoco("sem-motor", RAIZ, VISIVEIS, null)).toBeNull();
  });

  it("a URL que pedia outra raiz, ou empresa fora da matriz e das filiais do foco, vira aviso", () => {
    const grupo = ["matriz", "filial"];
    expect(pedidaForaDaFaixa({ raiz: "87654321" }, RAIZ, [RAIZ, "87654321"], VISIVEIS, grupo)).toEqual({ tipo: "raiz", raiz: "87654321" });
    expect(pedidaForaDaFaixa({ raiz: RAIZ, estab: "7" }, RAIZ, [RAIZ], VISIVEIS, grupo)).toEqual({ tipo: "empresa", companyId: "solta", nome: "Outra Exemplo" });
  });

  it("dentro do grupo, raiz fora do alcance ou estabelecimento desconhecido, a faixa manda calada", () => {
    const grupo = ["matriz", "filial"];
    expect(pedidaForaDaFaixa({ raiz: RAIZ, estab: "1" }, RAIZ, [RAIZ], VISIVEIS, grupo)).toBeNull();
    expect(pedidaForaDaFaixa({ raiz: "87654321" }, RAIZ, [RAIZ], VISIVEIS, grupo)).toBeNull();
    expect(pedidaForaDaFaixa({ estab: "999" }, RAIZ, [RAIZ], VISIVEIS, grupo)).toBeNull();
    expect(pedidaForaDaFaixa({ estab: "abc" }, RAIZ, [RAIZ], VISIVEIS, grupo)).toBeNull();
    expect(pedidaForaDaFaixa({}, RAIZ, [RAIZ], VISIVEIS, grupo)).toBeNull();
  });
});
