import { describe, it, expect } from "vitest";
import {
  PASSOS_DA_TRANSFERENCIA,
  PASSO_DO_CAMPO,
  PASSO_DOS_DETALHES,
  PASSO_DOS_SETORES,
  PASSO_DA_EMPRESA,
  PASSO_DA_REVISAO,
  errosDoPasso,
  type DadosDoAssistente,
} from "./handoffAssistente";

// A nova transferência em quatro passos (02/12/2026, melhoria-959).
const HOJE = "2026-12-02";
const CERTO: DadosDoAssistente = {
  ehEmpresa: true,
  entidade: "e1",
  assunto: "Distrato de várias empresas",
  outroAssunto: false,
  origem: "comercial",
  setores: 2,
  comPrazo: true,
  prazo: "",
  exigeContrato: false,
  contratos: 0,
};

describe("os passos", () => {
  it("são quatro, e o passo 2 só trata de setores e responsáveis", () => {
    expect(PASSOS_DA_TRANSFERENCIA).toEqual(["Empresa e assunto", "Setores e responsáveis", "Detalhes do pedido", "Revisar e enviar"]);
  });

  it("o erro do servidor volta ao passo do campo; o prazo mora nos detalhes", () => {
    expect(PASSO_DO_CAMPO.origem).toBe(PASSO_DOS_SETORES);
    expect(PASSO_DO_CAMPO.setores).toBe(PASSO_DOS_SETORES);
    expect(PASSO_DO_CAMPO.prazo).toBe(PASSO_DOS_DETALHES);
    expect(PASSO_DO_CAMPO.assunto).toBe(PASSO_DA_EMPRESA);
  });
});

describe("errosDoPasso", () => {
  it("tudo certo, nenhum passo barra", () => {
    for (let p = 0; p < PASSOS_DA_TRANSFERENCIA.length; p++) expect(errosDoPasso(p, CERTO, HOJE)).toEqual({});
  });

  it("passo 1: a empresa (ou a pessoa) e o assunto", () => {
    expect(errosDoPasso(PASSO_DA_EMPRESA, { ...CERTO, entidade: "", assunto: "" }, HOJE)).toEqual({
      entidade: "Escolha a empresa.",
      assunto: "Escolha um assunto ou escreva o seu em “Outro assunto”.",
    });
    expect(errosDoPasso(PASSO_DA_EMPRESA, { ...CERTO, ehEmpresa: false, entidade: "", assunto: "", outroAssunto: true }, HOJE)).toEqual({
      entidade: "Escolha a pessoa.",
      assunto: "Escreva o assunto.",
    });
  });

  it("passo 2: a origem e pelo menos um setor que recebe — e nada dos detalhes", () => {
    expect(errosDoPasso(PASSO_DOS_SETORES, { ...CERTO, origem: "", setores: 0, prazo: "2020-01-01" }, HOJE)).toEqual({
      origem: "Escolha o setor que pede a transferência.",
      setores: "Escolha pelo menos um setor para receber.",
    });
  });

  it("passo 3: só o prazo, e só no modelo que tem prazo", () => {
    expect(errosDoPasso(PASSO_DOS_DETALHES, { ...CERTO, prazo: "2026-12-17" }, HOJE)).toEqual({});
    expect(errosDoPasso(PASSO_DOS_DETALHES, { ...CERTO, prazo: "2026-12-01" }, HOJE)).toHaveProperty("prazo");
    expect(errosDoPasso(PASSO_DOS_DETALHES, { ...CERTO, comPrazo: false, prazo: "2026-12-01" }, HOJE)).toEqual({});
  });

  it("a revisão não barra nada: o servidor confere tudo no envio", () => {
    expect(errosDoPasso(PASSO_DA_REVISAO, { ...CERTO, entidade: "", setores: 0, prazo: "2020-01-01" }, HOJE)).toEqual({});
  });
});

// 17/12/2026 (MEL-1438).
describe("o contrato de prestação de serviço", () => {
  it("barra o passo dos detalhes quando o modelo exige e nada foi anexado, e a frase diz onde anexar", () => {
    const e = errosDoPasso(PASSO_DOS_DETALHES, { ...CERTO, exigeContrato: true }, HOJE);
    expect(Object.keys(e)).toEqual(["contrato"]);
    expect(e.contrato).toContain("Falta o contrato de prestação de serviço");
    expect(e.contrato).toContain("Detalhes do pedido");
    expect(PASSO_DO_CAMPO.contrato).toBe(PASSO_DOS_DETALHES);
  });

  it("com o contrato anexado, ou num modelo que não exige, não barra", () => {
    expect(errosDoPasso(PASSO_DOS_DETALHES, { ...CERTO, exigeContrato: true, contratos: 1 }, HOJE)).toEqual({});
    expect(errosDoPasso(PASSO_DOS_DETALHES, CERTO, HOJE)).toEqual({});
  });
});
