import { beforeEach, describe, expect, it, vi } from "vitest";

// `GET /api/v1/eu` (06/12/2026, FUN-1160): quem age pela credencial. Tudo é
// lido pelo escritório do token — o id de outro escritório não acha nada.

const m = vi.hoisted(() => ({ autenticar: vi.fn(), usuario: vi.fn(), escritorio: vi.fn(), token: vi.fn() }));
vi.mock("@/lib/tokens-pessoais/servidor", () => ({ autenticarTokenPessoal: m.autenticar }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({ user: { findFirst: m.usuario }, tenant: { findUnique: m.escritorio }, personalApiToken: { findFirst: m.token } }),
}));

import { GET } from "@/app/api/v1/eu/route";
import { ErroApi } from "./erros";

const ATOR = {
  userId: "pessoa-1", tenantId: "esc-a", homeTenantId: "esc-a", role: "SECTOR_USER", sectors: ["tech"],
  subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: null,
  via: { tokenId: "tok-1", tokenName: "Fluxo do n8n" }, escopos: ["academia:ler"],
};
const pedido = () => new Request("https://connect.example.test/api/v1/eu", { headers: { authorization: `Bearer c41_${"ab".repeat(32)}` } });

beforeEach(() => {
  vi.clearAllMocks();
  m.autenticar.mockResolvedValue(ATOR);
  m.usuario.mockResolvedValue({ id: "pessoa-1", name: "Pessoa de Teste" });
  m.escritorio.mockResolvedValue({ id: "esc-a", name: "Escritório A" });
  m.token.mockResolvedValue({ id: "tok-1", name: "Fluxo do n8n", hint: "c41_abab…abab", expiresAt: new Date("2027-03-01T00:00:00Z"), createdAt: new Date("2026-12-01T00:00:00Z") });
});

describe("GET /api/v1/eu", () => {
  it("responde a pessoa, o escritório, os escopos e a validade, sem pedir escopo nem módulo", async () => {
    const r = await GET(pedido());
    expect(r.status).toBe(200);
    expect(m.autenticar).toHaveBeenCalledWith(expect.any(Request), undefined, { exigirModulo: false });
    expect(await r.json()).toEqual({
      credential: { type: "personal_token", id: "tok-1", name: "Fluxo do n8n", hint: "c41_abab…abab", scopes: ["academia:ler"], createdAt: "2026-12-01T00:00:00.000Z", expiresAt: "2027-03-01T00:00:00.000Z" },
      user: { id: "pessoa-1", name: "Pessoa de Teste", role: "SECTOR_USER", sectors: ["tech"] },
      office: { id: "esc-a", name: "Escritório A" },
    });
    expect(r.headers.get("x-request-id")).toMatch(/^req_/);
  });

  it("lê a pessoa, o escritório e o token pelo escritório do token", async () => {
    await GET(pedido());
    expect(m.usuario.mock.calls[0][0].where).toEqual({ id: "pessoa-1", tenantId: "esc-a" });
    expect(m.token.mock.calls[0][0].where).toEqual({ id: "tok-1", tenantId: "esc-a" });
    expect(m.escritorio.mock.calls[0][0].where).toEqual({ id: "esc-a" });
  });

  it("sem token, 401 com o código e o requestId", async () => {
    m.autenticar.mockRejectedValueOnce(new ErroApi("unauthenticated", "Envie o token."));
    const r = await GET(new Request("https://connect.example.test/api/v1/eu"));
    const corpo = await r.json();
    expect(r.status).toBe(401);
    expect(corpo.error.code).toBe("unauthenticated");
    expect(corpo.error.requestId).toBe(r.headers.get("x-request-id"));
  });

  it("o token que sumiu entre a autenticação e a leitura vira invalid_token", async () => {
    m.token.mockResolvedValueOnce(null);
    const r = await GET(pedido());
    expect(r.status).toBe(401);
    expect((await r.json()).error.code).toBe("invalid_token");
  });
});
