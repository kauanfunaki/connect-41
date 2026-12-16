import { describe, expect, it } from "vitest";
import { corpoDaGuiaPorEmail } from "./sendMail";

const base = {
  para: { nome: "Ana <b>", email: "ana@exemplo.test" },
  empresaNome: "Empresa & Cia",
  descricao: "DAS do Simples Nacional · 11/2026",
  valorCentavos: 123456,
  vencimento: "2026-12-20",
  validoAte: "2026-12-20",
  substitui: false,
};

describe("o e-mail da guia ao cliente (FUN-1373)", () => {
  it("diz a empresa, o valor e o vencimento, sem link nem pedido de login", () => {
    const { assunto, html } = corpoDaGuiaPorEmail(base, null);
    expect(assunto).toBe("Guia para pagamento: DAS do Simples Nacional · 11/2026 — Empresa & Cia");
    expect(html).toContain("1.234,56");
    expect(html).toContain("20/12/2026");
    expect(html).toContain("Empresa &amp; Cia");
    expect(html).not.toContain("<b>,");
    expect(html).not.toContain("Pode ser paga até");
    expect(html).not.toMatch(/\/portal|entrar no portal/i);
    expect(html).not.toContain("substitui a que enviamos");
  });
  it("a reemitida avisa que substitui, no assunto e no corpo", () => {
    const { assunto, html } = corpoDaGuiaPorEmail({ ...base, substitui: true, validoAte: "2026-12-30" }, null);
    expect(assunto).toMatch(/^Guia atualizada: /);
    expect(html).toContain("Esta guia substitui a que enviamos antes.");
    expect(html).toContain("30/12/2026");
  });
  it("sem valor nem vencimento, sai sem o quadro", () => {
    expect(corpoDaGuiaPorEmail({ ...base, valorCentavos: null, vencimento: null, validoAte: null }, null).html).not.toContain("Vencimento");
  });
});
