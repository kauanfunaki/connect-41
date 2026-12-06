import { describe, expect, it } from "vitest";
import { chaveDaPessoa, papelDoHonorario, planejarCarga, type ContatoDeOrigem } from "./carga";

// Dados de exemplo, sem pessoa nem empresa de verdade.
const o = (p: Partial<ContatoDeOrigem>): ContatoDeOrigem => ({ companyId: "emp-1", nome: "Contato Exemplo", email: null, telefone: null, cargo: null, papel: "administrativo", ...p });

describe("carga dos contatos das empresas", () => {
  it("a mesma pessoa em duas empresas vira um contato com duas ligações; dois papéis na mesma empresa somam", () => {
    const plano = planejarCarga(
      [
        o({ email: "a@exemplo.test", papel: "administrativo" }),
        o({ email: "A@exemplo.test ", papel: "financeiro", telefone: "0000-0000" }),
        o({ companyId: "emp-2", email: "a@exemplo.test", papel: "responsavel_legal", cargo: "Sócio-administrador" }),
      ],
      []
    );
    expect(plano.novos).toEqual([
      {
        nome: "Contato Exemplo",
        email: "a@exemplo.test",
        telefone: "0000-0000",
        vinculos: [
          { companyId: "emp-1", roles: "administrativo,financeiro", jobTitle: null },
          { companyId: "emp-2", roles: "responsavel_legal", jobTitle: "Sócio-administrador" },
        ],
      },
    ]);
    expect(plano.ligacoes).toEqual([]);
  });

  it("nome igual com e-mail diferente são duas pessoas; nome vazio sai", () => {
    const plano = planejarCarga([o({ email: "a@exemplo.test" }), o({ email: "b@exemplo.test" }), o({ nome: "  " })], []);
    expect(plano.novos).toHaveLength(2);
  });

  it("rodar de novo não repete; papel novo numa empresa já ligada soma; empresa nova liga", () => {
    const existentes = [{ id: "c1", nome: "Contato Exemplo", email: null, empresas: [{ companyId: "emp-1", roles: "administrativo" }] }];
    const plano = planejarCarga([o({}), o({ papel: "financeiro" }), o({ companyId: "emp-2", papel: "socio" })], existentes);
    expect(plano.novos).toEqual([]);
    expect(plano.iguais).toBe(1);
    expect(plano.ligacoes).toEqual([
      { contactId: "c1", companyId: "emp-1", roles: "administrativo,financeiro", jobTitle: null, jaLigado: true },
      { contactId: "c1", companyId: "emp-2", roles: "socio", jobTitle: null, jaLigado: false },
    ]);
  });

  it("chave da pessoa ignora caixa e espaço sobrando", () => {
    expect(chaveDaPessoa("  Contato   Exemplo ", "X@Exemplo.test")).toBe(chaveDaPessoa("contato exemplo", "x@exemplo.test"));
  });

  it("papéis dos Honorários", () => {
    expect(papelDoHonorario("ADMINISTRATIVO")).toBe("administrativo");
    expect(papelDoHonorario("FINANCEIRO")).toBe("financeiro");
    expect(papelDoHonorario("OUTRO")).toBeNull();
  });
});
