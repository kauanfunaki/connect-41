import { describe, expect, it } from "vitest";
import { competenciaDaUrl, nomeDaEtapa, pedidosPorEtapa, tipoDaUrl, totaisDasNotas } from "./vendasECompras";

// Vendas e notas e Compras do BPO (06/12/2026, MEL-1150).
describe("totaisDasNotas", () => {
  it("por situação, e por tipo só nas autorizadas", () => {
    const t = totaisDasNotas([
      { tipo: "NFE", situacao: "AUTORIZADA", n: 10, centavos: 100_000 },
      { tipo: "NFSE", situacao: "AUTORIZADA", n: 4, centavos: 20_000 },
      { tipo: "NFE", situacao: "CANCELADA", n: 2, centavos: 5_000 },
    ]);
    expect(t.autorizadas).toEqual({ n: 14, centavos: 120_000 });
    expect(t.canceladas).toEqual({ n: 2, centavos: 5_000 });
    expect(t.porTipo.NFE).toEqual({ n: 10, centavos: 100_000 });
    expect(t.porTipo.NFSE).toEqual({ n: 4, centavos: 20_000 });
    expect(t.porTipo.NFCE).toEqual({ n: 0, centavos: 0 });
  });
});

describe("o endereço", () => {
  it("tipo e competência só valem quando são os da tela", () => {
    expect(tipoDaUrl("NFSE")).toBe("NFSE");
    expect(tipoDaUrl("CTE")).toBeNull();
    expect(tipoDaUrl(undefined)).toBeNull();
    expect(competenciaDaUrl("2026-11", "2026-12-06")).toBe("2026-11");
    expect(competenciaDaUrl("2026-13", "2026-12-06")).toBe("2026-12");
    expect(competenciaDaUrl(undefined, "2026-12-06")).toBe("2026-12");
  });
});

describe("pedidosPorEtapa", () => {
  const pedido = (id: string, etapa: string, centavos: number) => ({ id, numero: id, contraparte: "Cliente Exemplo", etapa, previsao: null, centavos });

  it("soma por etapa, na ordem do Omie, e a etapa sem lugar na ordem vai para o fim", () => {
    const r = pedidosPorEtapa([pedido("1", "Faturar", 300), pedido("2", "Proposta", 100), pedido("3", "Faturar", 200), pedido("4", "Etapa 99", 50)], ["Proposta", "Separar", "Faturar"]);
    expect(r).toEqual([
      { etapa: "Proposta", n: 1, centavos: 100 },
      { etapa: "Faturar", n: 2, centavos: 500 },
      { etapa: "Etapa 99", n: 1, centavos: 50 },
    ]);
  });

  it("o nome da etapa é o da empresa no Omie, ou o código", () => {
    expect(nomeDaEtapa("10", new Map([["10", "Proposta"]]))).toBe("Proposta");
    expect(nomeDaEtapa("20", new Map())).toBe("Etapa 20");
  });
});
