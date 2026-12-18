import { describe, expect, it } from "vitest";
import { chaveDaPendencia, escoposParaTirar, percentualDaSemelhanca, proximaPendencia, proximoDaLista, resolucaoDoPagamento } from "./pendencias";
import { regraContabilSchema, dadosPersistidosDaRegra } from "./regras";

const p = (cnpjFornecedor: string, cfop: string) => ({ cnpjFornecedor, cfop });

// As pendências com a regra ao lado (MIG-1085, desenho B).
describe("pendências do passo 2", () => {
  const lista = [p("11222333000181", "1102"), p("44555666000172", "1933"), p("", "2949")];

  it("anda para a próxima da lista, e não há próxima depois da última", () => {
    expect(proximaPendencia(lista, chaveDaPendencia(lista[0]))).toBe(lista[1]);
    expect(proximaPendencia(lista, chaveDaPendencia(lista[2]))).toBeNull();
    expect(proximaPendencia(lista, "sumiu|0000")).toBe(lista[0]);
    expect(proximaPendencia([], "x|y")).toBeNull();
  });

  it("só este fornecedor pede CPF/CNPJ; todo o CFOP pede CFOP", () => {
    expect(escoposParaTirar(p("11222333000181", "1102"))).toEqual({ fornecedor: true, cfop: true });
    expect(escoposParaTirar(p("11222333000181", ""))).toEqual({ fornecedor: true, cfop: false });
    expect(escoposParaTirar(p("", "2949"))).toEqual({ fornecedor: false, cfop: true });
  });

  it("mostra a semelhança em porcentagem", () => {
    expect(percentualDaSemelhanca(0.874)).toBe("87%");
  });

  it("o motivo só fica gravado na regra que ficou de fora", () => {
    const base = { empresa: "6f0c6a6e-0d0b-4c8e-9b0a-1c2d3e4f5a6b", cnpjFornecedor: "11222333000181", cfop: "1102", motivoDesconsiderar: "reembolso" };
    const fora = regraContabilSchema.parse({ ...base, desconsiderar: true });
    expect(dadosPersistidosDaRegra(fora).motivoDesconsiderar).toBe("reembolso");
    const ativa = regraContabilSchema.parse({ ...base, contaCredito: "2101" });
    expect(dadosPersistidosDaRegra(ativa).motivoDesconsiderar).toBe("");
  });
});


describe("pagamentos sem nota com o documento ao lado", () => {
  it("anda pela lista pela chave", () => {
    const lista = [{ k: "a" }, { k: "b" }];
    expect(proximoDaLista(lista, "a", (x) => x.k)).toEqual({ k: "b" });
    expect(proximoDaLista(lista, "b", (x) => x.k)).toBeNull();
    expect(proximoDaLista(lista, "z", (x) => x.k)).toBeNull();
  });

  it("diz o que o painel resolve em cada falta", () => {
    expect(resolucaoDoPagamento({ falta: "conta_credito", temDocumento: true })).toBe("credito_do_fornecedor");
    expect(resolucaoDoPagamento({ falta: "conta_credito", temDocumento: false })).toBe("credito_pelo_nome");
    expect(resolucaoDoPagamento({ falta: "codigo_debito", temDocumento: true })).toBe("debito_da_categoria");
    expect(resolucaoDoPagamento({ falta: "retencao", temDocumento: true })).toBe("corrigir_documento");
  });
});
