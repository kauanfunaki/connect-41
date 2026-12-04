import { describe, expect, it } from "vitest";
import { hojeIso, somarDias } from "@/lib/datas/calendario";
import { CURIOSIDADES, curiosidadeDoDia, listasDosSetores, numeroDoDia, type ListaDeCuriosidades } from "./curiosidadesDoDia";

describe("listasDosSetores", () => {
  it("sem setor, só a geral", () => {
    expect(listasDosSetores([])).toEqual(["geral"]);
  });

  it("as listas dos setores, na ordem do catálogo, e a geral por último", () => {
    expect(listasDosSetores(["dp", "fiscal", "tech"])).toEqual(["fiscal", "dp", "geral"]);
  });

  it("DP antigo (dprh) e Financeiro caem nas listas de DP e BPO, sem repetir", () => {
    expect(listasDosSetores(["dprh", "dp", "financeiro", "bpo"])).toEqual(["dp", "bpo", "geral"]);
  });
});

describe("curiosidadeDoDia", () => {
  it("é a mesma para todos no mesmo dia, com os mesmos setores", () => {
    expect(curiosidadeDoDia("2026-12-01", ["fiscal"])).toBe(curiosidadeDoDia("2026-12-01", ["fiscal"]));
  });

  it("muda de um dia para o outro", () => {
    expect(curiosidadeDoDia("2026-12-02", [])).not.toBe(curiosidadeDoDia("2026-12-01", []));
  });

  it("troca à meia-noite de Brasília, não à de Greenwich", () => {
    // 02/12 às 02:59 UTC ainda é 01/12 em Brasília; às 03:00 UTC já é 02/12.
    expect(curiosidadeDoDia(hojeIso(new Date("2026-12-02T02:59:00Z")), [])).toBe(curiosidadeDoDia("2026-12-01", []));
    expect(curiosidadeDoDia(hojeIso(new Date("2026-12-02T03:00:00Z")), [])).toBe(curiosidadeDoDia("2026-12-02", []));
  });

  it("passa por todas as frases antes de repetir", () => {
    for (const setores of [[], ["dp"], ["fiscal", "contabil", "bpo", "societario", "recrutamento"]]) {
      const frases = listasDosSetores(setores).flatMap((l) => CURIOSIDADES[l]);
      const vistas = new Set(Array.from({ length: frases.length }, (_, i) => curiosidadeDoDia(somarDias("2026-01-01", i), setores)));
      expect(vistas.size).toBe(frases.length);
    }
  });

  it("quem tem setor recebe frase do setor ou da geral", () => {
    const possiveis = new Set([...CURIOSIDADES.dp, ...CURIOSIDADES.geral]);
    for (let i = 0; i < 40; i++) expect(possiveis.has(curiosidadeDoDia(somarDias("2026-12-01", i), ["dp"]))).toBe(true);
  });
});

describe("a lista", () => {
  const todas = (Object.keys(CURIOSIDADES) as ListaDeCuriosidades[]).flatMap((l) => CURIOSIDADES[l]);

  it("toda lista tem frase, e nenhuma se repete", () => {
    for (const l of Object.keys(CURIOSIDADES) as ListaDeCuriosidades[]) expect(CURIOSIDADES[l].length).toBeGreaterThan(0);
    expect(new Set(todas).size).toBe(todas.length);
  });

  it("frases curtas, terminadas em ponto, sem espaço sobrando", () => {
    for (const f of todas) {
      expect(f.length, f).toBeLessThanOrEqual(200);
      expect(f, f).toMatch(/[.!]$/);
      expect(f, f).toBe(f.trim());
    }
  });
});

describe("numeroDoDia", () => {
  it("conta os dias desde 01/01/1970", () => {
    expect(numeroDoDia("1970-01-01")).toBe(0);
    expect(numeroDoDia("1970-01-02")).toBe(1);
    expect(numeroDoDia("2026-12-02") - numeroDoDia("2026-12-01")).toBe(1);
  });
});
