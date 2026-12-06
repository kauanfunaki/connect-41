import { describe, expect, it, vi } from "vitest";

// O id da chamada da /api/v1 (06/12/2026, FUN-1160): sai no cabeçalho de toda
// resposta e no corpo dos erros, e o do cliente é reaproveitado quando é limpo.

const m = vi.hoisted(() => ({ autenticar: vi.fn() }));
vi.mock("@/lib/tokens-pessoais/servidor", () => ({ autenticarTokenPessoal: m.autenticar }));

import { idDaChamada, respostaDeErro, responderApi } from "./http";
import { ErroApi } from "./erros";

const pedido = (headers: Record<string, string> = {}) => new Request("https://connect.example.test/api/v1/eu", { headers });

describe("id da chamada", () => {
  it("reaproveita o X-Request-Id do cliente quando é só letras, números e ._:-", () => {
    expect(idDaChamada(pedido({ "x-request-id": "n8n-exec:1234.5" }))).toBe("n8n-exec:1234.5");
  });

  it("gera um novo quando falta, é curto, longo ou tem caractere estranho", () => {
    for (const veio of [undefined, "curto", "x".repeat(129), "tem espaço aqui", "aspas\"no-meio"]) {
      const id = idDaChamada(pedido(veio === undefined ? {} : { "x-request-id": veio }));
      expect(id, String(veio)).toMatch(/^req_[0-9a-f]{32}$/);
    }
  });
});

describe("responderApi", () => {
  it("põe o X-Request-Id no sucesso", async () => {
    m.autenticar.mockResolvedValueOnce({ tenantId: "esc-a" });
    const r = await responderApi(pedido({ "x-request-id": "pedido-do-n8n-1" }), "controle-interno:ler", async () => ({ ok: true }));
    expect(r.status).toBe(200);
    expect(r.headers.get("x-request-id")).toBe("pedido-do-n8n-1");
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("põe o mesmo id no cabeçalho e no error.requestId do erro", async () => {
    m.autenticar.mockRejectedValueOnce(new ErroApi("unauthenticated", "Envie o token."));
    const r = await responderApi(pedido(), "controle-interno:ler", async () => ({}));
    const corpo = await r.json();
    expect(r.status).toBe(401);
    expect(corpo.error).toMatchObject({ code: "unauthenticated", message: "Envie o token." });
    expect(corpo.error.requestId).toBe(r.headers.get("x-request-id"));
    expect(r.headers.get("www-authenticate")).toContain("invalid_token");
  });

  it("escopo null autentica sem escopo e sem pedir módulo", async () => {
    m.autenticar.mockResolvedValueOnce({ tenantId: "esc-a" });
    await responderApi(pedido(), null, async () => ({}));
    expect(m.autenticar).toHaveBeenLastCalledWith(expect.any(Request), undefined, { exigirModulo: false });
  });

  it("o erro inesperado vira 500 sem vazar a mensagem, com o requestId", async () => {
    const espiao = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = respostaDeErro(new Error("dado sigiloso no texto"), "req_abc12345");
    const corpo = await r.json();
    expect(r.status).toBe(500);
    expect(JSON.stringify(corpo)).not.toContain("sigiloso");
    expect(corpo.error).toMatchObject({ code: "internal_error", requestId: "req_abc12345" });
    expect(JSON.stringify(espiao.mock.calls)).not.toContain("sigiloso");
    espiao.mockRestore();
  });
});
