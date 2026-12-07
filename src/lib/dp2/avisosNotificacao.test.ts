import { describe, expect, it } from "vitest";
import { chaveDoAviso, mensagemDoAviso } from "./avisosNotificacao";

describe("avisos do DP 2 no sino (funcionalidade-757)", () => {
  it("a mensagem diz o que vence, de quem, onde e quando", () => {
    expect(mensagemDoAviso({ tipo: "ASO_PERIODICO", nome: "Joana", data: "2026-12-20", vencido: false }, "Panificadora")).toBe(
      "ASO periódico de Joana (Panificadora) vence em 20/12/2026. Veja no Painel do DP 2."
    );
    expect(mensagemDoAviso({ tipo: "CONTRATO_PRAZO", nome: "Ana", data: "2026-11-30", vencido: true }, "X")).toContain("venceu em 30/11/2026");
  });
  it("a chave é uma por pessoa, tipo e data", () => {
    expect(chaveDoAviso({ personId: "p1", tipo: "ESTAGIO", data: "2026-12-31" })).toBe("DP2_AVISO:p1:ESTAGIO:2026-12-31");
  });
});
