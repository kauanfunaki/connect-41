import { describe, expect, it } from "vitest";
import { chaveDoAviso, mensagemDoAviso } from "./avisosNotificacao";

describe("avisos do DP 2 no sino (funcionalidade-757)", () => {
  it("a mensagem diz o que vence, de quem, onde e quando", () => {
    expect(mensagemDoAviso({ tipo: "ASO_PERIODICO", nome: "Joana", data: "2026-12-20", vencido: false, texto: "" }, "Panificadora")).toBe(
      "ASO periódico de Joana (Panificadora) vence em 20/12/2026. Veja no Painel do DP 2."
    );
    expect(mensagemDoAviso({ tipo: "CONTRATO_PRAZO", nome: "Ana", data: "2026-11-30", vencido: true, texto: "" }, "X")).toContain("venceu em 30/11/2026");
  });
  it("a chave é uma por pessoa, tipo e data", () => {
    expect(chaveDoAviso({ personId: "p1", tipo: "ESTAGIO", data: "2026-12-31" })).toBe("DP2_AVISO:p1:ESTAGIO:2026-12-31");
    expect(chaveDoAviso({ personId: "p1", tipo: "DOCUMENTO", data: "2026-12-31", ref: "d1" })).toBe("DP2_AVISO:p1:DOCUMENTO:2026-12-31:d1");
    expect(
      mensagemDoAviso({ tipo: "DOCUMENTO", nome: "Joana", data: "2026-12-30", vencido: false, texto: 'O documento "CNH.pdf" (outro) vence em 30/12/2026: peça o novo' }, "Panificadora")
    ).toBe('O documento "CNH.pdf" (outro) vence em 30/12/2026 — Joana (Panificadora). Veja no Painel do DP 2.');
  });
});
