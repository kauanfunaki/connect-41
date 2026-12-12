import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// As rotas da leitura da onda 1 com a chave do escritório (07/12/2026,
// FUN-1161), da rota ao banco de mentira: a chave do escritório A não lê o
// registro do B (o filtro é sempre o escritório da chave, nunca um id da URL),
// a chave revogada responde 401, a sem escopo 403, e passar do limite 429 com
// Retry-After. Toda chamada com a chave achada vai para o log, sem a chave.

const m = vi.hoisted(() => ({
  chave: vi.fn(), usoDaChave: vi.fn(), log: vi.fn(), contarLog: vi.fn(),
  empresa: vi.fn(), empresas: vi.fn(), documento: vi.fn(), documentos: vi.fn(), arquivo: vi.fn(), arquivos: vi.fn(),
  chamado: vi.fn(), chamados: vi.fn(), escritorio: vi.fn(), moduloLigado: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    apiKey: { findUnique: m.chave, updateMany: m.usoDaChave },
    apiRequestLog: { create: m.log, count: m.contarLog },
    company: { findFirst: m.empresa, findMany: m.empresas },
    fiscalDocument: { findFirst: m.documento, findMany: m.documentos },
    driveFile: { findFirst: m.arquivo, findMany: m.arquivos },
    helpdeskTicket: { findFirst: m.chamado, findMany: m.chamados },
    tenant: { findUnique: m.escritorio },
  }),
}));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: m.moduloLigado }));
vi.mock("@/lib/audit", () => ({ logAudit: vi.fn() }));
vi.mock("@/lib/drive/servidor", () => ({ armazenamentoDoDrive: { lerAnexo: vi.fn(async () => Buffer.from("%PDF-1.4")), abrirAnexo: vi.fn(async () => ({ stream: new Blob(["%PDF-1.4"]).stream(), tamanho: 8 })) } }));

import { GET as listarEmpresas } from "@/app/api/v1/empresas/route";
import { GET as verEmpresa } from "@/app/api/v1/empresas/[id]/route";
import { GET as listarDocumentos } from "@/app/api/v1/documentos-fiscais/route";
import { GET as baixarArquivo } from "@/app/api/v1/arquivos/[id]/conteudo/route";
import { GET as verChamado } from "@/app/api/v1/chamados/[id]/route";
import { GET as eu } from "@/app/api/v1/eu/route";
import { hashDaChave } from "@/lib/chaves-api/servidor";
import { esquecerContagens } from "./limite";
import { decodificarCursor } from "./paginacao";

// Montadas na hora: chave literal em teste barra o PR na varredura de segredos.
const CHAVE_A = `c41k_${"a1".repeat(32)}`;
const ID_DO_B = "empresa-do-escritorio-b";
let contador = 0;

function registroDaChave(sobre: Record<string, unknown> = {}) {
  return {
    id: `chave-a-${contador}`, tenantId: "esc-a", name: "Power BI", hint: "c41k_a1a1…a1a1", keyHash: hashDaChave(CHAVE_A),
    scopes: "empresas:ler,documentos-fiscais:ler,arquivos:ler", environment: "producao", expiresAt: null, revokedAt: null, allowedIps: null,
    lastUsedAt: new Date(), createdAt: new Date("2026-12-01T12:00:00Z"), tenant: { active: true, subscription: { status: "ACTIVE" } },
    ...sobre,
  };
}
const pedido = (caminho: string, chave = CHAVE_A) =>
  new Request(`https://connect.example.test${caminho}`, { headers: { authorization: `Bearer ${chave}`, "x-forwarded-for": "200.10.0.1", "user-agent": "n8n" } });
const comId = (id: string) => ({ params: Promise.resolve({ id }) });
const empresa = (id: string, updatedAt: string) => ({
  id, number: 1, name: "Empresa de Teste Ltda", displayName: null, tradeName: null, kind: "PESSOA_JURIDICA", cnpj: "11222333000181", status: "ACTIVE",
  taxRegime: null, cnaePrincipal: null, foundationDate: null, city: null, stateCode: null, codMunicipioIbge: null, stateRegistration: null,
  municipalRegistration: null, email: null, phone: null, website: null, parentCompanyId: null, externalId: null,
  createdAt: new Date("2026-11-01T00:00:00Z"), updatedAt: new Date(updatedAt),
});

