import { describe, expect, it } from "vitest";
import { competenciaDaData, ehContaDeResultado, gruposDeResultado, mesFechadoNoLote, previaDoZeramento, type SaldoParaZerar } from "./encerramento";
import { totaisDoLote } from "./partidas";

const s = (contaId: string, classificacao: string, saldo: number, analitica = true): SaldoParaZerar => ({ contaId, classificacao, descricao: `Conta ${classificacao}`, analitica, saldo });
const apuracao = { id: "are", classificacao: "2.4.01.0001", descricao: "Lucros ou prejuízos acumulados" };
const grupos = gruposDeResultado(null);

describe("trava do mês fechado", () => {
  it("recusa lote com data em mês fechado", () => {
    const fechados = new Set(["2026-11"]);
    expect(mesFechadoNoLote(["2026-12"], fechados)).toBeNull();
    expect(mesFechadoNoLote(["2026-12", "2026-11"], fechados)).toContain("11/2026 está fechado");
    expect(competenciaDaData("2026-11-30")).toBe("2026-11");
  });

  it("grupos de resultado: digitados, sem 1 e 2, com o padrão quando vazio", () => {
    expect(gruposDeResultado("3, 4;1 2 x")).toEqual(["3", "4"]);
    expect(gruposDeResultado("")).toEqual(["3", "4", "5", "6", "7", "8", "9"]);
    expect(ehContaDeResultado("3.1.01", grupos)).toBe(true);
    expect(ehContaDeResultado("2.1.01", grupos)).toBe(false);
  });
});

describe("zeramento do resultado", () => {
  it("lucro: receitas a débito, despesas a crédito e o lucro a crédito na apuração", () => {
    const p = previaDoZeramento([s("rec", "3.1.01", -10000), s("desp", "4.1.01", 6000), s("cx", "1.1.01", 5000), s("sint", "3.1", -10000, false)], apuracao, grupos, "2026-12-31");
    expect(p.partidas.map((x) => [x.contaId, x.natureza, x.centavos])).toEqual([["rec", "D", 10000], ["desp", "C", 6000], ["are", "C", 4000]]);
    expect(p.resultado).toBe(-4000);
    expect(p.contasZeradas).toBe(2);
    expect(totaisDoLote(p.partidas).diferenca).toBe(0);
    expect(p.partidas[2].historico).toContain("Lucro do exercício apurado em 31/12/2026");
  });

  it("prejuízo vai a débito na apuração; a conta de apuração não se zera", () => {
    const p = previaDoZeramento([s("rec", "3.1.01", -1000), s("desp", "4.1.01", 3000), s("are", "3.9.01", 500)], { ...apuracao, id: "are" }, grupos, "2026-12-31");
    expect(p.partidas.at(-1)).toMatchObject({ contaId: "are", natureza: "D", centavos: 2000 });
    expect(p.partidas.filter((x) => x.contaId === "are")).toHaveLength(1);
  });

  it("sem saldo de resultado não há o que zerar; resultado zero fecha sem a apuração", () => {
    expect(previaDoZeramento([s("cx", "1.1.01", 100)], apuracao, grupos, "2026-12-31").partidas).toEqual([]);
    const empate = previaDoZeramento([s("rec", "3.1.01", -500), s("desp", "4.1.01", 500)], apuracao, grupos, "2026-12-31");
    expect(empate.partidas.map((x) => x.contaId)).toEqual(["rec", "desp"]);
    expect(totaisDoLote(empate.partidas).diferenca).toBe(0);
  });
});
