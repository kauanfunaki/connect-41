// Ação do servidor com a sessão vencida (bug-1055, 04/12/2026).
import { describe, expect, it, vi } from "vitest";
import { chamarComSessao, ehChamadaDeAcao, MENSAGEM_DA_RESPOSTA_PERDIDA, MENSAGEM_DA_SESSAO_VENCIDA } from "./sessaoNaAcao";

type Estado = { ok: boolean; texto: string };
const falha = (texto: string): Estado => ({ ok: false, texto });
const repassar = (e: unknown) => {
  if (e instanceof Error && e.message === "NEXT_REDIRECT") throw e;
};
const vencida = () => new Error(MENSAGEM_DA_SESSAO_VENCIDA);

describe("chamarComSessao", () => {
  it("deu certo de primeira: uma chamada só", async () => {
    const chamar = vi.fn(async () => ({ ok: true, texto: "Configuração salva." }));
    const renovar = vi.fn(async () => true);
    expect(await chamarComSessao(chamar, { renovar, falha, repassar })).toEqual({ ok: true, texto: "Configuração salva." });
    expect(chamar).toHaveBeenCalledTimes(1);
    expect(renovar).not.toHaveBeenCalled();
  });

  it("sessão vencida: renova e repete uma vez, e o resultado é o da repetição", async () => {
    const chamar = vi.fn<() => Promise<Estado>>().mockRejectedValueOnce(vencida()).mockResolvedValueOnce({ ok: true, texto: "Configuração salva." });
    const renovar = vi.fn(async () => true);
    expect(await chamarComSessao(chamar, { renovar, falha, repassar })).toEqual({ ok: true, texto: "Configuração salva." });
    expect(renovar).toHaveBeenCalledTimes(1);
    expect(chamar).toHaveBeenCalledTimes(2);
  });

  it("sessão vencida e a renovação falha (o refresh também venceu): pede para recarregar, sem repetir", async () => {
    const chamar = vi.fn<() => Promise<Estado>>().mockRejectedValue(vencida());
    expect(await chamarComSessao(chamar, { renovar: async () => false, falha, repassar })).toEqual(falha(MENSAGEM_DA_SESSAO_VENCIDA));
    expect(chamar).toHaveBeenCalledTimes(1);
    expect(await chamarComSessao(chamar, { renovar: () => Promise.reject(new Error("rede")), falha, repassar })).toEqual(falha(MENSAGEM_DA_SESSAO_VENCIDA));
  });

  it("outra falha (resposta perdida, servidor reiniciando): não repete, que a ação pode ter rodado", async () => {
    const chamar = vi.fn<() => Promise<Estado>>().mockRejectedValue(new Error("An unexpected response was received from the server."));
    const renovar = vi.fn(async () => true);
    expect(await chamarComSessao(chamar, { renovar, falha, repassar })).toEqual(falha(MENSAGEM_DA_RESPOSTA_PERDIDA));
    expect(chamar).toHaveBeenCalledTimes(1);
    expect(renovar).not.toHaveBeenCalled();
  });

  it("o redirect da ação passa adiante, para o Next navegar", async () => {
    const chamar = vi.fn<() => Promise<Estado>>().mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(chamarComSessao(chamar, { renovar: async () => true, falha, repassar })).rejects.toThrow("NEXT_REDIRECT");
  });
});

describe("ehChamadaDeAcao", () => {
  it("POST com o cabeçalho next-action; o resto não", () => {
    expect(ehChamadaDeAcao("POST", new Headers({ "next-action": "7f00" }))).toBe(true);
    expect(ehChamadaDeAcao("POST", new Headers())).toBe(false);
    expect(ehChamadaDeAcao("GET", new Headers({ "next-action": "7f00" }))).toBe(false);
  });
});
