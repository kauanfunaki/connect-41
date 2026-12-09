import { describe, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { historicoComABusca, termosDaBusca } = await import("./base");
const { casaNaBusca } = await import("../exportacao/arquivos");

describe("busca no histórico (09/12/2026)", () => {
  test("cada palavra vira um termo, com os curingas do LIKE escapados", () => {
    expect(termosDaBusca("  pix   maria ")).toEqual(["pix", "maria"]);
    expect(termosDaBusca("%")).toEqual(["\\%"]);
    expect(termosDaBusca("a_b\\c")).toEqual(["a\\_b\\\\c"]);
    expect(termosDaBusca("")).toEqual([]);
    expect(historicoComABusca(null)).toEqual({});
    expect(historicoComABusca("pix maria")).toEqual({ AND: [{ historico: { contains: "pix" } }, { historico: { contains: "maria" } }] });
  });

  test("a exportação casa do mesmo jeito: palavras em qualquer ordem, sem acento, % como texto", () => {
    expect(casaNaBusca("PIX EMITIDO OUTRA IF MARIA SOUZA", "pix maria")).toBe(true);
    expect(casaNaBusca("PIX EMITIDO OUTRA IF MARIA SOUZA", "maria pix")).toBe(true);
    expect(casaNaBusca("TARIFA PACOTE", "%")).toBe(false);
    expect(casaNaBusca("Tarifa ação", "acao")).toBe(true);
  });
});
