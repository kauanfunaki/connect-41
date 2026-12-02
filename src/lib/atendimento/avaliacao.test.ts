import { describe, expect, it } from "vitest";
import {
  barreiraDoCiclo,
  chaveDoCard,
  lerChaveDoCard,
  notaDeSla,
  transcricao,
  trechosDoCiclo,
  type MensagemAvaliavel,
} from "./avaliacao";

const T0 = new Date("2026-12-01T12:00:00Z");
const min = (n: number) => new Date(T0.getTime() + n * 60_000);

const cliente = (n: number, body = "oi"): MensagemAvaliavel => ({ direcao: "ENTRADA", senderUserId: null, automatica: false, body, midiaTipo: null, createdAt: min(n) });
const equipe = (n: number, quem: string, body = "olá"): MensagemAvaliavel => ({ direcao: "SAIDA", senderUserId: quem, automatica: false, body, midiaTipo: null, createdAt: min(n) });
const automatica = (n: number): MensagemAvaliavel => ({ direcao: "SAIDA", senderUserId: null, automatica: true, body: "Bem-vindo", midiaTipo: null, createdAt: min(n) });

describe("barreiraDoCiclo", () => {
  it("é o primeiro movimento que põe a conversa num setor que não é a triagem", () => {
    const b = barreiraDoCiclo(
      [
        { tipo: "CHEGOU", paraSector: null, createdAt: min(0) },
        { tipo: "ASSUMIU", paraSector: null, createdAt: min(1) },
        { tipo: "ENCAMINHOU", paraSector: "fiscal", createdAt: min(5) },
        { tipo: "APROVOU", paraSector: "dp", createdAt: min(9) },
      ],
      "controladoria"
    );
    expect(b).toEqual(min(5));
  });

  it("o pedido de troca não move a conversa; a aprovação sim", () => {
    const b = barreiraDoCiclo(
      [
        { tipo: "PEDIU", paraSector: "dp", createdAt: min(2) },
        { tipo: "APROVOU", paraSector: "dp", createdAt: min(4) },
      ],
      "controladoria"
    );
    expect(b).toEqual(min(4));
  });

  it("nulo quando a conversa não saiu da triagem (ou começou nela)", () => {
    expect(barreiraDoCiclo([{ tipo: "INICIOU", paraSector: null, createdAt: min(0) }], "controladoria")).toBeNull();
    expect(barreiraDoCiclo([{ tipo: "ENCAMINHOU", paraSector: "controladoria", createdAt: min(0) }], "controladoria")).toBeNull();
  });
});

describe("trechosDoCiclo", () => {
  it("triagem e tratativa, cada uma com quem escreveu por último nela", () => {
    const msgs = [cliente(0), automatica(0), equipe(2, "recepcao"), equipe(3, "recepcao2"), equipe(12, "setor"), cliente(15), equipe(20, "setor")];
    const t = trechosDoCiclo(msgs, min(10), min(30));
    expect(t.map((x) => [x.tipo, x.atendenteUserId])).toEqual([
      ["TRIAGEM", "recepcao2"],
      ["TRATATIVA", "setor"],
    ]);
    // Triagem: do cliente (0) à primeira resposta (2), fecha na barreira (10).
    expect(t[0]).toMatchObject({ inicio: min(0), primeiraResposta: min(2), fim: min(10) });
    // Tratativa: da chegada ao setor (10) à primeira resposta dele (12), fecha no encerramento.
    expect(t[1]).toMatchObject({ inicio: min(10), primeiraResposta: min(12), fim: min(30) });
  });

  it("sem barreira, um trecho só de triagem, até o encerramento", () => {
    const t = trechosDoCiclo([cliente(0), equipe(1, "recepcao")], null, min(5));
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ tipo: "TRIAGEM", atendenteUserId: "recepcao", fim: min(5) });
  });

  it("a triagem que passou adiante sem escrever não vira trecho", () => {
    const t = trechosDoCiclo([cliente(0), equipe(6, "setor")], min(5), min(9));
    expect(t.map((x) => x.tipo)).toEqual(["TRATATIVA"]);
  });

  it("mensagem automática não é atendimento de ninguém", () => {
    expect(trechosDoCiclo([cliente(0), automatica(0)], null, min(1))).toEqual([]);
  });
});

describe("notaDeSla", () => {
  it("resposta em até 5 min e encerramento em até 30 min dão 50", () => {
    expect(notaDeSla({ inicio: min(0), primeiraResposta: min(4), fim: min(25) })).toBe(50);
  });
  it("sem resposta, só conta o tempo até fechar", () => {
    expect(notaDeSla({ inicio: min(0), primeiraResposta: null, fim: min(2000) })).toBe(0);
    expect(notaDeSla({ inicio: min(0), primeiraResposta: null, fim: min(50) })).toBe(20);
  });
});

describe("transcricao", () => {
  it("marca cliente, atendente com nome e mensagem automática", () => {
    const texto = transcricao([cliente(0, "preciso da guia"), automatica(0), equipe(1, "u1", "segue")], new Map([["u1", "Ana"]]));
    expect(texto).toBe("[Cliente] preciso da guia\n[Mensagem automática] Bem-vindo\n[Atendente - Ana] segue");
  });
  it("mídia sem texto vira o tipo da mídia", () => {
    const m: MensagemAvaliavel = { ...cliente(0, ""), midiaTipo: "imagem" };
    expect(transcricao([m], new Map())).toBe("[Cliente] (imagem)");
  });
});

describe("chave do card", () => {
  it("vai e volta, e não confunde com as chaves antigas do Chatwoot", () => {
    expect(lerChaveDoCard(chaveDoCard("TRATATIVA", "u1"))).toEqual({ tipo: "TRATATIVA", atendenteUserId: "u1" });
    expect(lerChaveDoCard("TRATATIVA|user:u1")).toBeNull();
    expect(lerChaveDoCard("TRIAGEM|label:ana")).toBeNull();
  });
});
