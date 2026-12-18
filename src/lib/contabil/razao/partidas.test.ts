import { describe, expect, it } from "vitest";
import {
  aplicarHistorico, centavosDoTexto, conferirLote, contrapartidaNoLote, exportacaoParaADominio, razaoDaConta, rotuloDoSaldo,
  saldosDoPeriodo, totaisDoLote, type ContaParaLancar, type LoteParaExportar, type PartidaDoLote,
} from "./partidas";
import { txtDaDominio } from "@/lib/financeiro/dominio/planilha";

const conta = (id: string, extra: Partial<ContaParaLancar> = {}): ContaParaLancar => ({ id, classificacao: `1.1.1.01.000${id}`, descricao: `Conta ${id}`, analitica: true, ativa: true, reduzido: id, ...extra });
const contas = new Map([conta("1"), conta("2"), conta("3"), conta("8", { analitica: false, classificacao: "1.1" }), conta("9", { ativa: false })].map((c) => [c.id, c]));
const p = (contaId: string, natureza: "D" | "C", centavos: number, historico = "Teste"): PartidaDoLote => ({ contaId, natureza, centavos, historico });

describe("partidas dobradas", () => {
  it("soma D e C e a diferença", () => {
    expect(totaisDoLote([p("1", "D", 1000), p("2", "C", 600), p("3", "C", 300)])).toEqual({ debitos: 1000, creditos: 900, diferenca: 100 });
  });

  it("aceita lote equilibrado com várias partidas", () => {
    expect(conferirLote("2026-12-10", [p("1", "D", 1000), p("2", "C", 600), p("3", "C", 400)], contas)).toEqual({ ok: true, totais: { debitos: 1000, creditos: 1000, diferenca: 0 } });
  });

  it("recusa soma D diferente de soma C", () => {
    const r = conferirLote("2026-12-10", [p("1", "D", 1000), p("2", "C", 900)], contas);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erros.join(" ")).toContain("não bate");
  });

  it("recusa lote de uma partida, só débitos, valor zero e sem histórico", () => {
    expect(conferirLote("2026-12-10", [p("1", "D", 1000)], contas).ok).toBe(false);
    const soDebito = conferirLote("2026-12-10", [p("1", "D", 500), p("2", "D", 500)], contas);
    expect(!soDebito.ok && soDebito.erros.some((e) => e.includes("débito e um crédito"))).toBe(true);
    const zero = conferirLote("2026-12-10", [p("1", "D", 0), p("2", "C", 0)], contas);
    expect(!zero.ok && zero.erros.some((e) => e.includes("maior que zero"))).toBe(true);
    const semHist = conferirLote("2026-12-10", [p("1", "D", 1, " "), p("2", "C", 1)], contas);
    expect(!semHist.ok && semHist.erros.some((e) => e.includes("histórico"))).toBe(true);
  });

  it("recusa conta sintética, inativa ou desconhecida", () => {
    const r = conferirLote("2026-12-10", [p("8", "D", 100), p("9", "C", 50), p("x", "C", 50)], contas);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erros.some((e) => e.includes("sintética"))).toBe(true);
      expect(r.erros.some((e) => e.includes("inativa"))).toBe(true);
      expect(r.erros.some((e) => e.includes("escolha a conta"))).toBe(true);
    }
  });
});

describe("histórico padrão", () => {
  it("troca as variáveis e some com as vazias", () => {
    expect(aplicarHistorico("Pagto NF {documento} de {data}", "2026-12-05", { documento: "123" })).toBe("Pagto NF 123 de 05/12/2026");
    expect(aplicarHistorico("Folha {mes} {complemento}", "2026-11-30")).toBe("Folha 11/2026");
    expect(aplicarHistorico("Mantém {outra}", "2026-11-30")).toBe("Mantém {outra}");
  });

  it("com manter, deixa a variável sem valor para a pessoa completar, e o lote recusa", () => {
    const texto = aplicarHistorico("NF {documento} de {data}", "2026-12-05", {}, { manter: true });
    expect(texto).toBe("NF {documento} de 05/12/2026");
    const r = conferirLote("2026-12-05", [p("1", "D", 100, texto), p("2", "C", 100)], contas);
    expect(!r.ok && r.erros.some((e) => e.includes("{documento}"))).toBe(true);
  });
});

