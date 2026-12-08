import { describe, expect, it } from "vitest";
import { abaDosDocumentos, abasVisiveisDosDocumentos, enderecoNaAba, hrefDaAbaDosDocumentos } from "./abasDosDocumentos";

describe("as abas de Documentos (MEL-1132, decisão 2 A)", () => {
  it("aparecem na ordem da tela, só as dos módulos que a pessoa abre", () => {
    expect(abasVisiveisDosDocumentos({ fiscal_documentos: true, fiscal_acervo: true, fiscal_classificacao: true })).toEqual(["nfe", "cte", "nfse", "contratos", "recusados", "chaves"]);
    expect(abasVisiveisDosDocumentos({ fiscal_acervo: true })).toEqual(["nfse"]);
    expect(abasVisiveisDosDocumentos({ fiscal_documentos: true, fiscal_classificacao: false })).toEqual(["nfe", "cte", "recusados", "chaves"]);
    expect(abasVisiveisDosDocumentos({})).toEqual([]);
  });

  it("a aba pedida que a pessoa não vê abre a primeira que ela vê; o nome antigo da primeira continua valendo", () => {
    expect(abaDosDocumentos("chaves", ["nfe", "chaves"])).toBe("chaves");
    expect(abaDosDocumentos("documentos", ["nfe", "chaves"])).toBe("nfe");
    expect(abaDosDocumentos("contratos", ["nfe", "recusados"])).toBe("nfe");
    expect(abaDosDocumentos(undefined, ["nfse"])).toBe("nfse");
    expect(abaDosDocumentos("nfe", [])).toBeNull();
  });

  it("o link da aba leva a empresa, a raiz e o mês, e nada dos filtros", () => {
    expect(hrefDaAbaDosDocumentos("nfe")).toBe("/documentos-fiscais");
    expect(hrefDaAbaDosDocumentos("nfse", { empresa: "e1", raiz: "12345678", competencia: "2026-11" })).toBe("/documentos-fiscais?aba=nfse&empresa=e1&raiz=12345678&competencia=2026-11");
    // A competência do ano inteiro e a raiz que não é raiz ficam de fora.
    expect(hrefDaAbaDosDocumentos("contratos", { empresa: "e1", raiz: "123", competencia: "2026" })).toBe("/documentos-fiscais?aba=contratos&empresa=e1");
  });

  it("os endereços antigos levam à aba com os parâmetros de antes", () => {
    // /sped-fiscal/nfse: a aba interna vira a seção.
    expect(enderecoNaAba("nfse", { aba: "notas", raiz: "12345678", competencia: "2026-10", pagina: "2" }, { aba: "secao" }))
      .toBe("/documentos-fiscais?aba=nfse&secao=notas&raiz=12345678&competencia=2026-10&pagina=2");
    // /sped-fiscal/classificacao?vista=apoio: a vista sai.
    expect(enderecoNaAba("contratos", { vista: "apoio", empresa: "e1", competencia: "2026-10", categoria: "aluguel" }, { vista: null }))
      .toBe("/documentos-fiscais?aba=contratos&empresa=e1&competencia=2026-10&categoria=aluguel");
    // /documentos-fiscais/recusados: um `aba` solto não troca a aba de destino.
    expect(enderecoNaAba("recusados", { aba: "x", q: ["um", "dois"] })).toBe("/documentos-fiscais?aba=recusados&q=um");
    // /documentos-fiscais/cte (07/12/2026): a raiz, a janela da rota e o cursor seguem.
    expect(enderecoNaAba("cte", { raiz: "12345678", de: "2026-12-01", ate: "2026-12-07", cursor: "abc" }))
      .toBe("/documentos-fiscais?aba=cte&raiz=12345678&de=2026-12-01&ate=2026-12-07&cursor=abc");
  });
});
