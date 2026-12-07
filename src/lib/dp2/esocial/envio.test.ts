import { describe, expect, it } from "vitest";
import { escolherLote, eventoAceito } from "./envio";

const ev = (tipo: string, situacao = "PRONTO", minuto = 0) => ({ id: `${tipo}-${minuto}`, tipo, idEvento: `ID-${tipo}-${minuto}`, xml: "<eSocial/>", situacao, createdAt: new Date(2026, 11, 7, 10, minuto) });

describe("escolherLote (funcionalidade-668)", () => {
  it("sem o S-1000 aceito, o lote leva só o S-1000", () => {
    const r = escolherLote([ev("S-1010", "PRONTO", 1), ev("S-1000", "PRONTO", 2), ev("S-1005", "PRONTO", 3)], "1", false);
    expect(r.ok && r.eventos.map((e) => e.tipo)).toEqual(["S-1000"]);
  });

  it("sem o S-1000 aceito nem pronto, recusa com o motivo", () => {
    const r = escolherLote([ev("S-2200")], "2", false);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toContain("S-1000");
  });

  it("com o S-1000 aceito, ordena as tabelas: estabelecimento e lotação antes das rubricas", () => {
    const r = escolherLote([ev("S-1010", "PRONTO", 1), ev("S-1020", "PRONTO", 2), ev("S-1005", "PRONTO", 3), ev("S-1010", "ACEITO", 0)], "1", true);
    expect(r.ok && r.eventos.map((e) => e.tipo)).toEqual(["S-1005", "S-1020", "S-1010"]);
  });

  it("só o grupo pedido e no máximo 50", () => {
    const muitos = Array.from({ length: 60 }, (_, i) => ev("S-2200", "PRONTO", i));
    const r = escolherLote([...muitos, ev("S-1200")], "2", true);
    expect(r.ok && r.eventos.length).toBe(50);
    expect(r.ok && r.eventos.every((e) => e.tipo === "S-2200")).toBe(true);
  });

  it("grupo sem pronto recusa", () => {
    expect(escolherLote([ev("S-1200", "ENVIADO")], "3", true).ok).toBe(false);
  });
});

describe("escolherLote: S-1210 depois dos S-1200 (funcionalidade-769, 989)", () => {
  it("segura o S-1210 e o S-1299 enquanto há S-1200 pronto", () => {
    const r = escolherLote([ev("S-1200", "PRONTO", 1), ev("S-1210", "PRONTO", 2), ev("S-1299", "PRONTO", 3)], "3", true);
    expect(r.ok && r.eventos.map((e) => e.tipo)).toEqual(["S-1200"]);
  });
  it("manda o S-1210 e o S-1299 quando os S-1200 já foram", () => {
    const r = escolherLote([ev("S-1200", "ACEITO", 1), ev("S-1210", "PRONTO", 2), ev("S-1299", "PRONTO", 3)], "3", true);
    expect(r.ok && r.eventos.map((e) => e.tipo)).toEqual(["S-1210", "S-1299"]);
  });
  it("espera o S-3000 dos não periódicos", () => {
    const r = escolherLote([ev("S-3000", "ENVIADO", 0), ev("S-1200", "PRONTO", 1)], "3", true);
    expect(r.ok).toBe(false);
  });
});

describe("eventoAceito", () => {
  it("201 e 202 com recibo são aceitos; sem recibo ou outro código, não", () => {
    const base = { id: "X", descResposta: "", ocorrencias: [] };
    expect(eventoAceito({ ...base, cdResposta: 201, nrRecibo: "1.1.1" })).toBe(true);
    expect(eventoAceito({ ...base, cdResposta: 202, nrRecibo: "1.1.1" })).toBe(true);
    expect(eventoAceito({ ...base, cdResposta: 201, nrRecibo: null })).toBe(false);
    expect(eventoAceito({ ...base, cdResposta: 401, nrRecibo: null })).toBe(false);
  });
});
