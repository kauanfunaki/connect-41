import { describe, expect, it } from "vitest";
import { movimentoDaTroca, periodosDoCliente, serieDaCarteira, tempoComoCliente, type EmpresaDaCarteira } from "./clientes";
import { somarMeses, ultimoDia, ultimosMeses } from "./datas";
import { contarEntregas, entregasPorSetor, type Entrega } from "./entregas";
import { acumuladoEm12Meses, ganhoDosReajustes, reajustesPendentes } from "./reajustes";
import { resumirContatos, type Contato } from "./resposta";
import type { ContratoParaReajuste } from "@/lib/honorarios/contrato/reajuste";

const HOJE = "2026-12-17";

describe("datas", () => {
  it("soma meses, acha o último dia e lista a janela", () => {
    expect(somarMeses("2026-11", 3)).toBe("2027-02");
    expect(somarMeses("2026-01", -1)).toBe("2025-12");
    expect(ultimoDia("2028-02")).toBe("2028-02-29");
    expect(ultimosMeses("2026-02", 3)).toEqual(["2025-12", "2026-01", "2026-02"]);
  });
});

const empresa = (e: Partial<EmpresaDaCarteira>): EmpresaDaCarteira => ({ id: "e", nome: "E", ativa: true, inicio: null, movimentos: [], vigencias: [], ...e });

describe("entrada e saída de clientes", () => {
  it("só entra quem vira Ativo e só sai quem era Ativo", () => {
    expect(movimentoDaTroca("PROSPECT", "ACTIVE")).toBe("entrada");
    expect(movimentoDaTroca(null, "ACTIVE")).toBe("entrada");
    expect(movimentoDaTroca("ACTIVE", "CHURNED")).toBe("saida");
    expect(movimentoDaTroca("ACTIVE", "INACTIVE")).toBe("saida");
    expect(movimentoDaTroca("ACTIVE", "PROSPECT")).toBeNull();
    expect(movimentoDaTroca("INACTIVE", "CHURNED")).toBeNull();
    expect(movimentoDaTroca("ACTIVE", "ACTIVE")).toBeNull();
  });

  it("monta os períodos, inclusive de quem voltou", () => {
    expect(periodosDoCliente(empresa({ inicio: "2020-03-01" }))).toEqual([{ de: "2020-03-01", ate: null }]);
    expect(periodosDoCliente(empresa({ inicio: "2020-03-01", movimentos: [{ tipo: "saida", data: "2026-10-05" }, { tipo: "entrada", data: "2026-12-01" }] }))).toEqual([
      { de: "2020-03-01", ate: "2026-10-05" },
      { de: "2026-12-01", ate: null },
    ]);
  });

  it("fora da carteira sem data de saída não é contada em mês nenhum", () => {
    expect(periodosDoCliente(empresa({ ativa: false, inicio: "2020-03-01" }))).toEqual([]);
  });

  it("conta clientes, honorários e o que saiu no mês certo", () => {
    const lista = [
      empresa({ id: "a", vigencias: [{ valor: 500, desde: "2024-01-01" }, { valor: 600, desde: "2026-12-01" }] }),
      empresa({ id: "b", ativa: false, inicio: "2022-01-01", movimentos: [{ tipo: "saida", data: "2026-12-10" }], vigencias: [{ valor: 900, desde: "2022-01-01" }] }),
      empresa({ id: "c", movimentos: [{ tipo: "entrada", data: "2026-12-02" }] }),
    ];
    const [nov, dez] = serieDaCarteira(lista, ["2026-11", "2026-12"], HOJE);
    expect(nov).toMatchObject({ clientes: 2, honorarios: 1400, entradas: 0, saidas: 0 });
    expect(dez).toMatchObject({ clientes: 2, honorarios: 600, semValor: 1, entradas: 1, saidas: 1, honorarioQueSaiu: 900 });
  });

  it("diz o tempo como cliente", () => {
    expect(tempoComoCliente("2020-03-10", "2026-12-17")).toBe("6 anos e 9 meses");
    expect(tempoComoCliente("2026-11-20", "2026-12-17")).toBe("menos de 1 mês");
    expect(tempoComoCliente("2025-12-17", "2026-12-17")).toBe("1 ano");
  });
});

const serie = (ate: string, pct: number, n = 30) => new Map(ultimosMeses(ate, n).map((m) => [m, pct]));
const contrato = (c: Partial<ContratoParaReajuste>, desde = "2025-01-01", valor = 1000): ContratoParaReajuste => ({
  companyId: "e",
  nome: "E",
  indice: "IPCA",
  mesDataBase: 10,
  vigencias: [{ id: "v", valor, desde, motivo: "contrato", indice: null, percentual: null, documento: null, observacao: null, registradoPor: "x", registradoEm: new Date(0) }],
  ...c,
});

