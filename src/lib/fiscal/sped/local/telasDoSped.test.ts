import { describe, expect, it } from "vitest";
import type { ProdutoFiscal } from "./dominio";
import type { ApuracaoLocal, LinhaFiscal } from "./calculo";
import { linhasDoE110, proximoADecidir, regraEmVigor } from "./telasDoSped";

const produto = (chave: string, mudanca: Partial<ProdutoFiscal> = {}): ProdutoFiscal => ({ chave, fornecedor: "11111111000191", codigo: chave, descricao: `Produto ${chave}`, ncm: "84213100", tipoItem: "07", cfop: "1556", valor: "10.00", icms: "1.20", decidido: false, simples: false, ocorrencias: 1, meses: {}, documentos: [], classificacao: null, creditoDecidido: null, ...mudanca });
const linha = (sentido: string, icms: string | null): LinhaFiscal => ({ documentoId: "d", empresaId: "e", competencia: "2026-11", numero: "1", sentido, fornecedor: "", descricao: "", cfop: "5353", cst: "000", aliquota: "12", valor: "100.00", base: "100.00", imposto: icms, tributos: { icms }, bases: {}, csts: {}, aliquotas: {}, isentas: "0.00", outras: "0.00" });

describe("regraEmVigor", () => {
  it("agrupa por CFOP e destinação, somando itens, ocorrências, valor e ICMS", () => {
    const regra = regraEmVigor([produto("a", { ocorrencias: 3 }), produto("b", { valor: "5.50", icms: "0.66" }), produto("c", { cfop: "2102", tipoItem: "00" })]);
    expect(regra).toEqual([
      { cfop: "1556", tipoItem: "07", itens: 2, ocorrencias: 4, valor: "15.50", icms: "1.86" },
      { cfop: "2102", tipoItem: "00", itens: 1, ocorrencias: 1, valor: "10.00", icms: "1.20" },
    ]);
  });
  it("deixa o CFOP a decidir por último", () => {
    expect(regraEmVigor([produto("a", { cfop: null }), produto("b", { cfop: "1102" })]).map(r => r.cfop)).toEqual(["1102", null]);
  });
});

describe("proximoADecidir", () => {
  const lista = [produto("a"), produto("b", { decidido: true }), produto("c"), produto("d")];
  it("anda para o próximo a decidir depois do aberto, pulando os decididos", () => {
    expect(proximoADecidir(lista, "a")).toBe("c");
    expect(proximoADecidir(lista, "c")).toBe("d");
  });
  it("volta ao começo no fim da lista", () => { expect(proximoADecidir(lista, "d")).toBe("a"); });
  it("sem produto aberto, o primeiro a decidir", () => { expect(proximoADecidir(lista, null)).toBe("a"); });
  it("sem outro a decidir, null", () => { expect(proximoADecidir([produto("a"), produto("b", { decidido: true })], "a")).toBeNull(); });
});

describe("linhasDoE110", () => {
  const apuracao = (mudanca: Partial<ApuracaoLocal> = {}): ApuracaoLocal => ({
    obrigacao: "icms_ipi", totalEntradas: "0.00", totalSaidas: "0.00", pendencias: [],
    linhas: [linha("saida", "12.00"), linha("saida", "8.00"), linha("entrada", "5.00")],
    tributos: [{ tributo: "icms", debitos: "23.00", creditos: "7.00", saldoAnterior: "1.00", recolher: "15.00", transportar: "0.00" }, { tributo: "ipi", debitos: "0.00", creditos: "0.00", saldoAnterior: null, recolher: null, transportar: null }],
    ajustes: [
      { id: "1", companyId: "e", competencia: "2026-11", obrigacao: "icms_ipi", tributo: "icms", codigo: "SP000000", descricao: "Débito de teste", natureza: "debito", valor: "3.00", camposEstaduais: {} },
      { id: "2", companyId: "e", competencia: "2026-11", obrigacao: "icms_ipi", tributo: "icms", codigo: "SP020000", descricao: "Crédito de teste", natureza: "credito", valor: "2.00", camposEstaduais: {} },
      { id: "3", companyId: "e", competencia: "2026-11", obrigacao: "icms_ipi", tributo: "ipi", codigo: "001", descricao: "Ajuste do IPI", natureza: "credito", valor: "9.00", camposEstaduais: {} },
    ],
    ...mudanca,
  });
  const valor = (linhas: ReturnType<typeof linhasDoE110>, campo: string) => linhas.find(l => l.campo === campo)?.valor;
  it("separa os documentos dos ajustes do ICMS e traz o resultado da apuração", () => {
    const e110 = linhasDoE110(apuracao());
    expect(valor(e110, "VL_TOT_DEBITOS")).toBe("20.00");
    expect(valor(e110, "VL_TOT_CREDITOS")).toBe("5.00");
    expect(valor(e110, "VL_TOT_AJ_DEBITOS")).toBe("3.00");
    expect(valor(e110, "VL_TOT_AJ_CREDITOS")).toBe("2.00");
    expect(valor(e110, "VL_SLD_CREDOR_ANT")).toBe("1.00");
    expect(valor(e110, "VL_ICMS_RECOLHER")).toBe("15.00");
  });
  it("débito não levantado num documento deixa o total sem valor", () => {
    expect(valor(linhasDoE110(apuracao({ linhas: [linha("saida", null), linha("saida", "8.00")] })), "VL_TOT_DEBITOS")).toBeNull();
  });
  it("sem ICMS na apuração (PIS e COFINS), nada", () => {
    expect(linhasDoE110(apuracao({ obrigacao: "contribuicoes", tributos: [{ tributo: "pis", debitos: "0.00", creditos: "0.00", saldoAnterior: null, recolher: null, transportar: null }] }))).toEqual([]);
  });
});
