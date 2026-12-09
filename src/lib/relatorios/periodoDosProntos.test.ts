import { describe, expect, it } from "vitest";
import { atalhosDaPilulaDePeriodo, atalhosDeMesesEmDias } from "@/lib/datas/calendario";
import {
  lerPeriodoEmDias,
  lerPeriodoOpcional,
  mesesInteiros,
  noPeriodo,
  periodoDoAtalho,
  periodoDoRelatorioPorExtenso,
  periodoNoArquivo,
  pontaDoPeriodo,
  porNoEndereco,
} from "./periodoDosProntos";

// O período dos relatórios prontos por dia, com o endereço antigo por mês
// (09/12/2026, MEL-1291, retorno do BPO no CHA-21).

const HOJE = "2026-12-09";

describe("o período no endereço", () => {
  it("por dia: as duas datas como vieram", () => {
    expect(lerPeriodoOpcional({ de: "2026-11-10", ate: "2026-11-20" })).toEqual({ de: "2026-11-10", ate: "2026-11-20" });
    expect(lerPeriodoOpcional({ de: "2026-02-28", ate: "2026-02-28" })).toEqual({ de: "2026-02-28", ate: "2026-02-28" });
  });

  it("compatível com o endereço antigo por mês: o mês inteiro, do dia 1 ao último", () => {
    expect(lerPeriodoOpcional({ de: "2026-11", ate: "2026-11" })).toEqual({ de: "2026-11-01", ate: "2026-11-30" });
    expect(lerPeriodoOpcional({ de: "2026-01", ate: "2026-02" })).toEqual({ de: "2026-01-01", ate: "2026-02-28" });
    expect(lerPeriodoOpcional({ de: "2028-02", ate: "2028-02" })).toEqual({ de: "2028-02-01", ate: "2028-02-29" });
    // Só uma ponta, como os links de antes ("de" sozinho era o mês).
    expect(lerPeriodoOpcional({ de: "2025-05" })).toEqual({ de: "2025-05-01", ate: "2025-05-31" });
    expect(lerPeriodoOpcional({ ate: "2024-02" })).toEqual({ de: "2024-02-01", ate: "2024-02-29" });
  });

  it("o ano inteiro (o 'Ano inteiro' da competência) e o mês misturado com o dia", () => {
    expect(lerPeriodoOpcional({ de: "2025" })).toEqual({ de: "2025-01-01", ate: "2025-12-31" });
    expect(lerPeriodoOpcional({ de: "2026-03", ate: "2026-03-15" })).toEqual({ de: "2026-03-01", ate: "2026-03-15" });
  });

  it("uma ponta só por dia vale só aquele dia; invertido troca de lugar", () => {
    expect(lerPeriodoOpcional({ de: "2026-11-10" })).toEqual({ de: "2026-11-10", ate: "2026-11-10" });
    expect(lerPeriodoOpcional({ de: "2026-11-20", ate: "2026-11-10" })).toEqual({ de: "2026-11-10", ate: "2026-11-20" });
    // Meses invertidos: o mês de trás inteiro.
    expect(lerPeriodoOpcional({ de: "2026-11", ate: "2026-03" })).toEqual({ de: "2026-03-01", ate: "2026-11-30" });
  });

  it("o que não é data some, e sem nada vale o padrão da tela", () => {
    expect(lerPeriodoOpcional({})).toBeNull();
    expect(lerPeriodoOpcional({ de: "2026-13", ate: "ontem" })).toBeNull();
    expect(lerPeriodoOpcional({ de: "2026-02-30" })).toBeNull();
    expect(pontaDoPeriodo("<script>", "inicio")).toBeNull();
    const padrao = periodoDoAtalho("Mês passado", HOJE);
    expect(padrao).toEqual({ de: "2026-11-01", ate: "2026-11-30" });
    expect(lerPeriodoEmDias({}, padrao)).toBe(padrao);
    expect(lerPeriodoEmDias({ de: "2026-12-01", ate: "2026-12-05" }, padrao)).toEqual({ de: "2026-12-01", ate: "2026-12-05" });
  });

  it("de volta ao endereço, sempre em dia", () => {
    expect(porNoEndereco(new URLSearchParams({ empresa: "e1" }), { de: "2026-11-01", ate: "2026-11-30" }).toString()).toBe("empresa=e1&de=2026-11-01&ate=2026-11-30");
    expect(porNoEndereco(new URLSearchParams(), null).toString()).toBe("");
  });

  it("o dia no período, com as duas pontas inclusas", () => {
    const p = { de: "2026-11-10", ate: "2026-11-20" };
    expect(noPeriodo("2026-11-10", p)).toBe(true);
    expect(noPeriodo("2026-11-20", p)).toBe(true);
    expect(noPeriodo("2026-11-21", p)).toBe(false);
    expect(noPeriodo(null, p)).toBe(false);
  });
});

