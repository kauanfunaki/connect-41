import { describe, expect, it } from "vitest";
import { codigoDaFilial, historicoNaDominio, lerHistoricos } from "./historicos";

// Os históricos da Domínio e o código da filial (MIG-1085). Dados fictícios.
describe("relação de históricos da Domínio", () => {
  it("acha as colunas pelo começo do rótulo, sem acento, depois do título", () => {
    const r = lerHistoricos([
      ["RELAÇÃO DE HISTÓRICOS PADRÕES"],
      ["COD. ", "", "DESCRIÇÃO HISTORICO "],
      ["1.0", "", "COMPRAS CFE NF"],
      ["136", "", "  AQUISIÇÃO   IMOBILIZADO CFE NF "],
      ["", "", "linha solta"],
      ["0", "", "zero não vale"],
      ["abc", "", "texto não vale"],
    ]);
    expect(r).toEqual({ ok: true, historicos: [{ codigo: "1", descricao: "COMPRAS CFE NF" }, { codigo: "136", descricao: "AQUISIÇÃO IMOBILIZADO CFE NF" }], ignoradas: 3 });
  });

  it("aceita o cabeçalho \"Código\" e \"Descrição\"", () => {
    const r = lerHistoricos([["Código", "Descrição"], ["2", "PAGAMENTO"]]);
    expect(r.ok && r.historicos).toEqual([{ codigo: "2", descricao: "PAGAMENTO" }]);
  });

  it("recusa planilha que não é a relação", () => {
    expect(lerHistoricos([["Nome", "Valor"], ["x", "1"]]).ok).toBe(false);
    expect(lerHistoricos([["Código", "Descrição"]]).ok).toBe(false);
  });

  it("escreve o histórico como a Domínio, e marca o código que não está na relação", () => {
    const descricoes = new Map([["1", "COMPRAS CFE NF"]]);
    expect(historicoNaDominio("001", "123 FORNECEDOR", descricoes)).toBe("COMPRAS CFE NF 123 FORNECEDOR");
    expect(historicoNaDominio("9", "123", descricoes)).toBe("[histórico 9 não carregado] 123");
    expect(historicoNaDominio("", "só o complemento", descricoes)).toBe("só o complemento");
  });
});

describe("código da filial na Domínio", () => {
  it("vem do cadastro da empresa; o do Contábil só fica de reserva", () => {
    expect(codigoDaFilial(" 11301 ", "5")).toEqual({ codigo: "11301", origem: "empresa" });
    expect(codigoDaFilial(null, "5")).toEqual({ codigo: "5", origem: "contabil" });
    expect(codigoDaFilial("", "")).toEqual({ codigo: "", origem: null });
  });
});