beforeEach(() => {
  vi.clearAllMocks();
  contador += 1; // uma chave nova por teste: o limite por minuto é por chave, na memória
  esquecerContagens();
  m.chave.mockResolvedValue(registroDaChave());
  m.usoDaChave.mockResolvedValue({ count: 1 });
  m.contarLog.mockResolvedValue(0);
  m.moduloLigado.mockResolvedValue(true);
  m.empresas.mockResolvedValue([]);
});
afterEach(() => {
  delete process.env.API_LIMITE_POR_MINUTO;
  delete process.env.API_COTA_POR_DIA;
});

describe("isolamento entre escritórios", () => {
  it("a chave do A pedindo a empresa do B: a consulta é pelo escritório da chave, e a resposta é 404", async () => {
    m.empresa.mockResolvedValue(null);
    const r = await verEmpresa(pedido(`/api/v1/empresas/${ID_DO_B}`), comId(ID_DO_B));
    expect(r.status).toBe(404);
    expect((await r.json()).error.code).toBe("not_found");
    expect(m.empresa.mock.calls[0][0].where).toEqual({ id: ID_DO_B, tenantId: "esc-a" });
  });

  it("as listas filtram pelo escritório da chave, mesmo com o id do B na consulta", async () => {
    await listarEmpresas(pedido("/api/v1/empresas"));
    expect(m.empresas.mock.calls[0][0].where.AND[0]).toEqual({ tenantId: "esc-a" });
    m.documentos.mockResolvedValue([]);
    await listarDocumentos(pedido(`/api/v1/documentos-fiscais?empresa=${ID_DO_B}`));
    expect(m.documentos.mock.calls[0][0].where.AND).toEqual([{ tenantId: "esc-a" }, { companyId: ID_DO_B }]);
  });

  it("o arquivo e o chamado do B também respondem 404", async () => {
    m.arquivo.mockResolvedValue(null);
    expect((await baixarArquivo(pedido("/api/v1/arquivos/arq-b/conteudo"), comId("arq-b"))).status).toBe(404);
    expect(m.arquivo.mock.calls[0][0].where).toEqual({ id: "arq-b", tenantId: "esc-a" });
    m.chave.mockResolvedValue(registroDaChave({ scopes: "chamados:ler" }));
    m.chamado.mockResolvedValue(null);
    expect((await verChamado(pedido("/api/v1/chamados/cha-b"), comId("cha-b"))).status).toBe(404);
    expect(m.chamado.mock.calls[0][0].where).toEqual({ id: "cha-b", tenantId: "esc-a" });
  });
});

describe("a régua da chave na rota", () => {
  it("chave revogada: 401 revoked_token, com o requestId, e a chamada no log", async () => {
    m.chave.mockResolvedValue(registroDaChave({ revokedAt: new Date("2026-12-05T12:00:00Z") }));
    const r = await listarEmpresas(pedido("/api/v1/empresas"));
    const corpo = await r.json();
    expect(r.status).toBe(401);
    expect(corpo.error.code).toBe("revoked_token");
    expect(corpo.error.requestId).toBe(r.headers.get("x-request-id"));
    expect(m.empresas).not.toHaveBeenCalled();
    expect(m.log.mock.calls[0][0].data).toMatchObject({ tenantId: "esc-a", keyName: "Power BI", route: "/api/v1/empresas", status: 401, errorCode: "revoked_token", records: null });
  });

  it("sem o escopo da rota: 403 insufficient_scope", async () => {
    m.chave.mockResolvedValue(registroDaChave({ scopes: "arquivos:ler" }));
    const r = await listarEmpresas(pedido("/api/v1/empresas"));
    expect(r.status).toBe(403);
    expect((await r.json()).error.code).toBe("insufficient_scope");
    expect(r.headers.get("www-authenticate")).toContain("insufficient_scope");
  });

  it("passou do limite por minuto: 429 rate_limited com Retry-After, sem ler o banco", async () => {
    process.env.API_LIMITE_POR_MINUTO = "2";
    expect((await listarEmpresas(pedido("/api/v1/empresas"))).status).toBe(200);
    const segunda = await listarEmpresas(pedido("/api/v1/empresas"));
    expect(segunda.headers.get("ratelimit-limit")).toBe("2");
    expect(segunda.headers.get("ratelimit-remaining")).toBe("0");
    const r = await listarEmpresas(pedido("/api/v1/empresas"));
    expect(r.status).toBe(429);
    expect((await r.json()).error.code).toBe("rate_limited");
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(m.empresas).toHaveBeenCalledTimes(2);
    expect(m.log.mock.calls[2][0].data).toMatchObject({ status: 429, errorCode: "rate_limited" });
  });

  it("a cota do dia do escritório, contada do log: 429 quota_exceeded até a meia-noite", async () => {
    process.env.API_COTA_POR_DIA = "5";
    m.contarLog.mockResolvedValue(5);
    const r = await listarEmpresas(pedido("/api/v1/empresas"));
    expect(r.status).toBe(429);
    expect((await r.json()).error.code).toBe("quota_exceeded");
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(m.contarLog.mock.calls[0][0].where).toMatchObject({ tenantId: "esc-a", status: { not: 429 } });
  });

  it("chave desconhecida não entra no log (não há escritório a quem atribuir)", async () => {
    m.chave.mockResolvedValue(null);
    expect((await listarEmpresas(pedido("/api/v1/empresas"))).status).toBe(401);
    expect(m.log).not.toHaveBeenCalled();
  });

  it("o log guarda a rota sem o id e nunca a chave", async () => {
    m.empresa.mockResolvedValue(empresa("emp-a", "2026-12-02T10:00:00Z"));
    const r = await verEmpresa(pedido("/api/v1/empresas/emp-a"), comId("emp-a"));
    expect(r.status).toBe(200);
    const linha = m.log.mock.calls[0][0].data;
    expect(linha).toMatchObject({ route: "/api/v1/empresas/{id}", status: 200, records: 1, ip: "200.10.0.1", userAgent: "n8n", method: "GET" });
    expect(JSON.stringify(m.log.mock.calls)).not.toContain(CHAVE_A);
  });
});

