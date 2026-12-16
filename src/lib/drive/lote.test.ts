import { describe, expect, it } from "vitest";
import { MAXIMO_NO_LOTE, fraseDoLote, lerIds, lerLoteFeito, lerNomes, marcarRepetidos, type LinhaDoLote } from "./lote";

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
