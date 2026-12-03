import { describe, expect, it } from "vitest";
import { titulosDoPedido, type PedidoNoPrevisto } from "./pedidosNoPrevisto";

const HOJE = "2026-12-03";

const pedido = (extra: Partial<PedidoNoPrevisto> = {}): PedidoNoPrevisto => ({
  id: "p1",
  number: "3051",
  contraparte: "Fornecedor Exemplo Ltda",
  previsaoKey: "2026-12-15",
  parcelas: [
    { vencimento: "2026-12-30", dias: null, centavos: 30000 },
    { vencimento: null, dias: 45, centavos: 70000 },
  ],
  item: "Pedidos de compra",
  ...extra,
});

describe("pedidos no previsto", () => {
  it("compra vira conta a pagar, uma por parcela, com o vencimento escrito ou a previsão mais os dias", () => {
    expect(titulosDoPedido(pedido(), "PAGAR", HOJE)).toEqual([
      {
        id: "compra:p1:1",
        kind: "PAGAR",
        centavos: 30000,
        vencimentoKey: "2026-12-30",
        previsaoKey: null,
        categoryId: null,
        contraparte: "Fornecedor Exemplo Ltda",
        descricao: "Pedido de compra 3051 · parcela 1/2",
        pedido: { etapa: "Pedidos de compra" },
      },
      {
        id: "compra:p1:2",
        kind: "PAGAR",
        centavos: 70000,
        vencimentoKey: "2027-01-29",
        previsaoKey: null,
        categoryId: null,
        contraparte: "Fornecedor Exemplo Ltda",
        descricao: "Pedido de compra 3051 · parcela 2/2",
        pedido: { etapa: "Pedidos de compra" },
      },
    ]);
  });

  it("venda segue como antes: a receber, com o id e a descrição de pedido", () => {
    const [t] = titulosDoPedido(pedido({ parcelas: [{ vencimento: null, dias: 0, centavos: 5000 }], item: "Em produção" }), "RECEBER", HOJE);
    expect(t).toMatchObject({ id: "pedido:p1:1", kind: "RECEBER", vencimentoKey: "2026-12-15", descricao: "Pedido 3051", pedido: { etapa: "Em produção" } });
  });

  it("parcela no passado, sem data ou sem valor fica de fora", () => {
    const t = titulosDoPedido(
      pedido({
        previsaoKey: null,
        parcelas: [
          { vencimento: "2026-12-01", dias: null, centavos: 100 },
          { vencimento: null, dias: 10, centavos: 100 },
          { vencimento: "2026-12-20", dias: null, centavos: 0 },
          { vencimento: "2026-12-03", dias: null, centavos: 100 },
        ],
      }),
      "PAGAR",
      HOJE
    );
    expect(t.map((x) => x.vencimentoKey)).toEqual(["2026-12-03"]);
  });

  it("parcelas gravadas que não são lista não quebram", () => {
    expect(titulosDoPedido(pedido({ parcelas: null }), "PAGAR", HOJE)).toEqual([]);
  });
});
