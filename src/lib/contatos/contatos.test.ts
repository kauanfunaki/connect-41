import { describe, expect, it } from "vitest";
import { PAPEIS_DO_CONTATO, corDoPapel, gravarPapeis, lerPapeis, rotuloDoPapel, temOPapel } from "./papeis";
import { CONTATOS_POR_CADASTRO, lerContato, lerContatosDaEmpresa, lerVinculos } from "./formulario";
import { OUTRO_CARGO, cargoDoFormulario, cargoNoFormulario } from "./cargos";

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

  it("a cor do ponto é a da área de uso, e o Outro fica cinza", () => {
    expect(corDoPapel("financeiro")).toBe("var(--c41-grupo-financeiro)");
    expect(corDoPapel("socio")).toBe("var(--c41-grupo-pessoas)");
    expect(corDoPapel("outro")).toBe("var(--c41-fg-muted)");
    for (const p of PAPEIS_DO_CONTATO) expect(corDoPapel(p.codigo)).toMatch(/^var\(--c41-/);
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

// Notion 07/12/2026, ponto 7.
describe("e-mail e telefone no servidor", () => {
  const vinculo = JSON.stringify([{ companyId: "emp-1", roles: [] }]);

  it("recusa e-mail sem ponto no domínio e telefone com letra ou curto", () => {
    expect(lerContato(formulario({ name: "Contato Exemplo", email: "contato@exemplo", vinculos: vinculo }))).toEqual({
      erro: "Confira o e-mail: use o formato nome@empresa.com.br.",
    });
    expect("erro" in lerContato(formulario({ name: "Contato Exemplo", phone: "ramal 12", vinculos: vinculo }))).toBe(true);
    expect("erro" in lerContato(formulario({ name: "Contato Exemplo", phone: "3333-2222", vinculos: vinculo }))).toBe(true);
  });

  it("grava o telefone com a máscara", () => {
    const r = lerContato(formulario({ name: "Contato Exemplo", phone: "41 99999 8888", vinculos: vinculo }));
    expect("contato" in r && r.contato.phone).toBe("(41) 99999-8888");
  });
});

describe("cargo na empresa", () => {
  it("o cargo da lista volta como opção; o livre, como Outro", () => {
    expect(cargoNoFormulario("Gerente")).toEqual({ escolha: "Gerente", outro: "" });
    expect(cargoNoFormulario("Gerente de compras")).toEqual({ escolha: OUTRO_CARGO, outro: "Gerente de compras" });
    expect(cargoNoFormulario(null)).toEqual({ escolha: "", outro: "" });
  });

  it("e a volta", () => {
    expect(cargoDoFormulario("Analista", "")).toBe("Analista");
    expect(cargoDoFormulario(OUTRO_CARGO, " Comprador ")).toBe("Comprador");
    expect(cargoDoFormulario("", "")).toBe("");
  });
});

describe("contatos do cadastro da empresa", () => {
  it("lê os contatos; linha toda vazia sai", () => {
    const r = lerContatosDaEmpresa(
      JSON.stringify([
        { name: " Contato Um ", email: "um@exemplo.test", phone: "4133332222", roles: ["financeiro", "x"], jobTitle: "Gerente" },
        { name: "", email: "", phone: "", roles: [], jobTitle: "" },
        { name: "Contato Dois", email: "", phone: "", roles: [], jobTitle: "" },
      ])
    );
    expect(r).toEqual({
      contatos: [
        { name: "Contato Um", email: "um@exemplo.test", phone: "(41) 3333-2222", roles: "financeiro", jobTitle: "Gerente" },
        { name: "Contato Dois", email: null, phone: null, roles: "", jobTitle: null },
      ],
    });
  });

  it("linha com algo e sem nome é erro; e-mail errado diz de quem", () => {
    expect(lerContatosDaEmpresa(JSON.stringify([{ name: "", email: "um@exemplo.test" }]))).toEqual({ erro: "Informe o nome do contato 1." });
    expect(lerContatosDaEmpresa(JSON.stringify([{ name: "Contato Um", email: "errado" }]))).toEqual({
      erro: "Confira o e-mail de Contato Um: use o formato nome@empresa.com.br.",
    });
  });

  it("vazio, JSON quebrado e teto", () => {
    expect(lerContatosDaEmpresa("")).toEqual({ contatos: [] });
    expect("erro" in lerContatosDaEmpresa("{")).toBe(true);
    const muitos = Array.from({ length: CONTATOS_POR_CADASTRO + 1 }, (_, i) => ({ name: `Contato ${i}` }));
    expect("erro" in lerContatosDaEmpresa(JSON.stringify(muitos))).toBe(true);
  });
});
