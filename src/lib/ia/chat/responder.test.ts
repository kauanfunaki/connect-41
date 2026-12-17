import { describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import { prepararPerguntaDoChat } from "./responder";

const { abre, conversar } = vi.hoisted(() => ({
  abre: new Set(["dp2_esocial"]),
  conversar: vi.fn(async () => ({ valor: "Resposta do agente", propostas: [] })),
}));
vi.mock("@/lib/ajuda/acessoServidor", () => ({ ajudaDaPessoa: async () => ({ abre }) }));
vi.mock("@/lib/ai", () => ({ conversarComAgente: conversar }));
vi.mock("@/lib/audit", () => ({}));
vi.mock("@/lib/sectors", () => ({ getSectorMaps: async () => ({ labels: {} }) }));
vi.mock("./agentes", () => ({
  agentesDoChat: async () => [{ code: "assistente_do_dp" }],
  contextoParaOAgente: async () => ({ rotulo: "Início", texto: "" }),
  escopoDoAgente: async () => ({}),
  primeiroNomeDaPessoa: async () => "Victor",
  sistemaDoChat: () => "",
  rotularPropostas: async () => [],
}));
vi.mock("./conversas", () => ({
  perguntasDeHoje: async () => 1,
  conversaParaPerguntar: async () => ({ id: "conversa", agentCode: "assistente_do_dp" }),
  historicoDaConversa: async () => [],
  gravarMensagem: async (m: unknown) => m,
  comCitados: async (_tenant: string, m: unknown) => m,
}));

async function perguntar(pergunta: string) {
  const ctx = { tenantId: "teste", userId: "pessoa" } as AuthContext;
  const preparo = await prepararPerguntaDoChat(ctx, { conversaId: "conversa", caminho: "/", pergunta });
  if ("erro" in preparo) throw new Error(preparo.erro);
  const respostas: string[] = [];
  await preparo.executar((e) => {
    if (e.tipo === "mensagem" && e.mensagem.papel === "assistente") respostas.push(e.mensagem.texto);
  });
  expect(respostas).toHaveLength(1);
  return respostas[0]!;
}

describe("orientação da Ceci sobre periódicos em Início", () => {
  it.each(["Onde gero o evento S1299", "Onde gerar o evento s 1210", "Como gerar S-1200?", "Onde gero 1280?"])(
    "%s", async (pergunta) => {
      conversar.mockClear();
      const resposta = await perguntar(pergunta);
      expect(resposta).toContain("/dp/esocial?aba=gerar");
      expect(resposta).toContain("Gerar periódicos");
      expect(resposta).toContain("competência fechada");
      if (pergunta.includes("1210")) expect(resposta).toContain("data do pagamento");
      expect(conversar).not.toHaveBeenCalled();
    },
  );

  it("mantém dúvidas de envio e outros eventos no agente", async () => {
    expect(await perguntar("Onde gero S-1299 e como envio?")).toBe("Resposta do agente");
    expect(await perguntar("Onde gero S-2399?")).toBe("Resposta do agente");
  });

  it("não mostra o atalho sem acesso à tela", async () => {
    abre.clear();
    try {
      expect(await perguntar("Onde gero o evento S1299")).toBe("Resposta do agente");
    } finally {
      abre.add("dp2_esocial");
    }
  });
});
