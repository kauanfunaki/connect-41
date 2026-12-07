import { describe, expect, it } from "vitest";
import { gravarPapeis, lerPapeis, rotuloDoPapel, temOPapel } from "./papeis";
import { lerContato, lerVinculos } from "./formulario";

// Dados de exemplo, sem pessoa nem empresa de verdade.

function formulario(campos: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.set(k, v);
  return fd;
}

describe("papéis do contato", () => {
  it("lê na ordem da lista, sem repetir e sem o que não é papel", () => {
    expect(lerPapeis("recebe_guias,administrativo,xyz,administrativo")).toEqual(["administrativo", "recebe_guias"]);
    expect(lerPapeis("")).toEqual([]);
    expect(lerPapeis(null)).toEqual([]);
  });

  it("grava a volta da leitura", () => {
    expect(gravarPapeis(["financeiro", "socio", "financeiro", "inventado"])).toBe("financeiro,socio");
  });

  it("o filtro casa com o código inteiro", () => {
    expect(temOPapel("administrativo,rh", "rh")).toBe(true);
    expect(temOPapel("administrativo", "rh")).toBe(false);
  });

  it("rótulo de tela", () => {
    expect(rotuloDoPapel("recebe_guias")).toBe("Recebe guias");
  });
});

describe("formulário do contato", () => {
  const vinculo = JSON.stringify([{ companyId: "emp-1", roles: ["administrativo"], jobTitle: " Gerente " }]);

  it("lê o contato com as empresas", () => {
    const r = lerContato(formulario({ name: " Contato Exemplo ", email: "contato@exemplo.test", phone: "", notes: "", vinculos: vinculo }));
    expect(r).toEqual({
      contato: {
        name: "Contato Exemplo",
        email: "contato@exemplo.test",
        phone: null,
        notes: null,
        vinculos: [{ companyId: "emp-1", roles: "administrativo", jobTitle: "Gerente" }],
      },
    });
  });

  it("pede nome e ao menos uma empresa", () => {
    expect(lerContato(formulario({ name: "", vinculos: vinculo }))).toEqual({ erro: "Informe o nome do contato." });
    expect(lerContato(formulario({ name: "Contato Exemplo", vinculos: "[]" }))).toEqual({ erro: "Escolha ao menos uma empresa do contato." });
  });

  it("recusa e-mail sem @", () => {
    expect("erro" in lerContato(formulario({ name: "Contato Exemplo", email: "sem-arroba", vinculos: vinculo }))).toBe(true);
  });

  it("empresa repetida vale uma, a última; linha sem empresa sai; JSON quebrado é erro", () => {
    expect(
      lerVinculos(
        JSON.stringify([
          { companyId: "emp-1", roles: ["socio"] },
          { companyId: "", roles: ["rh"] },
          { companyId: "emp-1", roles: ["financeiro"], jobTitle: "" },
        ])
      )
    ).toEqual([{ companyId: "emp-1", roles: "financeiro", jobTitle: null }]);
    expect(lerVinculos("{")).toBeNull();
    expect(lerVinculos('{"a":1}')).toBeNull();
  });
});
