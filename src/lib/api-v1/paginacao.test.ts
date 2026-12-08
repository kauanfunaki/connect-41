import { describe, expect, it } from "vitest";
import { codificarCursor, decodificarCursor, lerInstante, lerPaginacao, montarPagina, ondeDaPagina } from "./paginacao";

// A paginação por cursor da chave do escritório (07/12/2026, FUN-1161).

describe("paginação por cursor", () => {
  it("o cursor vai e volta, e o adulterado não vale", () => {
    const p = { updatedAt: new Date("2026-12-01T10:00:00.123Z"), id: "abc" };
    expect(decodificarCursor(codificarCursor(p))).toEqual(p);
    expect(decodificarCursor("nada")).toBeNull();
    expect(decodificarCursor(Buffer.from(JSON.stringify(["x", "y"])).toString("base64url"))).toBeNull();
  });

  it("updated_since com fuso; só a data é 00:00 de Brasília; sem fuso não vale", () => {
    expect(lerInstante("2026-12-01T00:00:00-03:00")).toEqual(new Date("2026-12-01T03:00:00Z"));
    expect(lerInstante("2026-12-01T10:00Z")).toEqual(new Date("2026-12-01T10:00:00Z"));
    expect(lerInstante("2026-12-01")).toEqual(new Date("2026-12-01T03:00:00Z"));
    expect(lerInstante("2026-12-01T10:00:00")).toBeNull();
    expect(lerInstante("ontem")).toBeNull();
  });

  it("o padrão é 50, e o where junta o updated_since e o depois do cursor", () => {
    expect(lerPaginacao({})).toEqual({ limite: 50, apos: null, desde: null });
    const apos = { updatedAt: new Date("2026-12-01T10:00:00Z"), id: "x" };
    const p = lerPaginacao({ limit: 10, cursor: codificarCursor(apos), updated_since: "2026-12-01" });
    expect(ondeDaPagina(p)).toEqual([
      { updatedAt: { gte: new Date("2026-12-01T03:00:00Z") } },
      { OR: [{ updatedAt: { gt: apos.updatedAt } }, { updatedAt: apos.updatedAt, id: { gt: "x" } }] },
    ]);
    expect(() => lerPaginacao({ cursor: "!!" })).toThrow(/cursor/);
  });

  it("a última página vem sem next_cursor", () => {
    const linhas = [1, 2].map((n) => ({ id: `i${n}`, updatedAt: new Date(n * 1000) }));
    expect(montarPagina(linhas, 2, (l) => l.id)).toEqual({ data: ["i1", "i2"], next_cursor: null });
    expect(montarPagina(linhas, 1, (l) => l.id).next_cursor).toBe(codificarCursor(linhas[0]));
  });
});