describe("o período escrito", () => {
  it("meses inteiros como competência; o resto em dias", () => {
    expect(mesesInteiros({ de: "2026-11-01", ate: "2026-11-30" })).toEqual({ de: "2026-11", ate: "2026-11" });
    expect(mesesInteiros({ de: "2026-11-02", ate: "2026-11-30" })).toBeNull();
    expect(periodoDoRelatorioPorExtenso({ de: "2026-11-01", ate: "2026-11-30" })).toBe("Nov/26");
    expect(periodoDoRelatorioPorExtenso({ de: "2026-10-01", ate: "2026-11-30" })).toBe("Out/26 a Nov/26");
    expect(periodoDoRelatorioPorExtenso({ de: "2026-11-10", ate: "2026-11-20" })).toBe("10/11/2026 a 20/11/2026");
    expect(periodoDoRelatorioPorExtenso({ de: "2026-11-10", ate: "2026-11-10" })).toBe("10/11/2026");
    expect(periodoDoRelatorioPorExtenso(null)).toBe("Qualquer data");
  });

  it("no nome do arquivo", () => {
    expect(periodoNoArquivo({ de: "2026-11-01", ate: "2026-11-30" })).toBe("2026-11");
    expect(periodoNoArquivo({ de: "2026-01-01", ate: "2026-12-31" })).toBe("2026");
    expect(periodoNoArquivo({ de: "2026-10-01", ate: "2026-11-30" })).toBe("2026-10-a-2026-11");
    expect(periodoNoArquivo({ de: "2026-11-10", ate: "2026-11-20" })).toBe("2026-11-10-a-2026-11-20");
    expect(periodoNoArquivo(null)).toBe("todas-as-datas");
  });
});

describe("os atalhos de mês e ano na pílula de Período", () => {
  it("em dias, do primeiro dia do primeiro mês ao último do último", () => {
    const a = Object.fromEntries(atalhosDeMesesEmDias(HOJE).map((x) => [x.rotulo, [x.de, x.ate]]));
    expect(a["Este mês"]).toEqual(["2026-12-01", "2026-12-31"]);
    expect(a["Mês passado"]).toEqual(["2026-11-01", "2026-11-30"]);
    expect(a["Últimos 3 meses"]).toEqual(["2026-10-01", "2026-12-31"]);
    expect(a["Últimos 12 meses"]).toEqual(["2026-01-01", "2026-12-31"]);
    expect(a["Este ano"]).toEqual(["2026-01-01", "2026-12-31"]);
    expect(a["Ano passado"]).toEqual(["2025-01-01", "2025-12-31"]);
    // Virada do ano: o mês passado é dezembro do ano anterior.
    expect(atalhosDeMesesEmDias("2027-01-15").find((x) => x.rotulo === "Mês passado")).toMatchObject({ de: "2026-12-01", ate: "2026-12-31" });
  });

  it("com os de dia, sem repetir o mês", () => {
    expect(atalhosDaPilulaDePeriodo(HOJE).map((a) => a.rotulo)).toEqual(["Hoje", "Últimos 7 dias", "Últimos 30 dias", "Este mês", "Mês passado"]);
    expect(atalhosDaPilulaDePeriodo(HOJE, true).map((a) => a.rotulo)).toEqual([
      "Hoje",
      "Últimos 7 dias",
      "Últimos 30 dias",
      "Este mês",
      "Mês passado",
      "Últimos 3 meses",
      "Este ano",
      "Últimos 12 meses",
      "Ano passado",
    ]);
  });
});
