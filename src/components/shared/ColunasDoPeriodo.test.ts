import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ColunasDoPeriodo, escalaDoEixo, janelaDeMeses, type MesDoPeriodo } from "./ColunasDoPeriodo";

describe("janelaDeMeses", () => {
  it("completa até 6 meses para trás e preenche os buracos", () => {
    expect(janelaDeMeses(["2026-11", "2026-10"])).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(janelaDeMeses(["2025-12", "2026-02"], 2)).toEqual(["2025-12", "2026-01", "2026-02"]);
  });
  it("com 12 meses, não acrescenta nada", () => {
    const doze = ["2025-12", ...Array.from({ length: 11 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`)];
    expect(janelaDeMeses(doze)).toEqual(doze);
  });
  it("sem meses, vazia", () => expect(janelaDeMeses([])).toEqual([]));
});

describe("escalaDoEixo", () => {
  it("passos redondos que cobrem o maior valor", () => {
    expect(escalaDoEixo(24377)).toEqual([0, 10000, 20000, 30000]);
    expect(escalaDoEixo(7)).toEqual([0, 2.5, 5, 7.5]);
    expect(escalaDoEixo(1)).toEqual([0, 0.5, 1]);
  });
});

const mes = (i: number, valor: number | null): MesDoPeriodo => ({ chave: `m${i}`, mes: `m${i}`, ano: i < 1 ? 2025 : 2026, valor, vazio: "sem folha fechada" });

describe("ColunasDoPeriodo", () => {
  const html = (meses: MesDoPeriodo[]) =>
    renderToStaticMarkup(React.createElement(ColunasDoPeriodo, { titulo: "Custo", descricao: "d", eixoVertical: "Custo do mês (R$)", meses, formatarCurto: (v: number) => `v${v}` }));

  it("nomeia os eixos e mostra a vaga do mês sem valor", () => {
    const h = html([mes(1, null), mes(2, 10), mes(3, 20)]);
    expect(h).toContain("Custo do mês (R$)");
    expect(h).toContain("Competência (mês da folha)");
    expect(h).toContain("sem folha fechada");
  });

  it("com mais de 6 meses, escreve só o último e o maior", () => {
    const valores = [5, 30, 6, 7, 8, 9, 10, 11];
    const h = html(valores.map((v, i) => mes(i + 1, v)));
    expect(h).toContain(">v11<"); // o último
    expect(h).not.toContain(">v9<");
    expect(h).not.toContain(">v5<");
  });

  it("marca a virada do ano com o ano embaixo", () => {
    const h = html([mes(0, 1), mes(1, 2)]);
    expect(h).toContain("2025");
    expect(h).toContain("2026");
  });
});
