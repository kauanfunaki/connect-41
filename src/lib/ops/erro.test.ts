import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

// O erro do Ops (07/12/2026, FUN-1160, fase 0): o `error` em texto continua — o
// agente do motor lê assim —, e ganha o `code` e o `requestId` ao lado, com o
// mesmo id no cabeçalho `X-Request-Id`.

vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/lib/audit", () => ({ logAudit: vi.fn() }));

import { codigoDoErroOps, responderOps } from "./http";
import { ErroOps } from "./servidor";

async function corpo(r: Response) {
  return (await r.json()) as { error: string; code: string; requestId: string; details?: unknown };
}

describe("erro do /api/ops", () => {
  it("chave errada: 401 com o texto de sempre, o code e o requestId igual ao do cabeçalho", async () => {
    const r = await responderOps(async () => { throw new ErroOps("Token da automação inválido.", 401); });
    const c = await corpo(r);
    expect(r.status).toBe(401);
    expect(c.error).toBe("Token da automação inválido.");
    expect(c.code).toBe("invalid_token");
    expect(c.requestId).toMatch(/^req_[a-f0-9]{32}$/);
    expect(r.headers.get("x-request-id")).toBe(c.requestId);
  });

  it("validação, JSON quebrado e falha inesperada também trazem o code", async () => {
    const zod = z.object({ slug: z.string() }).safeParse({});
    const validacao = await corpo(await responderOps(async () => { throw zod.error; }));
    expect(validacao).toMatchObject({ error: "Confira os dados informados.", code: "validation_error" });
    expect(validacao.details).toBeTruthy();
    expect(await corpo(await responderOps(async () => { throw new SyntaxError("x"); }))).toMatchObject({ error: "JSON inválido.", code: "invalid_json" });
    const espia = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const falha = await responderOps(async () => { throw new Error("banco fora"); });
    expect(falha.status).toBe(503);
    expect(await corpo(falha)).toMatchObject({ code: "unavailable" });
    espia.mockRestore();
  });

  it("o sucesso não muda o corpo e leva o X-Request-Id", async () => {
    const r = await responderOps(async () => ({ ok: true }));
    expect(await r.json()).toEqual({ ok: true });
    expect(r.headers.get("x-request-id")).toMatch(/^req_/);
  });

  it("cada status tem um code estável", () => {
    expect([400, 401, 403, 404, 409, 413, 415, 429, 503, 500, 418].map(codigoDoErroOps)).toEqual([
      "validation_error", "invalid_token", "forbidden", "not_found", "conflict", "payload_too_large", "unsupported_media_type", "rate_limited", "unavailable", "internal_error", "bad_request",
    ]);
  });
});
