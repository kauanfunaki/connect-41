import { describe, expect, it } from "vitest";
import { vencimentoDaParcela } from "./pedidos";
import { FILTRO_DOS_PEDIDOS_DE_COMPRA, lerPaginaDePedidosDeCompra, lerPedidoDeCompra } from "./pedidosDeCompra";

// Respostas fictícias, no formato da documentação pública do PesquisarPedCompra.
const pedido = (extra: { cabecalho_consulta?: object; produtos_consulta?: object[]; parcelas_consulta?: object[] } = {}) => ({
  cabecalho_consulta: { nCodPed: 8200000001, cNumero: "3051", cEtapa: "10", nCodFor: 55, dDtPrevisao: "15/12/2026", ...extra.cabecalho_consulta },
  produtos_consulta: extra.produtos_consulta ?? [
    { nCodProd: 1, cDescricao: "Parafuso", nQtde: 100, nQtdeRec: 0, nValTot: 600 },
    { nCodProd: 2, cDescricao: "Porca", nQtde: 50, nQtdeRec: 0, nValTot: 400 },
  ],
  ...(extra.parcelas_consulta ? { parcelas_consulta: extra.parcelas_consulta } : {}),
});

describe("pedidos de compra do Omie", () => {
  it("lê o cabeçalho, soma os itens e, sem parcelas, põe uma só na previsão de entrega", () => {
    expect(lerPedidoDeCompra(pedido())).toEqual({
      omieOrderId: "8200000001",
      number: "3051",
      stageCode: "10",
      supplierCode: "55",
      forecastKey: "2026-12-15",
      totalCentavos: 100000,
      installments: [{ vencimento: null, dias: 0, centavos: 100000 }],
      aberto: true,
    });
  });

  it("lê as parcelas pelo valor ou pelo percentual, com a data ou os dias depois da previsão", () => {
    const p = lerPedidoDeCompra(
      pedido({
        parcelas_consulta: [
          { nParcela: 1, nValor: 300, dVencto: "30/12/2026" },
          { nParcela: 2, nValor: 0, nPercent: 70, nDias: 45 },
        ],
      })
    )!;
    expect(p.installments).toEqual([
      { vencimento: "2026-12-30", dias: null, centavos: 30000 },
      { vencimento: null, dias: 45, centavos: 70000 },
    ]);
    expect(vencimentoDaParcela(p.forecastKey, p.installments[1]!)).toBe("2027-01-29");
  });

  it("sem itens, o total é o das parcelas", () => {
    const p = lerPedidoDeCompra(pedido({ produtos_consulta: [], parcelas_consulta: [{ nValor: "1.234,56", dVencto: "05/01/2027" }] }))!;
    expect(p.totalCentavos).toBe(123456);
    expect(p.installments).toEqual([{ vencimento: "2027-01-05", dias: null, centavos: 123456 }]);
  });

  it("o pedido com todos os itens recebidos não está em aberto; recebido em parte, está", () => {
    const tudo = lerPedidoDeCompra(pedido({ produtos_consulta: [{ nQtde: 10, nQtdeRec: 10, nValTot: 100 }] }))!;
    const parte = lerPedidoDeCompra(pedido({ produtos_consulta: [{ nQtde: 10, nQtdeRec: 4, nValTot: 100 }] }))!;
    expect(tudo.aberto).toBe(false);
    expect(parte.aberto).toBe(true);
  });

  it("sem código do pedido, nada; sem número, o código; fornecedor zero é sem fornecedor", () => {
    expect(lerPedidoDeCompra({ cabecalho_consulta: { cNumero: "1" } })).toBeNull();
    expect(lerPedidoDeCompra("lixo")).toBeNull();
    const p = lerPedidoDeCompra(pedido({ cabecalho_consulta: { cNumero: "", nCodFor: 0, dDtPrevisao: "" } }))!;
    expect(p.number).toBe("8200000001");
    expect(p.supplierCode).toBeNull();
    expect(p.forecastKey).toBeNull();
  });

  it("pedido de valor zero não vira parcela", () => {
    const p = lerPedidoDeCompra(pedido({ produtos_consulta: [{ nQtde: 1, nQtdeRec: 0, nValTot: 0 }] }))!;
    expect(p.totalCentavos).toBe(0);
    expect(p.installments).toEqual([]);
  });

  it("a página: a lista e o total de páginas, com objeto solto virando lista", () => {
    expect(lerPaginaDePedidosDeCompra({ nPagina: 1, nTotalPaginas: 3, pedidos_pesquisa: [pedido(), pedido()] })).toMatchObject({ totalDePaginas: 3 });
    expect(lerPaginaDePedidosDeCompra({ pedidos_pesquisa: pedido() }).itens).toHaveLength(1);
    expect(lerPaginaDePedidosDeCompra({})).toEqual({ itens: [], totalDePaginas: 1 });
  });

  it("o filtro pede só o que ainda vai sair do caixa", () => {
    expect(FILTRO_DOS_PEDIDOS_DE_COMPRA).toMatchObject({
      lExibirPedidosPendentes: "T",
      lExibirPedidosFaturados: "T",
      lExibirPedidosRecebidos: "F",
      lExibirPedidosRecParciais: "F",
      lExibirPedidosCancelados: "F",
      lExibirPedidosEncerrados: "F",
    });
  });
});