describe("paginação", () => {
  it("devolve limit itens e o next_cursor da última; o cursor continua de onde parou", async () => {
    m.empresas.mockResolvedValue([empresa("e1", "2026-12-01T10:00:00Z"), empresa("e2", "2026-12-01T11:00:00Z"), empresa("e3", "2026-12-01T12:00:00Z")]);
    const r = await listarEmpresas(pedido("/api/v1/empresas?limit=2&updated_since=2026-12-01T00:00:00-03:00"));
    const corpo = await r.json();
    expect(corpo.data.map((e: { id: string }) => e.id)).toEqual(["e1", "e2"]);
    expect(decodificarCursor(corpo.next_cursor)).toEqual({ updatedAt: new Date("2026-12-01T11:00:00Z"), id: "e2" });
    const consulta = m.empresas.mock.calls[0][0];
    expect(consulta.take).toBe(3);
    expect(consulta.orderBy).toEqual([{ updatedAt: "asc" }, { id: "asc" }]);
    expect(consulta.where.AND).toContainEqual({ updatedAt: { gte: new Date("2026-12-01T03:00:00Z") } });

    m.empresas.mockResolvedValue([]);
    await listarEmpresas(pedido(`/api/v1/empresas?cursor=${corpo.next_cursor}`));
    expect(m.empresas.mock.calls[1][0].where.AND).toContainEqual({
      OR: [{ updatedAt: { gt: new Date("2026-12-01T11:00:00Z") } }, { updatedAt: new Date("2026-12-01T11:00:00Z"), id: { gt: "e2" } }],
    });
  });

  it("parâmetro inválido é 422 validation_error", async () => {
    for (const q of ["updated_since=ontem", "cursor=xyz", "limit=500", "status=QUALQUER", "campo=1"]) {
      const r = await listarEmpresas(pedido(`/api/v1/empresas?${q}`));
      expect(r.status, q).toBe(422);
      expect((await r.json()).error.code).toBe("validation_error");
    }
  });
});

describe("/api/v1/eu com a chave", () => {
  it("responde a chave e o escritório, sem pessoa", async () => {
    m.escritorio.mockResolvedValue({ id: "esc-a", name: "Escritório A" });
    const r = await eu(pedido("/api/v1/eu"));
    const corpo = await r.json();
    expect(r.status).toBe(200);
    expect(corpo).toMatchObject({ credential: { type: "office_key", name: "Power BI", environment: "producao", expiresAt: null }, user: null, office: { id: "esc-a" } });
    expect(m.escritorio.mock.calls[0][0].where).toEqual({ id: "esc-a" });
  });
});

describe("conteúdo do arquivo em fluxo (MIG-1120)", () => {
  it("sai do armazenamento em fluxo, com o tamanho, o nome e o nosniff", async () => {
    m.arquivo.mockResolvedValue({ name: "Guia.pdf", mimeType: "application/pdf", storageKey: "s3:esc-a/abc.pdf", deletedAt: null, folder: { deletedAt: null } });
    const r = await baixarArquivo(pedido("/api/v1/arquivos/arq-a/conteudo"), comId("arq-a"));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-length")).toBe("8");
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(r.headers.get("content-disposition")).toContain("filename=\"Guia.pdf\"");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await r.text()).toBe("%PDF-1.4");
  });
});
