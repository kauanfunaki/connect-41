import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Os webhooks de saída (08/12/2026, fase 3 da API, FUN-1218): a regra do
// endereço (nada de rede interna), a assinatura com o horário, a escada das
// tentativas, o evento só com webhook ativo, a entrega que dá certo, a que
// falha e tenta de novo, o 410 que desliga e o webhook do outro escritório.

const m = vi.hoisted(() => ({
  endpointAchar: vi.fn(), endpointAtualizar: vi.fn(), endpointCriar: vi.fn(), endpointContar: vi.fn(), endpointApagar: vi.fn(),
  eventoCriar: vi.fn(), entregaAchar: vi.fn(), entregaAtualizar: vi.fn(), pessoas: vi.fn(), avisar: vi.fn(), auditoria: vi.fn(),
  moduloLigado: vi.fn(), dns: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    webhookEndpoint: { findFirst: m.endpointAchar, updateMany: m.endpointAtualizar, create: m.endpointCriar, count: m.endpointContar, deleteMany: m.endpointApagar },
    webhookEvent: { create: m.eventoCriar },
    webhookDelivery: { findFirst: m.entregaAchar, updateMany: m.entregaAtualizar },
    user: { findMany: m.pessoas },
  }),
}));
vi.mock("@/lib/audit", () => ({ logAudit: m.auditoria }));
vi.mock("@/lib/notifications", () => ({ notifyUser: m.avisar }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: m.moduloLigado }));
vi.mock("node:dns/promises", () => ({ lookup: m.dns }));

import { encryptSecret } from "@/lib/crypto";
import { assinar, conferirAssinatura, novoSegredo } from "./assinatura";
import { esquecerWebhooksDoEscritorio, registrarEvento } from "./eventos";
import { corpoDaEntrega, desfechoDaResposta, ipInterno, lerEndereco, proximaTentativa } from "./regras";
import { criarEndpoint, entregarUma, excluirEndpoint } from "./servidor";
import type { AuthContext } from "@/lib/auth/context";

const ADMIN: AuthContext = {
  userId: "admin-a", tenantId: "esc-a", homeTenantId: "esc-a", role: "ADMIN", sectors: [], subscriptionReadOnly: false,
  canSelfRegularizeSubscription: false, activeSector: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SECRETS_ENCRYPTION_KEY", "a".repeat(64));
  esquecerWebhooksDoEscritorio();
  m.moduloLigado.mockResolvedValue(true);
  m.dns.mockResolvedValue([{ address: "203.0.113.10", family: 4 }]);
  m.endpointAtualizar.mockResolvedValue({ count: 1 });
  m.entregaAtualizar.mockResolvedValue({ count: 1 });
  m.pessoas.mockResolvedValue([{ id: "admin-a" }]);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("o endereço", () => {
  it("só https público: recusa http, localhost, IP de rede interna, usuário no endereço e porta estranha", () => {
    expect(lerEndereco("https://erp.cliente.exemplo/connect")).toMatchObject({ ok: true, host: "erp.cliente.exemplo" });
    for (const ruim of ["http://erp.cliente.exemplo", "https://localhost/x", "https://10.0.0.5/x", "https://[::1]/x", "https://169.254.169.254/latest", "https://u:s@erp.cliente.exemplo", "https://erp.cliente.exemplo:22/x", "https://intranet/x"]) {
      expect(lerEndereco(ruim).ok, ruim).toBe(false);
    }
  });

  it("reconhece os IPs internos, inclusive o IPv4 mapeado em IPv6", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) expect(ipInterno(ip), ip).toBe(true);
    for (const ip of ["203.0.113.10", "8.8.8.8", "2606:4700::1111"]) expect(ipInterno(ip), ip).toBe(false);
  });
});

