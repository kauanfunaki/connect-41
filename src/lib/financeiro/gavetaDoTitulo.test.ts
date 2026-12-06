import { describe, expect, it } from "vitest";
import { enderecoComTitulo, partesDoRateio, ROTULO_DA_ORIGEM_DA_BAIXA } from "./gavetaDoTitulo";

// A gaveta do título de Contas a pagar e a receber (06/12/2026, MEL-1150).
describe("partesDoRateio", () => {
  const doTitulo = { categoria: "Energia", centro: "Administrativo", projeto: null };

  it("sem rateio gravado, o título inteiro é uma parte, com 100%", () => {
    expect(partesDoRateio(118000, [], doTitulo)).toEqual([{ ...doTitulo, valorCentavos: 118000, percentual: 100 }]);
  });

  it("com rateio, cada parte com o percentual dela", () => {
    const partes = partesDoRateio(
      100000,
      [
        { categoria: "Aluguel", centro: "Loja", projeto: null, valorCentavos: 75000 },
        { categoria: "Aluguel", centro: "Escritório", projeto: "Reforma", valorCentavos: 25000 },
      ],
      doTitulo
    );
    expect(partes.map((p) => p.percentual)).toEqual([75, 25]);
    expect(partes[1]).toMatchObject({ centro: "Escritório", projeto: "Reforma" });
  });

  it("o arredondamento vai para a maior parte, e a coluna soma 100", () => {
    const tres = partesDoRateio(30000, [1, 1, 1].map(() => ({ categoria: null, centro: null, projeto: null, valorCentavos: 10000 })), doTitulo);
    const soma = Math.round(tres.reduce((s, p) => s + p.percentual, 0) * 10) / 10;
    expect(soma).toBe(100);
    expect(tres.map((p) => p.percentual).sort()).toEqual([33.3, 33.3, 33.4]);
  });

  it("título de valor zero não divide por zero", () => {
    expect(partesDoRateio(0, [], doTitulo)[0]!.percentual).toBe(0);
  });
});

describe("enderecoComTitulo", () => {
  it("abre o título sem mexer nos filtros, e fecha tirando só ele", () => {
    expect(enderecoComTitulo("/pagar", "empresa=e1&recorte=vencidas&categoria=a&categoria=b", "t9")).toBe(
      "/pagar?empresa=e1&recorte=vencidas&categoria=a&categoria=b&titulo=t9"
    );
    expect(enderecoComTitulo("/pagar", "empresa=e1&titulo=t9", null)).toBe("/pagar?empresa=e1");
    expect(enderecoComTitulo("/receber", "titulo=t9", null)).toBe("/receber");
  });

  it("trocar de título troca o parâmetro, sem repetir", () => {
    expect(enderecoComTitulo("/receber", "titulo=t1", "t2")).toBe("/receber?titulo=t2");
  });
});

it("toda origem de baixa tem rótulo", () => {
  expect(Object.keys(ROTULO_DA_ORIGEM_DA_BAIXA).sort()).toEqual(["CONCILIACAO", "LANCAMENTO", "MANUAL", "MIGRACAO", "OMIE", "TRANSFERENCIA"]);
});
