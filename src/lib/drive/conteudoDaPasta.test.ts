import { describe, expect, it } from "vitest";
import { conteudoDasPastas, rotuloDaLista, rotuloDoConteudo } from "./tela";

describe("o que cada contagem dos Arquivos diz (MEL-1403)", () => {
  it("a pasta conta os arquivos dela e das de dentro, até o fim, e quantas pastas há dentro", () => {
    const pastas = [
      { id: "a", parentId: null },
      { id: "b", parentId: "a" },
      { id: "c", parentId: "b" },
      { id: "d", parentId: null },
    ];
    const r = conteudoDasPastas(["a", "d"], pastas, new Map([["a", 1], ["c", 5], ["fora", 9]]));
    expect(r.get("a")).toEqual({ arquivos: 6, pastas: 2 });
    expect(r.get("d")).toEqual({ arquivos: 0, pastas: 0 });
  });
  it("sempre diz se é arquivo ou pasta", () => {
    expect(rotuloDoConteudo({ arquivos: 1234, pastas: 4 })).toBe("1.234 arquivos em 4 pastas");
    expect(rotuloDoConteudo({ arquivos: 1, pastas: 0 })).toBe("1 arquivo");
    expect(rotuloDoConteudo({ arquivos: 0, pastas: 1 })).toBe("1 pasta, sem arquivos");
    expect(rotuloDoConteudo({ arquivos: 0, pastas: 0 })).toBe("Vazia");
    expect([rotuloDaLista(4, 12), rotuloDaLista(2, 0), rotuloDaLista(0, 1), rotuloDaLista(0, 0)]).toEqual(["4 pastas e 12 arquivos", "2 pastas", "1 arquivo", "Vazia"]);
  });
});
