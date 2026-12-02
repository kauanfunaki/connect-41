import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));

import { certidoesQuePedemAcao, diasEntre, pedidoDaRevisao, seloDoVencimento } from "./blocosDosSetores";
import type { CertidaoQueVale } from "@/lib/certidoes/lista-regras";

const HOJE = "2026-12-02";

describe("seloDoVencimento", () => {
  it("diz vencida, hoje, amanhã ou em quantos dias", () => {
    expect(diasEntre(HOJE, "2026-12-09")).toBe(7);
    expect(seloDoVencimento("2026-11-30", HOJE)).toEqual({ texto: "Vencida", tom: "perigo" });
    expect(seloDoVencimento(HOJE, HOJE)).toEqual({ texto: "Vence hoje", tom: "atencao" });
    expect(seloDoVencimento("2026-12-03", HOJE)).toEqual({ texto: "Vence amanhã", tom: "atencao" });
    // Atravessa o mês e o ano pela data, não por 24 h corridas.
    expect(seloDoVencimento("2027-01-01", HOJE)).toEqual({ texto: "Vence em 30 dias", tom: "atencao" });
  });
});

describe("pedidoDaRevisao", () => {
  it("pede a análise que falta e a revisão do achado; a análise limpa sai", () => {
    expect(pedidoDaRevisao(null)).toEqual({ texto: "Sem análise", tom: "atencao" });
    expect(pedidoDaRevisao(1)).toEqual({ texto: "1 achado", tom: "perigo" });
    expect(pedidoDaRevisao(4)).toEqual({ texto: "4 achados", tom: "perigo" });
    expect(pedidoDaRevisao(0)).toBeNull();
  });
});

describe("certidoesQuePedemAcao", () => {
  const vale: Record<string, CertidaoQueVale> = {
    "a:FEDERAL": { situacao: "NEGATIVA", validaAte: "2027-03-01", vista: false }, // folga: sai
    "a:FGTS": { situacao: "NEGATIVA", validaAte: "2026-12-10", vista: false }, // vencendo
    "a:TRABALHISTA": { situacao: "POSITIVA", validaAte: "2027-05-01", vista: false }, // positiva a ver
    "b:FEDERAL": { situacao: "NEGATIVA", validaAte: "2026-11-20", vista: false }, // vencida
    "b:FGTS": { situacao: "POSITIVA", validaAte: "2027-05-01", vista: true }, // positiva vista, com folga: sai
    "b:TRABALHISTA": null, // nunca saiu: é o "Sem certidão" da tela, não renovação
  };
  const precisa = Object.keys(vale).map((k) => {
    const [companyId, tipo] = k.split(":");
    return { companyId, tipo: tipo as "FEDERAL" | "FGTS" | "TRABALHISTA" };
  });

  it("traz positiva a ver, vencida e vencendo; urgentes primeiro, depois a validade mais próxima", () => {
    const lista = certidoesQuePedemAcao(precisa, (c, t) => vale[`${c}:${t}`] ?? null, HOJE);
    expect(lista.map((c) => `${c.companyId}:${c.tipo}:${c.estado.tipo}`)).toEqual([
      "b:FEDERAL:vencida",
      "a:TRABALHISTA:positiva",
      "a:FGTS:vencendo",
    ]);
  });

  it("a positiva já vista volta quando a validade chega perto", () => {
    const lista = certidoesQuePedemAcao(
      [{ companyId: "c", tipo: "FEDERAL" }],
      () => ({ situacao: "POSITIVA", validaAte: "2026-12-12", vista: true }),
      HOJE
    );
    expect(lista).toHaveLength(1);
  });
});