describe("a assinatura e as tentativas", () => {
  it("o receptor confere a assinatura com o segredo, e recusa fora da janela de 5 minutos ou com o corpo mexido", () => {
    const segredo = novoSegredo();
    expect(segredo).toMatch(/^whsec_[a-f0-9]{48}$/);
    const t = 1_765_036_800, corpo = '{"id":"evt_1"}';
    const cab = assinar(segredo, t, corpo);
    expect(conferirAssinatura(segredo, cab, corpo, t + 10)).toBe(true);
    expect(conferirAssinatura(segredo, cab, corpo, t + 301)).toBe(false);
    expect(conferirAssinatura(segredo, cab, '{"id":"evt_2"}', t)).toBe(false);
    expect(conferirAssinatura(novoSegredo(), cab, corpo, t)).toBe(false);
  });

  it("de novo em 1 min, 5 min, 30 min, 2 h, 8 h e 24 h; depois, acabou", () => {
    const agora = new Date("2026-12-08T12:00:00Z");
    const esperas = [1, 2, 3, 4, 5, 6].map((n) => (proximaTentativa(n, agora)!.getTime() - agora.getTime()) / 60_000);
    expect(esperas).toEqual([1, 5, 30, 120, 480, 1440]);
    expect(proximaTentativa(7, agora)).toBeNull();
    expect([desfechoDaResposta(204), desfechoDaResposta(410), desfechoDaResposta(500), desfechoDaResposta(301)]).toEqual(["entregue", "desligar", "tentar_de_novo", "tentar_de_novo"]);
  });

  it("o corpo leva o id do evento, o tipo e o endereço completo da API no lugar do caminho", () => {
    const corpo = JSON.parse(corpoDaEntrega({ id: "e1", type: "chamado.concluido", createdAt: new Date("2026-12-08T12:00:00Z"), data: { id: "c1", shortId: "CHA-24", apiPath: "/api/v1/chamados/c1" } }, "https://app.exemplo/"));
    expect(corpo).toEqual({ id: "evt_e1", type: "chamado.concluido", createdAt: "2026-12-08T12:00:00.000Z", data: { id: "c1", shortId: "CHA-24", url: "https://app.exemplo/api/v1/chamados/c1" } });
  });
});

describe("o evento na transação", () => {
  it("sem webhook ativo no escritório, nada é gravado; com, o evento entra", async () => {
    m.endpointAchar.mockResolvedValueOnce(null);
    await registrarEvento(null, "esc-a", "chamado.criado", { id: "c1" });
    expect(m.eventoCriar).not.toHaveBeenCalled();
    esquecerWebhooksDoEscritorio("esc-a");
    m.endpointAchar.mockResolvedValueOnce({ id: "wh-1" });
    await registrarEvento(null, "esc-a", "chamado.criado", async () => ({ id: "c1" }));
    expect(m.eventoCriar).toHaveBeenCalledWith({ data: { tenantId: "esc-a", type: "chamado.criado", data: { id: "c1" } } });
  });

  it("a falha do evento não derruba a mudança", async () => {
    m.endpointAchar.mockResolvedValue({ id: "wh-1" });
    m.eventoCriar.mockRejectedValue(new Error("falha"));
    const erro = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(registrarEvento(null, "esc-a", "arquivo.enviado", { id: "a1" })).resolves.toBeUndefined();
    erro.mockRestore();
  });
});

describe("o cadastro", () => {
  it("recusa o nome que resolve para a rede interna e o módulo desligado", async () => {
    m.dns.mockResolvedValue([{ address: "10.0.0.8", family: 4 }]);
    await expect(criarEndpoint(ADMIN, { name: "ERP", url: "https://erp.cliente.exemplo/x", events: ["chamado.criado"] })).rejects.toMatchObject({ code: "validation_error" });
    m.moduloLigado.mockResolvedValue(false);
    await expect(criarEndpoint(ADMIN, { name: "ERP", url: "https://erp.cliente.exemplo/x", events: ["chamado.criado"] })).rejects.toMatchObject({ code: "forbidden" });
    expect(m.endpointCriar).not.toHaveBeenCalled();
  });

  it("cadastra com o segredo cifrado e devolve o segredo uma vez", async () => {
    m.endpointContar.mockResolvedValue(0);
    m.endpointCriar.mockResolvedValue({ id: "wh-1" });
    const r = await criarEndpoint(ADMIN, { name: "ERP", url: "https://erp.cliente.exemplo/x", events: ["chamado.criado", "chamado.concluido"] });
    const gravado = m.endpointCriar.mock.calls[0][0].data;
    expect(gravado).toMatchObject({ tenantId: "esc-a", events: "chamado.criado,chamado.concluido", createdById: "admin-a" });
    expect(gravado.secretEnc).not.toContain(r.segredo);
    expect(JSON.stringify(m.auditoria.mock.calls)).not.toContain(r.segredo);
  });

  it("o webhook do outro escritório não é achado (a busca é pelo escritório da sessão)", async () => {
    m.endpointAchar.mockResolvedValue(null);
    await expect(excluirEndpoint(ADMIN, "wh-do-b")).rejects.toMatchObject({ code: "not_found" });
    expect(m.endpointAchar.mock.calls[0][0].where).toEqual({ id: "wh-do-b", tenantId: "esc-a" });
    expect(m.endpointApagar).not.toHaveBeenCalled();
  });
});

