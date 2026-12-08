import { describe, expect, it } from "vitest";
import { erroDaAbaSped, lerAbaSped, perfilComOIcms, listaDaFalta, prontidaoDaAbaSped, resumoDaFalta, type ValoresDaAbaSped } from "./abaSped";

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

describe("quanto do cadastro do SPED está pronto (Notion 07/12, ponto 28)", () => {
  const vazio: ValoresDaAbaSped = {
    spedIndPerfil: "", stateRegistration: "", codMunicipioIbge: "", dominioBranchCode: "",
    contabilistaNome: "", contabilistaCpf: "", contabilistaCrc: "", icmsCodReceita: "", icmsDiaVencimento: "",
  };
  const completo: ValoresDaAbaSped = {
    ...vazio, spedIndPerfil: "A", stateRegistration: "9012345678", codMunicipioIbge: "4106902",
    contabilistaNome: "Contadora de Exemplo", contabilistaCpf: "000.000.001-91", contabilistaCrc: "012345O1PR",
    icmsCodReceita: "1015", icmsDiaVencimento: "12",
  };

  it("tudo preenchido: as três seções prontas", () => {
    const r = prontidaoDaAbaSped(completo, null);
    expect(r.prontas).toBe(3);
    expect(r.secoes.map((s) => s.falta)).toEqual([[], [], []]);
  });

  it("o código na Domínio não conta: o arquivo não o lê", () => {
    expect(prontidaoDaAbaSped({ ...completo, dominioBranchCode: "" }, null).prontas).toBe(3);
  });

  it("vazio, cada seção diz o que falta, na ordem do formulário", () => {
    const r = prontidaoDaAbaSped(vazio, null);
    expect(r.prontas).toBe(0);
    expect(r.secoes[0].falta).toEqual(["perfil", "inscrição estadual", "município (IBGE)"]);
    expect(r.secoes[1].falta).toEqual(["nome", "CPF", "CRC"]);
    expect(r.secoes[2].falta).toEqual(["código de receita", "dia de vencimento"]);
  });

  it("o responsável em branco vale pelo do escritório; pela metade, falta o resto", () => {
    const peloEscritorio = prontidaoDaAbaSped({ ...completo, contabilistaNome: "", contabilistaCpf: "", contabilistaCrc: "" }, "Contador do escritório");
    expect(peloEscritorio.secoes[1]).toMatchObject({ falta: [], peloEscritorio: true });
    const metade = prontidaoDaAbaSped({ ...completo, contabilistaCrc: "" }, "Contador do escritório");
    expect(metade.secoes[1].falta).toEqual(["CRC"]);
  });

  it("formato errado conta como falta: IBGE sem 7 dígitos, dia fora do mês", () => {
    const r = prontidaoDaAbaSped({ ...completo, codMunicipioIbge: "41069", icmsDiaVencimento: "32" }, null);
    expect(r.secoes[0].falta).toEqual(["município (IBGE)"]);
    expect(r.secoes[2].falta).toEqual(["dia de vencimento"]);
  });

  it("o resumo na linha é uma frase", () => {
    expect(resumoDaFalta([])).toBe("Pronto");
    expect(resumoDaFalta(["dia de vencimento"])).toBe("Falta o dia de vencimento");
    expect(resumoDaFalta(["perfil", "inscrição estadual", "município (IBGE)"])).toBe("Faltam 3 campos");
    expect(listaDaFalta([])).toBeNull();
    expect(listaDaFalta(["perfil", "inscrição estadual", "município (IBGE)"])).toBe("Falta preencher o perfil, a inscrição estadual e o município (IBGE).");
  });
});