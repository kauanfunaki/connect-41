import { beforeEach, describe, expect, it, vi } from "vitest";

// A fase 4 da API (08/12/2026, FUN-1219): os limites do plano (o que o plano não
// diz vale o padrão; o minuto do plano vale na chamada), o portal gerado do
// OpenAPI (toda rota aparece), a /eu com os limites e o sandbox só leitura.

const m = vi.hoisted(() => ({ chave: vi.fn(), log: vi.fn(), contarLog: vi.fn(), assinatura: vi.fn(), escritorio: vi.fn(), moduloLigado: vi.fn(), empresas: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    apiKey: { findUnique: m.chave, updateMany: vi.fn(async () => ({ count: 1 })) },
    apiRequestLog: { create: m.log, count: m.contarLog },
    subscription: { findUnique: m.assinatura },
    tenant: { findUnique: m.escritorio },
    company: { findMany: m.empresas },
  }),
}));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: m.moduloLigado }));
vi.mock("@/lib/audit", () => ({ logAudit: vi.fn() }));

import { GET as listarEmpresas } from "@/app/api/v1/empresas/route";
import { GET as eu } from "@/app/api/v1/eu/route";
import { POST as abrirChamado } from "@/app/api/v1/chamados/route";
import { hashDaChave } from "@/lib/chaves-api/servidor";
import { esquecerContagens } from "./limite";
import { lerLimitesDaApi, limitesDaApiSchema, limitesPadrao, resumoDosLimites } from "./limitesDoPlano";
import { referenciaDoPortal } from "./portal";
import { OPERACOES } from "./openapi";
import { SLUG_DO_SANDBOX, chaveDoSandbox } from "./sandbox";

const CHAVE = `c41k_${"c3".repeat(32)}`;
let n = 0;
const registro = (sobre: Record<string, unknown> = {}) => ({
  id: `chave-f4-${n}`, tenantId: "esc-a", name: "BI", hint: "c41k_c3c3…c3c3", keyHash: hashDaChave(CHAVE), scopes: "empresas:ler,chamados:escrever",
  environment: "producao", expiresAt: null, revokedAt: null, allowedIps: null, lastUsedAt: new Date(), createdAt: new Date("2026-12-01T12:00:00Z"), createdById: "admin-a",
  tenant: { active: true, slug: "esc-a", subscription: { status: "ACTIVE" } }, ...sobre,
});
const pedido = (caminho: string, init: RequestInit = {}) =>
  new Request(`https://connect.example.test${caminho}`, { ...init, headers: { authorization: `Bearer ${CHAVE}`, ...(init.headers as Record<string, string>) } });

beforeEach(() => {
  vi.clearAllMocks();
  n += 1;
  esquecerContagens();
  m.chave.mockResolvedValue(registro());
  m.contarLog.mockResolvedValue(0);
  m.moduloLigado.mockResolvedValue(true);
  m.empresas.mockResolvedValue([]);
  m.assinatura.mockResolvedValue(null);
  m.escritorio.mockResolvedValue({ id: "esc-a", name: "Escritório A" });
});

describe("os limites do plano", () => {
  it("o que o plano não diz, ou diz errado, vale o padrão", () => {
    const padrao = limitesPadrao({});
    expect(padrao).toEqual({ porMinuto: 60, porDia: 20_000, chaves: 20, webhooks: 20 });
    expect(lerLimitesDaApi(null, padrao)).toEqual(padrao);
    expect(lerLimitesDaApi({ porMinuto: 120, chaves: 3, webhooks: -1, porDia: "x" }, padrao)).toEqual({ porMinuto: 120, porDia: 20_000, chaves: 3, webhooks: 20 });
    expect(limitesPadrao({ API_LIMITE_POR_MINUTO: "30" }).porMinuto).toBe(30);
    expect(limitesDaApiSchema.safeParse({ porMinuto: 0, porDia: 1, chaves: 0, webhooks: 0 }).success).toBe(false);
    // O Intl separa "20 mil" com espaço que não quebra.
    expect(resumoDosLimites({ porMinuto: 60, porDia: 20_000, chaves: 3, webhooks: 0 }).replace(/\s/g, " ")).toBe("60/min · 20 mil/dia · 3 chaves · 0 webhooks");
  });

  it("o minuto do plano vale na chamada: com 2 por minuto, a 3ª é 429", async () => {
    m.assinatura.mockResolvedValue({ plan: { apiLimits: { porMinuto: 2 } } });
    expect((await listarEmpresas(pedido("/api/v1/empresas"))).status).toBe(200);
    const segunda = await listarEmpresas(pedido("/api/v1/empresas"));
    expect(segunda.headers.get("RateLimit-Limit")).toBe("2");
    const terceira = await listarEmpresas(pedido("/api/v1/empresas"));
    expect(terceira.status).toBe(429);
  });

  it("a /eu com a chave traz os limites e as chamadas de hoje", async () => {
    m.assinatura.mockResolvedValue({ plan: { apiLimits: { porMinuto: 120, porDia: 100_000 } } });
    m.contarLog.mockResolvedValue(41);
    const r = await eu(pedido("/api/v1/eu"));
    const corpo = await r.json();
    expect(corpo.limits).toMatchObject({ perMinute: 120, perDay: 100_000 });
    expect(corpo.limits.usedToday).toBeGreaterThanOrEqual(41);
  });
});

describe("o portal /desenvolvedores", () => {
  it("toda rota do OpenAPI aparece na referência, com a credencial certa", () => {
    const grupos = referenciaDoPortal("https://connect.example.test");
    const listadas = grupos.flatMap((g) => g.operacoes.map((o) => `${o.metodo.toLowerCase()} ${o.caminho}`)).sort();
    expect(listadas).toEqual(OPERACOES.map((o) => `${o.metodo} ${o.caminho}`).sort());
    const op = (c: string, mt: string) => grupos.flatMap((g) => g.operacoes).find((o) => o.caminho === c && o.metodo === mt)!;
    expect(op("/api/v1/empresas", "GET")).toMatchObject({ credencial: "chave", escopo: "empresas:ler" });
    expect(op("/api/v1/openapi.json", "GET").credencial).toBe("publica");
    expect(op("/api/v1/eu", "GET").credencial).toBe("qualquer");
    expect(op("/api/v1/chamados", "POST").parametros.some((p) => p.nome === "Idempotency-Key" && p.onde === "cabeçalho" && p.obrigatorio)).toBe(true);
  });
});

describe("o sandbox de demonstração", () => {
  it("só liga com uma chave c41t_ bem formada", () => {
    expect(chaveDoSandbox({})).toBeNull();
    expect(chaveDoSandbox({ API_SANDBOX_CHAVE: `c41k_${"a".repeat(64)}` })).toBeNull();
    expect(chaveDoSandbox({ API_SANDBOX_CHAVE: `c41t_${"a".repeat(64)}` })).toBe(`c41t_${"a".repeat(64)}`);
  });

  it("a escrita com a chave do escritório de demonstração é recusada (403), mesmo com o escopo", async () => {
    m.chave.mockResolvedValue(registro({ tenant: { active: true, slug: SLUG_DO_SANDBOX, subscription: null } }));
    const r = await abrirChamado(pedido("/api/v1/chamados", {
      method: "POST", headers: { "content-type": "application/json", "idempotency-key": "x-1" }, body: JSON.stringify({ description: "teste", requesterSector: "fiscal" }),
    }));
    expect(r.status).toBe(403);
    expect((await r.json()).error.message).toContain("demonstração");
  });
});
