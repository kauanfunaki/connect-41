import { describe, expect, it } from "vitest";
import {
  DESFECHOS,
  DESFECHOS_DA_TELA,
  DESFECHOS_PADRAO_DO_RECRUTAMENTO,
  MAX_DESFECHO_DO_RECRUTAMENTO,
  desfechoDaTela,
  desfechoDoCanal,
  opcoesDeDesfecho,
  rotuloDoDesfecho,
  valorDoDesfecho,
  LIMPEZA_AO_ENCERRAR,
} from "./atendimentos";

// Os desfechos do canal do Recrutamento em Configurações › Atendimento
// (08/12/2026, MEL-1211): começam com os de sempre e gravam o mesmo código.
describe("desfechos do canal do Recrutamento", () => {
  it("o canal começa com os de sempre, na ordem da tela", () => {
    expect(DESFECHOS_PADRAO_DO_RECRUTAMENTO).toEqual(["Resolvido", "Candidato parou de responder", "Não era sobre vaga", "Teste interno", "Outro"]);
  });

  it("os de sempre continuam gravando o código; um novo grava o nome", () => {
    expect(valorDoDesfecho("Resolvido")).toBe("RESOLVIDO");
    expect(valorDoDesfecho("Outro")).toBe("OUTRO");
    expect(valorDoDesfecho(" Entrevista marcada ")).toBe("Entrevista marcada");
    expect(valorDoDesfecho("x".repeat(60))).toHaveLength(MAX_DESFECHO_DO_RECRUTAMENTO);
    // "Pediu para parar" não é escolha da tela: com esse nome, vira um desfecho comum.
    expect(valorDoDesfecho("Pediu para parar")).toBe("Pediu para parar");
  });

  it("só passa na action um valor das opções ligadas do canal", () => {
    const opcoes = opcoesDeDesfecho(["Resolvido", "Entrevista marcada"]);
    expect(opcoes).toEqual([
      { valor: "RESOLVIDO", rotulo: "Resolvido" },
      { valor: "Entrevista marcada", rotulo: "Entrevista marcada" },
    ]);
    expect(desfechoDoCanal("RESOLVIDO", opcoes)).toBe(true);
    expect(desfechoDoCanal("Entrevista marcada", opcoes)).toBe(true);
    expect(desfechoDoCanal("SEM_RETORNO", opcoes)).toBe(false);
    expect(desfechoDoCanal("PEDIU_PARA_PARAR", opcoes)).toBe(false);
  });
});

describe("desfechos do atendimento", () => {
  it("a tela oferece os desfechos de gente, e todos têm rótulo", () => {
    for (const d of DESFECHOS_DA_TELA) {
      expect(desfechoDaTela(d)).toBe(true);
      expect(DESFECHOS[d]).toBeTruthy();
    }
  });

  // "Pediu para parar" só o candidato faz — escolher na tela seria registrar
  // um opt-out que ele não pediu.
  it("ninguém escolhe 'pediu para parar' na tela", () => {
    expect(desfechoDaTela("PEDIU_PARA_PARAR")).toBe(false);
    expect(desfechoDaTela("qualquer")).toBe(false);
  });

  it("rótulo de código desconhecido ou vazio é só 'Encerrado'", () => {
    expect(rotuloDoDesfecho("RESOLVIDO")).toBe("Resolvido");
    expect(rotuloDoDesfecho("PEDIU_PARA_PARAR")).toBe("Pediu para parar");
    expect(rotuloDoDesfecho(null)).toBe("Encerrado");
    expect(rotuloDoDesfecho("ANTIGO")).toBe("Encerrado");
  });

  it("o desfecho cadastrado no canal mostra o próprio nome", () => {
    expect(rotuloDoDesfecho("Entrevista marcada")).toBe("Entrevista marcada");
  });

  it("encerrar devolve ao assistente sem responsável e mantém o vínculo", () => {
    expect(LIMPEZA_AO_ENCERRAR).toMatchObject({ handoffAt: null, assignedToId: null, linkPendingPersonId: null });
    expect(LIMPEZA_AO_ENCERRAR).not.toHaveProperty("candidaturaId");
    expect(LIMPEZA_AO_ENCERRAR).not.toHaveProperty("personId");
  });
});
