import { describe, expect, it } from "vitest";
import { GRAVACOES_NA_JANELA, MENSAGEM_DO_LIMITE_DE_GRAVACAO, conferirLimiteDeGravacao, ehPedidoQueGrava, respostaDoLimiteDeGravacao } from "./limiteDeGravacao";
import { chamarComSessao } from "@/lib/auth/sessaoNaAcao";

const acao = new Headers({ "next-action": "abc" });

describe("limite de gravações por pessoa (BUG-1350)", () => {
  it("conta ação do servidor e escrita em /api, não leitura", () => {
    expect(ehPedidoQueGrava("POST", "/dp2/colaboradores", acao)).toBe(true);
    expect(ehPedidoQueGrava("POST", "/api/x", new Headers())).toBe(true);
    expect(ehPedidoQueGrava("DELETE", "/api/x", new Headers())).toBe(true);
    expect(ehPedidoQueGrava("GET", "/api/x", new Headers())).toBe(false);
    expect(ehPedidoQueGrava("POST", "/dp2/colaboradores", new Headers())).toBe(false);
  });

  it("deixa passar até o limite e segura o seguinte, por pessoa", () => {
    for (let i = 0; i < GRAVACOES_NA_JANELA; i++) expect(conferirLimiteDeGravacao("pessoa-a")).toBeNull();
    expect(conferirLimiteDeGravacao("pessoa-a")).toBeGreaterThan(0);
    expect(conferirLimiteDeGravacao("pessoa-b")).toBeNull();
  });

  it("responde 429 com o texto para a tela e JSON para a API", async () => {
    const tela = respostaDoLimiteDeGravacao(5, false);
    expect(tela.status).toBe(429);
    expect(tela.headers.get("Retry-After")).toBe("5");
    expect(await tela.text()).toBe(MENSAGEM_DO_LIMITE_DE_GRAVACAO);
    expect(await respostaDoLimiteDeGravacao(5, true).json()).toEqual({ error: MENSAGEM_DO_LIMITE_DE_GRAVACAO });
  });

  it("a tela mostra a mensagem do limite, não a de resposta perdida", async () => {
    const texto = await chamarComSessao<string>(() => Promise.reject(new Error(MENSAGEM_DO_LIMITE_DE_GRAVACAO)), { renovar: async () => true, falha: (t) => t, repassar: () => undefined });
    expect(texto).toBe(MENSAGEM_DO_LIMITE_DE_GRAVACAO);
  });
});
