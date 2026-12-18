import { describe, expect, it } from "vitest";
import { MAXIMO_NO_LOTE, contarItensDoLote, fraseDoLote, lerIds, lerLoteFeito, lerNomes, lerOrigens, lerSelecao, marcarRepetidos, pastaQueLeva, quantosNoLote, type LinhaDoLote } from "./lote";

const linha = (id: string, nomeAntes: string, nomeDepois: string | null = null, motivo: string | null = null): LinhaDoLote => ({ arquivoId: id, nomeAntes, nomeDepois, motivo });

describe("marcarRepetidos", () => {
  it("ao mover, fica quem tem o nome repetido no destino, sem olhar caixa nem acento", () => {
    const r = marcarRepetidos([linha("1", "Balanço.pdf"), linha("2", "Guia.pdf")], ["balanco.PDF"], "na pasta de destino");
    expect(r.map((l) => l.motivo)).toEqual(["Já existe “Balanço.pdf” na pasta de destino.", null]);
  });

  it("ao renomear, o segundo com o mesmo nome fica; quem já tinha motivo não ocupa o nome", () => {
    const r = marcarRepetidos([linha("0", "x", "NF 1.pdf", "Sem texto"), linha("1", "a", "NF 1.pdf"), linha("2", "b", "NF 1.pdf")], [], "nesta pasta");
    expect(r.map((l) => l.motivo)).toEqual(["Sem texto", null, "Já existe “NF 1.pdf” nesta pasta."]);
  });

  it("ao mover, dois com o mesmo nome na origem vão os dois: já conviviam", () => {
    expect(marcarRepetidos([linha("1", "a.pdf"), linha("2", "a.pdf")], [], "").every((l) => l.motivo === null)).toBe(true);
  });
});

describe("o que volta da tela", () => {
  it("os ids: de 1 a uma página, sem repetir", () => {
    expect(lerIds(["a", "b", "a"])).toEqual(["a", "b"]);
    expect(lerIds([])).toBeNull();
    expect(lerIds("a")).toBeNull();
    expect(lerIds([{ contains: "" }])).toBeNull();
    expect(lerIds(Array.from({ length: MAXIMO_NO_LOTE + 1 }, (_, i) => String(i)))).toBeNull();
  });

  it("os nomes e o lote a desfazer", () => {
    expect(lerNomes([{ id: "1", antes: "a", depois: "b" }])).toEqual([{ id: "1", antes: "a", depois: "b" }]);
    expect(lerNomes([{ id: "1", antes: "a", depois: "b" }, { id: "1", antes: "a", depois: "c" }])).toBeNull();
    expect(lerNomes([null])).toBeNull();
    expect(lerLoteFeito({ tipo: "mover", pastaId: "p", ids: ["1"] })).toBeNull();
    expect(lerLoteFeito({ tipo: "lixeira", pastaId: "p", em: "ontem", ids: ["1"] })).toBeNull();
    expect(lerLoteFeito({ tipo: "lixeira", pastaId: "p", em: "2026-12-16T20:00:00.123Z", ids: ["1"] })).not.toBeNull();
    expect(lerLoteFeito(null)).toBeNull();
  });
});

describe("fraseDoLote", () => {
  it("no singular e no plural", () => {
    expect(fraseDoLote({ tipo: "mover", pastaId: "p", destinoId: "d", ids: ["1", "2"] }, "Fiscal › 2026")).toBe("2 arquivos movidos para “Fiscal › 2026”.");
    expect(fraseDoLote({ tipo: "renomear", pastaId: "p", nomes: [{ id: "1", antes: "a", depois: "b" }] }, null)).toBe("1 arquivo renomeado.");
    expect(fraseDoLote({ tipo: "lixeira", pastaId: "p", em: "", ids: ["1"] }, null)).toBe("1 arquivo na lixeira.");
  });
});

// A setinha ▸ (18/12/2026, MEL-1477, E1): itens de pastas diferentes no mesmo lote.
describe("o lote de pastas diferentes", () => {
  it("as origens só dos ids do lote, cada uma com texto", () => {
    expect(lerOrigens(undefined, ["1"])).toEqual({});
    expect(lerOrigens({ "1": "p2" }, ["1"])).toEqual({ "1": "p2" });
    expect(lerOrigens({ "9": "p2" }, ["1"])).toBeNull();
    expect(lerOrigens({ "1": 3 }, ["1"])).toBeNull();
    expect(lerOrigens(["p2"], ["1"])).toBeNull();
    expect(lerLoteFeito({ tipo: "mover", pastaId: "p", destinoId: "d", ids: ["1"], origens: { "1": "sub" } })).toMatchObject({ origens: { "1": "sub" } });
    expect(lerLoteFeito({ tipo: "mover", pastaId: "p", destinoId: "d", ids: ["1"], origens: { "2": "sub" } })).toBeNull();
  });

  it("a pasta marcada que leva o item junto, parando na pasta aberta", () => {
    const pai = (id: string) => ({ "12": "2026", "2026": "fiscal", fiscal: null })[id] ?? null;
    expect(pastaQueLeva("12", new Set(["2026"]), pai, "fiscal")).toBe("2026");
    expect(pastaQueLeva("12", new Set(["12"]), pai, "fiscal")).toBe("12");
    expect(pastaQueLeva("12", new Set(["fiscal"]), pai, "fiscal")).toBeNull();
    expect(pastaQueLeva("2026", new Set(), pai, "fiscal")).toBeNull();
  });
});

// As pastas no lote (18/12/2026, MEL-1476, F1): mover e baixar.
describe("o lote com pastas", () => {
  it("a seleção aceita só pastas, só arquivos ou os dois, mas não nada", () => {
    expect(lerSelecao([], ["p1"])).toEqual({ arquivos: [], pastas: ["p1"] });
    expect(lerSelecao(["a1", "a1"], undefined)).toEqual({ arquivos: ["a1"], pastas: [] });
    expect(lerSelecao([], [])).toBeNull();
    expect(lerSelecao("a1", [])).toBeNull();
  });
  it("o lote movido com pastas volta da tela inteiro", () => {
    expect(lerLoteFeito({ tipo: "mover", pastaId: "p", destinoId: "d", ids: [], pastas: ["x"] })).toEqual({ tipo: "mover", pastaId: "p", destinoId: "d", ids: [], pastas: ["x"] });
    expect(lerLoteFeito({ tipo: "mover", pastaId: "p", destinoId: "d", ids: [] })).toBeNull();
  });
  it("conta e diz pastas e arquivos", () => {
    expect(contarItensDoLote(2, 3)).toBe("2 pastas e 3 arquivos");
    expect(contarItensDoLote(1, 0)).toBe("1 pasta");
    expect(quantosNoLote({ tipo: "mover", pastaId: "p", destinoId: "d", ids: ["1"], pastas: ["x", "y"] })).toBe(3);
    expect(fraseDoLote({ tipo: "mover", pastaId: "p", destinoId: "d", ids: [], pastas: ["x"] }, "Fiscal")).toBe("1 pasta movida para “Fiscal”.");
    expect(fraseDoLote({ tipo: "mover", pastaId: "p", destinoId: "d", ids: ["1"], pastas: ["x", "y"] }, null)).toBe("2 pastas e 1 arquivo movidos.");
  });
});
