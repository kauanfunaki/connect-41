import { describe, expect, it } from "vitest";
import { AGENTES_DO_CHAT } from "./regras";
import { fracaoUtil, linhasPorIa, nomeCurtoDaIa, numerosDaIa, oQueRespondeNoChat, porcento } from "./painelDaTela";
import { O_QUE_RESPONDE_NO_CHAT } from "@/lib/ia/catalogo";
import type { PainelDoOrquestrador } from "./painel";

// A tela /admin/ia lendo o painel do orquestrador (04/12/2026, MEL-1064).

function painel(p: Partial<PainelDoOrquestrador>): PainelDoOrquestrador {
  return { perguntas: [], encaminhamentos: [], semIa: {}, avaliacoes: [], ruins: [], ...p };
}

describe("linhas por IA da aba Respostas do chat", () => {
  it("a pior taxa de 'não ajudou' primeiro, mesmo com menos perguntas", () => {
    const linhas = linhasPorIa(
      painel({
        perguntas: [
          { agentCode: "assistente_do_fiscal", perguntas: 186, pessoas: 14, falhas: 3 },
          { agentCode: "assistente_do_bpo", perguntas: 122, pessoas: 9, falhas: 0 },
          { agentCode: "ajuda_do_connect", perguntas: 18, pessoas: 11, falhas: 0 },
        ],
        avaliacoes: [
          { agentCode: "assistente_do_fiscal", boas: 41, ruins: 9, motivos: {} },
          { agentCode: "assistente_do_bpo", boas: 33, ruins: 6, motivos: {} },
          { agentCode: "ajuda_do_connect", boas: 1, ruins: 1, motivos: {} },
        ],
      })
    );
    expect(linhas.map((l) => l.agentCode)).toEqual(["ajuda_do_connect", "assistente_do_fiscal", "assistente_do_bpo"]);
    expect(linhas[0].taxaRuim).toBe(0.5);
  });

  it("não depende da ordem em que o painel entregou", () => {
    const avaliacoes = [
      { agentCode: "assistente_do_bpo", boas: 9, ruins: 1, motivos: {} },
      { agentCode: "assistente_do_fiscal", boas: 1, ruins: 3, motivos: {} },
    ];
    expect(linhasPorIa(painel({ avaliacoes })).map((l) => l.agentCode)).toEqual(["assistente_do_fiscal", "assistente_do_bpo"]);
    expect(linhasPorIa(painel({ avaliacoes: [...avaliacoes].reverse() })).map((l) => l.agentCode)).toEqual([
      "assistente_do_fiscal",
      "assistente_do_bpo",
    ]);
  });

  it("empate na taxa: quem tem mais 👎 primeiro", () => {
    const linhas = linhasPorIa(
      painel({
        avaliacoes: [
          { agentCode: "assistente_do_bpo", boas: 1, ruins: 1, motivos: {} },
          { agentCode: "assistente_do_fiscal", boas: 4, ruins: 4, motivos: {} },
        ],
      })
    );
    expect(linhas.map((l) => l.agentCode)).toEqual(["assistente_do_fiscal", "assistente_do_bpo"]);
  });

  it("quem teve pergunta e nenhuma avaliação fica no fim, sem taxa, da mais perguntada para a menos", () => {
    const linhas = linhasPorIa(
      painel({
        perguntas: [
          { agentCode: "assistente_do_dp", perguntas: 5, pessoas: 2, falhas: 1 },
          { agentCode: "assistente_do_societario", perguntas: 40, pessoas: 6, falhas: 0 },
          { agentCode: "assistente_do_bpo", perguntas: 2, pessoas: 1, falhas: 0 },
        ],
        avaliacoes: [{ agentCode: "assistente_do_bpo", boas: 2, ruins: 0, motivos: {} }],
      })
    );
    expect(linhas.map((l) => [l.agentCode, l.taxaRuim])).toEqual([
      ["assistente_do_bpo", 0],
      ["assistente_do_societario", null],
      ["assistente_do_dp", null],
    ]);
    expect(linhas[2]).toMatchObject({ perguntas: 5, falhas: 1, nome: "DP" });
  });
});

describe("os números do cartão do agente", () => {
  const dados = painel({
    perguntas: [{ agentCode: "assistente_do_fiscal", perguntas: 186, pessoas: 14, falhas: 3 }],
    avaliacoes: [{ agentCode: "assistente_do_fiscal", boas: 41, ruins: 17, motivos: {} }],
  });

  it("perguntas e 'acharam útil' da mesma avaliação da aba Respostas", () => {
    const n = numerosDaIa(dados, "assistente_do_fiscal");
    expect(n).toEqual({ perguntas: 186, falhas: 3, boas: 41, ruins: 17 });
    expect(porcento(fracaoUtil(n))).toBe("71%");
  });

  it("sem pergunta, sem avaliação ou sem painel: zero perguntas e '—' no útil, nunca 0%", () => {
    expect(numerosDaIa(dados, "assistente_do_dp")).toEqual({ perguntas: 0, falhas: 0, boas: 0, ruins: 0 });
    expect(numerosDaIa(null, "assistente_do_fiscal")).toEqual({ perguntas: 0, falhas: 0, boas: 0, ruins: 0 });
    expect(porcento(fracaoUtil({ boas: 0, ruins: 0 }))).toBe("—");
  });
});

describe("nome e o que responde", () => {
  it("nome curto, sem 'Ceci · ' nem '(chat)'", () => {
    expect(nomeCurtoDaIa("assistente_do_fiscal")).toBe("Fiscal");
    expect(nomeCurtoDaIa("assistente_do_societario")).toBe("Societário");
    expect(nomeCurtoDaIa("ajuda_do_connect")).toBe("Ajuda do Connect");
    expect(nomeCurtoDaIa("nao_existe")).toBe("nao_existe");
  });

  it("todo agente do chat tem a linha curta do que responde", () => {
    for (const code of AGENTES_DO_CHAT) {
      expect(O_QUE_RESPONDE_NO_CHAT[code], code).toBeTruthy();
      expect(oQueRespondeNoChat(code)).toBe(O_QUE_RESPONDE_NO_CHAT[code]);
    }
  });
});