describe("a entrega", () => {
  const agora = new Date("2026-12-08T12:00:00Z");
  const entrega = (sobre: Record<string, unknown> = {}) => ({
    id: "d1", tenantId: "esc-a", attempts: 0, nextAttemptAt: agora,
    endpoint: { id: "wh-1", name: "ERP", url: "https://erp.cliente.exemplo/x", secretEnc: encryptSecret("whsec_teste"), active: true, failingSince: null },
    event: { id: "e1", type: "chamado.criado", data: { id: "c1", apiPath: "/api/v1/chamados/c1" }, createdAt: agora },
    ...sobre,
  });

  it("2xx: entregue, com a assinatura que o receptor confere", async () => {
    m.entregaAchar.mockResolvedValue(entrega());
    const fetch = vi.fn(async () => new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const r = await entregarUma("d1", agora);
    expect(r?.ok).toBe(true);
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit & { headers: Record<string, string> }];
    expect(conferirAssinatura("whsec_teste", init.headers["Connect-Signature"], init.body as string)).toBe(true);
    expect(init.headers["Connect-Event"]).toBe("chamado.criado");
    expect(init.redirect).toBe("manual");
    expect(m.entregaAtualizar.mock.calls.at(-1)?.[0].data).toMatchObject({ status: "entregue", attempts: 1 });
  });

  it("500: tenta de novo em 1 minuto e marca o endpoint como falhando", async () => {
    m.entregaAchar.mockResolvedValue(entrega());
    vi.stubGlobal("fetch", vi.fn(async () => new Response("erro", { status: 500 })));
    await entregarUma("d1", agora);
    expect(m.entregaAtualizar.mock.calls.at(-1)?.[0].data).toMatchObject({ status: "pendente", attempts: 1, nextAttemptAt: new Date(agora.getTime() + 60_000), lastStatusCode: 500 });
    expect(m.endpointAtualizar).toHaveBeenCalledWith({ where: { id: "wh-1", failingSince: null }, data: { failingSince: agora } });
  });

  it("410: desliga o endpoint na hora e avisa os administradores", async () => {
    m.entregaAchar.mockResolvedValue(entrega());
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 410 })));
    await entregarUma("d1", agora);
    expect(m.endpointAtualizar).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ active: false }) }));
    expect(m.avisar).toHaveBeenCalledWith("admin-a", expect.objectContaining({ type: "WEBHOOK_DESLIGADO", tenantId: "esc-a" }));
  });

  it("falhando há 3 dias: desliga", async () => {
    m.entregaAchar.mockResolvedValue(entrega({ attempts: 3, endpoint: { ...entrega().endpoint, failingSince: new Date(agora.getTime() - 3 * 864e5) } }));
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    await entregarUma("d1", agora);
    expect(m.endpointAtualizar).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ active: false }) }));
  });

  it("o nome que passou a resolver para a rede interna não recebe a entrega", async () => {
    m.entregaAchar.mockResolvedValue(entrega());
    m.dns.mockResolvedValue([{ address: "192.168.0.10", family: 4 }]);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const r = await entregarUma("d1", agora);
    expect(fetch).not.toHaveBeenCalled();
    expect(r?.ok).toBe(false);
  });

  it("outra rotina já pegou a entrega: não manda de novo", async () => {
    m.entregaAchar.mockResolvedValue(entrega());
    m.entregaAtualizar.mockResolvedValueOnce({ count: 0 });
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(await entregarUma("d1", agora)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
