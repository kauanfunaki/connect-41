import { describe, expect, it } from "vitest";
import { erroDaAbaSped, lerAbaSped, perfilComOIcms } from "./abaSped";

function form(campos: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}

describe("aba SPED da ficha da empresa", () => {
  it("lê só o que veio no formulário, normalizado como no cadastro", () => {
    const lido = lerAbaSped(form({ spedIndPerfil: "a", codMunicipioIbge: "41.069-02", dominioBranchCode: " 11301 ", stateRegistration: "" }));
    expect(lido.cadastro).toEqual({ spedIndPerfil: "A", codMunicipioIbge: "4106902", dominioBranchCode: "11301", stateRegistration: null });
    expect(lido.perfil).toBeNull();
  });

  it("o contabilista vai inteiro, mesmo com um campo só", () => {
    expect(lerAbaSped(form({ contabilistaNome: "Contador Exemplo" })).cadastro).toEqual({ contabilistaNome: "Contador Exemplo", contabilistaCpf: null, contabilistaCrc: null });
  });

  it("o código de receita e o vencimento do ICMS são do perfil guardado no SPED", () => {
    const lido = lerAbaSped(form({ icmsCodReceita: "046-2", icmsDiaVencimento: "" }));
    expect(lido).toEqual({ cadastro: null, perfil: { icmsCodReceita: "046-2", icmsDiaVencimento: "" } });
    expect(lerAbaSped(form({}))).toEqual({ cadastro: null, perfil: null });
  });

  it.each([
    [{ spedIndPerfil: "D" }, "O perfil é A, B ou C."],
    [{ codMunicipioIbge: "123" }, "O código IBGE do município tem 7 dígitos."],
    [{ dominioBranchCode: "113-01" }, "O código na Domínio é só número (ex.: 11301)."],
    [{ contabilistaCpf: "111.111.111-11" }, "CPF do contabilista inválido."],
    [{ icmsDiaVencimento: "32" }, "Dia do vencimento do ICMS: de 1 a 31."],
    [{ icmsCodReceita: "12345678901" }, "Código de receita do ICMS com mais de 10 caracteres."],
  ])("recusa %o", (campos, erro) => {
    expect(erroDaAbaSped(lerAbaSped(form(campos)))).toBe(erro);
  });

  it("aceita tudo vazio e o que vem no formato", () => {
    expect(erroDaAbaSped(lerAbaSped(form({ spedIndPerfil: "", codMunicipioIbge: "", dominioBranchCode: "", icmsCodReceita: "", icmsDiaVencimento: "" })))).toBeNull();
    expect(erroDaAbaSped(lerAbaSped(form({ spedIndPerfil: "B", codMunicipioIbge: "3550308", dominioBranchCode: "11301", icmsCodReceita: "046-2", icmsDiaVencimento: "20" })))).toBeNull();
  });

  it("grava o ICMS no perfil sem perder as obrigações", () => {
    expect(perfilComOIcms({ obrigacoes: ["icms_ipi"], icmsCodReceita: "1" }, { icmsCodReceita: "046-2", icmsDiaVencimento: "20" }))
      .toEqual({ obrigacoes: ["icms_ipi"], icmsCodReceita: "046-2", icmsDiaVencimento: "20" });
    expect(perfilComOIcms(null, { icmsCodReceita: "", icmsDiaVencimento: "" })).toEqual({ obrigacoes: [], icmsCodReceita: "", icmsDiaVencimento: "" });
  });
});
