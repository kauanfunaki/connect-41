import { describe, expect, it } from "vitest";
import {
  chaveDaReemissao,
  cnpjsDoPdf,
  destinatariosDaGuia,
  impedimentoDoEnvio,
  lerFalhaDoSmtp,
  nomeDoAnexo,
  pdfDeOutraEmpresa,
  saidaAutomatica,
  situacaoDoEnvio,
} from "./porEmail";

// As regras da guia por e-mail (16/12/2026, FUN-1373). Nomes e CNPJs fictícios.

const contato = (extra: Partial<{ id: string; name: string; email: string | null; active: boolean }> = {}, roles = "administrativo,recebe_guias") => ({
  roles,
  contact: { id: "k1", name: "Ana", email: "ana@exemplo.test", active: true, ...extra },
});

describe("quem recebe a guia", () => {
  it("só contato ativo, com o papel inteiro e e-mail que serve", () => {
    expect(
      destinatariosDaGuia([
        contato(),
        contato({ id: "k2", email: "bia@exemplo.test" }, "financeiro"),
        contato({ id: "k3", email: "caio@exemplo.test", active: false }),
        contato({ id: "k4", email: "sem-arroba" }),
        contato({ id: "k5", email: null }),
        contato({ id: "k6", email: "davi@exemplo.test" }, "recebe_guias_antigo"),
      ])
    ).toEqual([{ contatoId: "k1", nome: "Ana", email: "ana@exemplo.test" }]);
  });
  it("o mesmo endereço em dois contatos recebe uma vez", () => {
    expect(destinatariosDaGuia([contato(), contato({ id: "k2", name: "Ana (filial)", email: " ANA@exemplo.test " })])).toHaveLength(1);
  });
});

describe("o que segura a guia", () => {
  const g = { pagaEm: null, vencimento: "2026-12-20", validoAte: null, temPdf: true, trocada: false };
  it("paga, vencida, trocada ou sem PDF não vai", () => {
    expect(impedimentoDoEnvio(g, "2026-12-16")).toBeNull();
    expect(impedimentoDoEnvio(g, "2026-12-20")).toBeNull();
    expect(impedimentoDoEnvio(g, "2026-12-21")).toMatch(/venceu/);
    expect(impedimentoDoEnvio({ ...g, pagaEm: new Date() }, "2026-12-16")).toMatch(/paga/);
    expect(impedimentoDoEnvio({ ...g, trocada: true }, "2026-12-16")).toMatch(/mais nova/);
    expect(impedimentoDoEnvio({ ...g, temPdf: false }, "2026-12-16")).toMatch(/PDF/);
  });
  it("a recalculada vale até o último dia em que o banco aceita", () => {
    expect(impedimentoDoEnvio({ ...g, vencimento: "2026-11-20", validoAte: "2026-12-30" }, "2026-12-16")).toBeNull();
  });
  it("só o tipo de uma guia por competência troca a anterior", () => {
    const das = { tipo: "DAS", competencia: "2026-11", descricao: "DAS do Simples Nacional · 11/2026" };
    expect(chaveDaReemissao(das)).toBe(chaveDaReemissao({ ...das }));
    expect(chaveDaReemissao({ ...das, competencia: null })).toBeNull();
    // Duas GNRE do mesmo mês são duas contas: dizer "substitui" faria o cliente pagar só uma.
    expect(chaveDaReemissao({ tipo: "GNRE", competencia: "2026-11", descricao: "GNRE · 11/2026" })).toBeNull();
    expect(chaveDaReemissao({ tipo: "DARF", competencia: "2026-11", descricao: "DARF 2089-01 · 11/2026" })).toBeNull();
  });
});

describe("quando a automática sai", () => {
  const criada = new Date("2026-12-16T12:00:00Z");
  const depois = (min: number) => new Date(criada.getTime() + min * 60_000);
  it("quinze minutos depois de criada, só se a empresa já estava ligada", () => {
    expect(saidaAutomatica(criada, new Date("2026-12-01T00:00:00Z"), depois(1))).toEqual(depois(15));
    expect(saidaAutomatica(criada, depois(1), depois(2))).toBeNull();
    expect(saidaAutomatica(criada, null, depois(2))).toBeNull();
  });
  it("dois dias depois, só uma pessoa manda", () => {
    expect(saidaAutomatica(criada, new Date("2026-12-01T00:00:00Z"), depois(48 * 60 + 1))).toBeNull();
  });
});

describe("a resposta do servidor de e-mail", () => {
  it("um contato sem resposta manda o envio inteiro para conferência", () => {
    expect(situacaoDoEnvio(["ENVIADO", "ENVIADO"])).toBe("ENVIADO");
    expect(situacaoDoEnvio(["ENVIADO", "RECUSADO"])).toBe("PARCIAL");
    expect(situacaoDoEnvio(["RECUSADO", "FALHOU"])).toBe("FALHOU");
    expect(situacaoDoEnvio(["ENVIADO", "CONFERIR"])).toBe("CONFERIR");
  });
  it("só diz que não saiu quando dá para afirmar", () => {
    expect(lerFalhaDoSmtp({ code: "EENVELOPE", command: "RCPT TO", response: "550 no such user" })).toEqual({ situacao: "RECUSADO", motivo: "550 no such user" });
    // O remetente recusado é problema do escritório, não do contato.
    expect(lerFalhaDoSmtp({ code: "EENVELOPE", command: "MAIL FROM", responseCode: 550, response: "550 sender" }).situacao).toBe("FALHOU");
    expect(lerFalhaDoSmtp({ code: "EAUTH" }).situacao).toBe("FALHOU");
    expect(lerFalhaDoSmtp({ code: "ETIMEDOUT", command: "CONN" }).situacao).toBe("FALHOU");
    expect(lerFalhaDoSmtp({ code: "EMESSAGE", command: "DATA", responseCode: 552, response: "552 too big" }).situacao).toBe("FALHOU");
    expect(lerFalhaDoSmtp({ code: "ETIMEDOUT", command: "DATA" }).situacao).toBe("CONFERIR");
    expect(lerFalhaDoSmtp({ code: "ESOCKET" }).situacao).toBe("CONFERIR");
    expect(lerFalhaDoSmtp(new Error("qualquer")).situacao).toBe("CONFERIR");
  });
});

describe("o PDF", () => {
  it("acusa o CNPJ de outra empresa, e aceita a filial e o órgão citado junto", () => {
    expect(cnpjsDoPdf("CNPJ 11.222.333/0001-81 e 11.222.333/0001-81")).toEqual(["11222333000181"]);
    expect(pdfDeOutraEmpresa("Contribuinte 11.222.333/0002-62 · Favorecido 99.888.777/0001-00", "11222333000181")).toBe(false);
    expect(pdfDeOutraEmpresa("Contribuinte 99.888.777/0001-00", "11222333000181")).toBe(true);
    expect(pdfDeOutraEmpresa("guia escaneada, sem texto", "11222333000181")).toBe(false);
    expect(pdfDeOutraEmpresa("99.888.777/0001-00", null)).toBe(false);
  });
  it("o nome do anexo não leva barra nem sinal que o Windows recusa", () => {
    expect(nomeDoAnexo("DAS do Simples Nacional · 11/2026", "Padaria: Centro")).toBe("DAS do Simples Nacional - 11-2026 - Padaria - Centro.pdf");
  });
});