describe("reajustes vencidos e a vencer", () => {
  it("acumula 12 meses compostos e não inventa o mês que falta", () => {
    expect(acumuladoEm12Meses(serie("2026-11", 1), "2026-11")).toBe(12.6825);
    expect(acumuladoEm12Meses(serie("2026-11", 1), "2026-12")).toBeNull();
    expect(acumuladoEm12Meses(undefined, "2026-11")).toBeNull();
  });

  it("vencido vale a partir do mês que vem; a vencer, na data-base", () => {
    const series = { IPCA: serie("2026-12", 0.4) };
    const [v] = reajustesPendentes([contrato({})], series, HOJE);
    expect(v).toMatchObject({ situacao: "vencido", dataBase: "2026-10-01", dias: 77, valeDesde: "2027-01-01", impedimento: null });
    expect(v.novo).toBeCloseTo(1049.07, 2);
    const [a] = reajustesPendentes([contrato({ mesDataBase: 1 }, "2026-01-01")], series, HOJE);
    expect(a).toMatchObject({ situacao: "a_vencer", dataBase: "2027-01-01", dias: 15, valeDesde: "2027-01-01" });
    expect(ganhoDosReajustes([v])).toBeCloseTo(49.07, 2);
  });

  it("não lista quem já reajustou, quem tem valor com menos de um ano, quem está longe ou sem índice", () => {
    const series = { IPCA: serie("2026-12", 0.4) };
    expect(reajustesPendentes([contrato({}, "2026-10-01")], series, HOJE)).toEqual([]);
    expect(reajustesPendentes([contrato({}, "2026-03-01")], series, HOJE)).toEqual([]);
    expect(reajustesPendentes([contrato({ indice: "NENHUM" })], series, HOJE)).toEqual([]);
    expect(reajustesPendentes([contrato({ mesDataBase: 6 }, "2026-06-01")], series, HOJE)).toEqual([]);
  });

  it("índice que não saiu, que falhou ou que caiu não grava por aqui", () => {
    const de = (series: Parameters<typeof reajustesPendentes>[1]) => reajustesPendentes([contrato({ mesDataBase: 1 }, "2026-01-01")], series, HOJE)[0].impedimento;
    expect(de({ IPCA: serie("2026-11", 0.4) })).toContain("ainda não saiu");
    expect(de({})).toContain("Banco Central");
    expect(de({ IPCA: serie("2026-12", -0.1) })).toContain("não subiu");
  });
});

const entrega = (e: Partial<Entrega>): Entrega => ({ id: "1", tipo: "obrigacao", setor: "fiscal", prazo: "2026-12-10", concluida: null, titulo: "t", href: "/", ...e });

describe("entregas no prazo", () => {
  it("o que venceu sem entrega pesa; o que ainda vai vencer não", () => {
    expect(contarEntregas([entrega({ concluida: "2026-12-10" }), entrega({ concluida: "2026-12-11" }), entrega({}), entrega({ prazo: "2026-12-30" })], HOJE)).toEqual({
      no_prazo: 1,
      com_atraso: 1,
      vencida: 1,
      a_vencer: 1,
      total: 4,
      pct: 33,
    });
    expect(contarEntregas([entrega({ prazo: HOJE })], HOJE)).toMatchObject({ a_vencer: 1, pct: null });
  });

  it("o pior setor vem primeiro", () => {
    const l = entregasPorSetor([entrega({ setor: "dp", concluida: "2026-12-01" }), entrega({}), entrega({ setor: "bpo", prazo: "2026-12-30" })], HOJE);
    expect(l.map((x) => x.setor)).toEqual(["fiscal", "dp", "bpo"]);
  });
});

describe("tempo de resposta", () => {
  const em = (h: number) => new Date(Date.UTC(2026, 11, 10, h));
  const contato = (c: Partial<Contato>): Contato => ({ canal: "solicitacao", setor: "dp", abertoEm: em(8), respondidoEm: null, resolvidoEm: null, responderAte: em(12), ...c });

  it("mede a mediana, e o que ninguém respondeu conta como fora do prazo", () => {
    expect(resumirContatos("dp", [contato({ respondidoEm: em(9) }), contato({ respondidoEm: em(13), resolvidoEm: em(15) }), contato({}), contato({ resolvidoEm: em(10) })], em(20))).toEqual({
      chave: "dp",
      total: 4,
      semResposta: 1,
      ateResponder: 120,
      ateResolver: 270,
      comPrazo: 4,
      foraDoPrazo: 2,
    });
  });
});
