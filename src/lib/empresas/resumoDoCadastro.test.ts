import { describe, expect, it } from "vitest";
import { resumoDoCadastro, resumoDoContato, resumoDoCrm, resumoDoFiscal, SEM_DADOS, type CadastroParaResumo } from "./resumoDoCadastro";

// O resumo na linha dos blocos do cadastro (09/12/2026, MEL-1283, opção B).

const BASE: CadastroParaResumo = {
  kind: "PESSOA_JURIDICA",
  cnpj: "12345678000190",
  cpf: null,
  taxRegime: "Simples Nacional",
  city: "São Paulo",
  stateCode: "SP",
  email: "contato@exemplo.test",
  phone: "1134567890",
  website: "exemplo.test",
  stateRegistration: "123456789110",
  stateRegistrationStatus: "ATIVA",
  municipalRegistration: "45678901",
  cnaePrincipal: "1091-1/02",
  source: "Indicação de cliente",
  createdAt: new Date("2021-03-12T15:00:00Z"),
};

describe("resumo dos blocos do cadastro", () => {
  it("Cadastro: documento, regime e cidade", () => {
    expect(resumoDoCadastro(BASE)).toBe("12.345.678/0001-90 · Simples Nacional · São Paulo — SP");
    expect(resumoDoCadastro({ ...BASE, cnpj: null, taxRegime: null, city: null, stateCode: null })).toBe(SEM_DADOS);
  });

  it("Contato: e-mail e telefone; sem os dois, o site", () => {
    expect(resumoDoContato(BASE)).toBe("contato@exemplo.test · (11) 3456-7890");
    expect(resumoDoContato({ ...BASE, email: null, phone: null })).toBe("exemplo.test");
    expect(resumoDoContato({ ...BASE, email: null, phone: null, website: null })).toBe(SEM_DADOS);
  });

  it("Fiscal: a situação da IE e o CNAE; pessoa física, a inscrição municipal", () => {
    expect(resumoDoFiscal(BASE)).toBe("IE ativa · CNAE 1091-1/02");
    expect(resumoDoFiscal({ ...BASE, stateRegistrationStatus: null })).toBe("IE 123456789110 · CNAE 1091-1/02");
    expect(resumoDoFiscal({ ...BASE, stateRegistration: null, cnaePrincipal: null })).toBe("IM 45678901");
    expect(resumoDoFiscal({ ...BASE, kind: "PESSOA_FISICA" })).toBe("IM 45678901");
    expect(resumoDoFiscal({ ...BASE, stateRegistration: null, municipalRegistration: null, cnaePrincipal: null })).toBe(SEM_DADOS);
  });

  it("CRM: a origem e o mês em que a empresa entrou no Connect", () => {
    expect(resumoDoCrm(BASE)).toBe("Indicação de cliente · criada em 03/2021");
    expect(resumoDoCrm({ ...BASE, source: null })).toBe("criada em 03/2021");
  });
});
