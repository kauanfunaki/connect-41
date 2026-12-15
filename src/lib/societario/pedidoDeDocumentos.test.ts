import { describe, expect, it } from "vitest";
import { mandaPedidoAoCliente, PASSO_DO_PEDIDO, textoDoPedidoDeDocumentos } from "./pedidoDeDocumentos";

describe("textoDoPedidoDeDocumentos", () => {
  it("lista o que falta, um item por linha", () => {
    const texto = textoDoPedidoDeDocumentos("Alteração contratual", ["RG dos sócios", "Comprovante de endereço"]);
    expect(texto).toContain("processo de Alteração contratual");
    expect(texto).toContain("- RG dos sócios\n- Comprovante de endereço");
  });
  it("sem nada faltando, não há pedido", () => {
    expect(textoDoPedidoDeDocumentos("Baixa", [])).toBe("");
  });
});

describe("mandaPedidoAoCliente (BUG-1362)", () => {
  it("não manda antes do passo do pedido, mesmo com a caixa marcada", () => {
    expect(mandaPedidoAoCliente({ passo: 0, pedirAoCliente: true, faltam: 3 })).toBe(false);
    expect(mandaPedidoAoCliente({ passo: 1, pedirAoCliente: true, faltam: 3 })).toBe(false);
  });

  it("no passo do pedido, vale a caixa e precisa faltar alguma coisa", () => {
    expect(mandaPedidoAoCliente({ passo: PASSO_DO_PEDIDO, pedirAoCliente: true, faltam: 3 })).toBe(true);
    expect(mandaPedidoAoCliente({ passo: PASSO_DO_PEDIDO, pedirAoCliente: false, faltam: 3 })).toBe(false);
    expect(mandaPedidoAoCliente({ passo: PASSO_DO_PEDIDO, pedirAoCliente: true, faltam: 0 })).toBe(false);
  });
});