describe("saldo e razão", () => {
  it("razão com saldo corrido a partir do anterior", () => {
    const r = razaoDaConta(10000, [
      { loteNumero: 2, dataKey: "2026-12-05", natureza: "C", centavos: 3000, historico: "b", contrapartida: "x" },
      { loteNumero: 1, dataKey: "2026-12-01", natureza: "D", centavos: 500, historico: "a", contrapartida: "y" },
    ]);
    expect(r.linhas.map((l) => l.saldo)).toEqual([10500, 7500]);
    expect(r).toMatchObject({ debitos: 500, creditos: 3000, saldoFinal: 7500 });
  });

  it("saldo do período por conta", () => {
    const s = saldosDoPeriodo(new Map([["a", 1000]]), [{ contaId: "a", natureza: "C", centavos: 1500 }, { contaId: "b", natureza: "D", centavos: 200 }]);
    expect(s).toEqual([{ contaId: "a", anterior: 1000, debitos: 0, creditos: 1500, final: -500 }, { contaId: "b", anterior: 0, debitos: 200, creditos: 0, final: 200 }]);
  });

  it("rótulo D/C e contrapartida", () => {
    expect(rotuloDoSaldo(123456)).toBe("1.234,56 D");
    expect(rotuloDoSaldo(-50)).toBe("0,50 C");
    expect(rotuloDoSaldo(0)).toBe("0,00");
    expect(contrapartidaNoLote("D", [{ natureza: "D", conta: "1" }, { natureza: "C", conta: "2" }])).toBe("2");
    expect(contrapartidaNoLote("D", [{ natureza: "D", conta: "1" }, { natureza: "C", conta: "2" }, { natureza: "C", conta: "3" }])).toBe("várias");
  });

  it("lê o valor digitado", () => {
    expect(centavosDoTexto("1.234,56")).toBe(123456);
    expect(centavosDoTexto("1234.5")).toBe(123450);
    expect(centavosDoTexto("10")).toBe(1000);
    expect(centavosDoTexto("abc")).toBeNaN();
    expect(centavosDoTexto("")).toBeNaN();
  });
});

describe("exportação para a Domínio", () => {
  const pe = (reduzido: string | null, natureza: "D" | "C", centavos: number, extra = {}) => ({ natureza, centavos, historico: "Hist", conta: { classificacao: `c${reduzido ?? "x"}`, descricao: "Conta", reduzido }, ...extra });

  it("débito e crédito do mesmo valor saem numa linha", () => {
    const lotes: LoteParaExportar[] = [{ numero: 1, dataKey: "2026-12-01", partidas: [pe("10", "D", 1500, { centroCusto: "7" }), pe("20", "C", 1500)] }];
    const e = exportacaoParaADominio(lotes, "003");
    expect(e.linhas).toEqual([{ dataKey: "2026-12-01", debito: "10", credito: "20", centavos: 1500, codigoHistorico: "", complemento: "Hist", codigoFilial: "003", centroCustoDebito: "7", centroCustoCredito: "" }]);
    expect(txtDaDominio(e.linhas).toString("latin1")).toContain("2026-12-01;10;20;15,00;;Hist;;003;7;\r\n");
  });

  it("lote de várias partidas sai uma linha por partida, com Inicia Lote na primeira", () => {
    const e = exportacaoParaADominio([{ numero: 2, dataKey: "2026-12-02", partidas: [pe("10", "D", 1000), pe("20", "C", 600), pe("30", "C", 400, { filial: "002" })] }]);
    expect(e.linhas.map((l) => [l.debito, l.credito, l.centavos, l.iniciaLote, l.codigoFilial])).toEqual([["10", "", 1000, "S", ""], ["", "20", 600, "", ""], ["", "30", 400, "", "002"]]);
    expect(e.lotesExportados).toBe(1);
  });

  it("lote com conta sem reduzido fica fora e entra no aviso", () => {
    const e = exportacaoParaADominio([
      { numero: 3, dataKey: "2026-12-03", partidas: [pe(null, "D", 100), pe("20", "C", 100)] },
      { numero: 4, dataKey: "2026-12-04", partidas: [pe(null, "D", 100), pe("20", "C", 100)] },
      { numero: 5, dataKey: "2026-12-05", partidas: [pe("10", "D", 100), pe("20", "C", 100)] },
    ]);
    expect(e.lotesFora).toEqual([3, 4]);
    expect(e.semReduzido).toEqual([{ classificacao: "cx", descricao: "Conta", lotes: [3, 4] }]);
    expect(e.linhas).toHaveLength(1);
  });
});
