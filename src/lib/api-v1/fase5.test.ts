import { beforeEach, describe, expect, it, vi } from "vitest";

// A fase 5 da API (08/12/2026, FUN-1220): o DP com o dado pessoal à parte (CPF
// mascarado sem dados-pessoais:ler), a leitura de tarefas, pendências e guias
// pelo escritório da chave, e a chave única do Ops (a c41k_ com ops:* vale no
// /api/ops; a cópia anda junto com o token ops_).

const m = vi.hoisted(() => ({
  chave: vi.fn(), chaveAchar: vi.fn(), chaveAtualizar: vi.fn(), chaveCriar: vi.fn(), log: vi.fn(), contarLog: vi.fn(), moduloLigado: vi.fn(),
  vinculos: vi.fn(), vinculo: vi.fn(), funcoes: vi.fn(), tarefa: vi.fn(), guias: vi.fn(), empresas: vi.fn(),
  credencialAtualizar: vi.fn(), opsChaveAtualizar: vi.fn(), automacao: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    apiKey: { findUnique: m.chave, findFirst: m.chaveAchar, updateMany: m.chaveAtualizar, create: m.chaveCriar },
    apiRequestLog: { create: m.log, count: m.contarLog },
    subscription: { findUnique: vi.fn(async () => null) },
    dp2Vinculo: { findMany: m.vinculos, findFirst: m.vinculo },
    dp2Funcao: { findMany: m.funcoes },
    pipelineItem: { findFirst: m.tarefa },
    guia: { findMany: m.guias },
    company: { findMany: m.empresas },
    opsApiCredential: { updateMany: m.credencialAtualizar },
    opsApiKey: { updateMany: m.opsChaveAtualizar },
    opsWatcher: { findUnique: m.automacao },
  }),
}));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: m.moduloLigado, setoresDoModulo: vi.fn() }));
vi.mock("@/lib/audit", () => ({ logAudit: vi.fn() }));
// A situação do dia vem do DP (08/12/2026, BUG-1273): quem está de férias ou afastado hoje.
const noDp = vi.hoisted(() => ({ mapa: new Map<string, "EM_FERIAS" | "AFASTADO">() }));
vi.mock("@/lib/dp/cicloServidor", () => ({ situacoesNoDiaDoDp: vi.fn(async () => noDp.mapa) }));

import { GET as listarColaboradores } from "@/app/api/v1/dp/colaboradores/route";
import { GET as verTarefa } from "@/app/api/v1/tarefas/[id]/route";
import { GET as listarGuias } from "@/app/api/v1/guias/route";
import { GET as listarEmpresas } from "@/app/api/v1/empresas/route";
import { hashDaChave } from "@/lib/chaves-api/servidor";
import { espelharTokenDoOps, revogarOpsDaCopia } from "@/lib/chaves-api/ops";
import { autenticarWatcher } from "@/lib/ops/servidor";
import { esquecerContagens } from "./limite";
import { cpfNaApi, mascararCpf } from "./dadosPessoais";
import { etagDaTarefa } from "./onda2/regras";

const CHAVE = `c41k_${"d4".repeat(32)}`;
let n = 0;
const registro = (scopes: string, sobre: Record<string, unknown> = {}) => ({
  id: `chave-f5-${n}`, tenantId: "esc-a", name: "Folha", hint: "c41k_d4d4…d4d4", keyHash: hashDaChave(CHAVE), scopes, environment: "producao",
  expiresAt: null, revokedAt: null, allowedIps: null, lastUsedAt: new Date(), createdAt: new Date("2026-12-01T12:00:00Z"), createdById: "admin-a",
  tenant: { active: true, slug: "esc-a", subscription: { status: "ACTIVE" } }, ...sobre,
});
const pedido = (caminho: string, cabecalhos: Record<string, string> = {}) =>
  new Request(`https://connect.example.test${caminho}`, { headers: { authorization: `Bearer ${CHAVE}`, ...cabecalhos } });
const vinculo = {
  id: "vin-1", personId: "pes-1", companyId: "emp-1", matricula: "000123", categoria: "101", departamento: null, aprendiz: false, funcaoId: "fun-1",
  createdAt: new Date("2026-11-01T00:00:00Z"), updatedAt: new Date("2026-12-01T00:00:00Z"),
  person: {
    name: "Pessoa de Teste", cpf: "123.456.789-09", birthDate: new Date("1990-05-04T00:00:00Z"), admissionDate: new Date("2024-02-01T00:00:00Z"),
    dismissalDate: null as Date | null, employmentStatus: "ATIVO", updatedAt: new Date("2026-12-02T00:00:00Z"),
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  n += 1;
  esquecerContagens();
  m.contarLog.mockResolvedValue(0);
  m.moduloLigado.mockResolvedValue(true);
  m.vinculos.mockResolvedValue([vinculo]);
  noDp.mapa = new Map();
  m.funcoes.mockResolvedValue([{ id: "fun-1", nome: "Auxiliar administrativo", cbo: "411010" }]);
  m.chaveAtualizar.mockResolvedValue({ count: 1 });
  m.chaveCriar.mockResolvedValue({});
  m.credencialAtualizar.mockResolvedValue({ count: 1 });
  m.opsChaveAtualizar.mockResolvedValue({ count: 0 });
});

describe("o dado pessoal à parte", () => {
  it("o CPF mascarado deixa só o meio; com o escopo, sai inteiro", () => {
    expect(mascararCpf("123.456.789-09")).toBe("***.456.789-**");
    expect(cpfNaApi("123.456.789-09", true)).toBe("12345678909");
    expect(cpfNaApi(null, true)).toBeNull();
  });

  it("dp:ler sem dados-pessoais:ler: CPF mascarado e sem a data de nascimento; nada de salário nem conta", async () => {
    m.chave.mockResolvedValue(registro("dp:ler"));
    const r = await listarColaboradores(pedido("/api/v1/dp/colaboradores"));
    expect(r.status).toBe(200);
    const [c] = (await r.json()).data;
    expect(c).toMatchObject({ name: "Pessoa de Teste", cpf: "***.456.789-**", birthDate: null, admissionDate: "2024-02-01", role: { name: "Auxiliar administrativo" } });
    expect(JSON.stringify(c)).not.toMatch(/salario|conta|agencia/i);
    expect(m.vinculos.mock.calls[0][0].where.AND[0]).toEqual({ tenantId: "esc-a" });
  });

  it("com dados-pessoais:ler, o CPF inteiro e a data de nascimento", async () => {
    m.chave.mockResolvedValue(registro("dp:ler,dados-pessoais:ler"));
    const [c] = (await (await listarColaboradores(pedido("/api/v1/dp/colaboradores"))).json()).data;
    expect(c).toMatchObject({ cpf: "12345678909", birthDate: "1990-05-04" });
  });

  it("o CPF do cliente pessoa física nas empresas sai mascarado sem o escopo", async () => {
    m.chave.mockResolvedValue(registro("empresas:ler"));
    m.empresas.mockResolvedValue([{
      id: "e1", number: 1, name: "Pessoa Cliente", displayName: null, tradeName: null, kind: "PESSOA_FISICA", cnpj: "12345678909", status: "ACTIVE",
      taxRegime: null, cnaePrincipal: null, foundationDate: null, city: null, stateCode: null, codMunicipioIbge: null, stateRegistration: null,
      municipalRegistration: null, email: null, phone: null, website: null, parentCompanyId: null, externalId: null,
      createdAt: new Date("2026-11-01T00:00:00Z"), updatedAt: new Date("2026-11-01T00:00:00Z"),
    }]);
    const [e] = (await (await listarEmpresas(pedido("/api/v1/empresas"))).json()).data;
    expect(e).toMatchObject({ cnpj: null, cpf: "***.456.789-**" });
  });

  it("o desligado sai marcado, a situação do dia vem do DP e o updated_since olha também a pessoa (BUG-1273)", async () => {
    m.chave.mockResolvedValue(registro("dp:ler"));
    m.vinculos.mockResolvedValue([
      { ...vinculo, person: { ...vinculo.person, dismissalDate: new Date("2026-12-05T00:00:00Z"), employmentStatus: "DESLIGADO" } },
      { ...vinculo, id: "vin-2", personId: "pes-2" },
    ]);
    noDp.mapa = new Map([["pes-2", "EM_FERIAS"]]);
    const r = await listarColaboradores(pedido("/api/v1/dp/colaboradores?updated_since=2026-12-01T00:00:00-03:00"));
    expect(r.status).toBe(200);
    const [desligado, deFerias] = (await r.json()).data;
    expect(desligado).toMatchObject({ dismissalDate: "2026-12-05", employmentStatus: "DESLIGADO", personUpdatedAt: "2026-12-02T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" });
    expect(deFerias).toMatchObject({ dismissalDate: null, employmentStatus: "EM_FERIAS" });
    const desde = new Date("2026-12-01T03:00:00Z");
    expect(m.vinculos.mock.calls[0][0].where.AND).toContainEqual({ OR: [{ updatedAt: { gte: desde } }, { person: { updatedAt: { gte: desde } } }] });
  });

  it("sem dp:ler é 403 insufficient_scope", async () => {
    m.chave.mockResolvedValue(registro("dados-pessoais:ler"));
    const r = await listarColaboradores(pedido("/api/v1/dp/colaboradores"));
    expect(r.status).toBe(403);
  });
});

describe("tarefas e guias pela chave", () => {
  it("a tarefa do outro escritório é 404; a do escritório traz o ETag", async () => {
    m.chave.mockResolvedValue(registro("tarefas:ler"));
    m.tarefa.mockResolvedValueOnce(null);
    const fora = await verTarefa(pedido("/api/v1/tarefas/tar-do-b"), { params: Promise.resolve({ id: "tar-do-b" }) });
    expect(fora.status).toBe(404);
    expect(m.tarefa.mock.calls[0][0].where).toEqual({ id: "tar-do-b", tenantId: "esc-a" });
    const atualizada = new Date("2026-12-08T10:00:00Z");
    m.tarefa.mockResolvedValueOnce({
      id: "tar-1", number: 77, title: "Folha", pipelineId: "l1", stageId: "c1", priority: 0, startDate: null, dueDate: null, parentItemId: null,
      entityType: "COMPANY", entityId: "emp-1", createdAt: atualizada, updatedAt: atualizada, description: null, stage: { id: "c1", name: "A fazer", type: "NOT_STARTED" },
    });
    const r = await verTarefa(pedido("/api/v1/tarefas/tar-1"), { params: Promise.resolve({ id: "tar-1" }) });
    expect(r.headers.get("ETag")).toBe(etagDaTarefa({ updatedAt: atualizada }));
    expect((await r.json()).companyId).toBe("emp-1");
  });

  it("guias pagas: o filtro vai para o banco junto com o escritório", async () => {
    m.chave.mockResolvedValue(registro("guias:ler"));
    m.guias.mockResolvedValue([]);
    await listarGuias(pedido("/api/v1/guias?situacao=paga&competencia=2026-11"));
    expect(m.guias.mock.calls[0][0].where.AND).toEqual(expect.arrayContaining([{ tenantId: "esc-a" }, { competencia: "2026-11" }, { pagaEm: { not: null } }]));
  });
});

describe("a chave única do Ops", () => {
  const pedidoDoOps = (token: string) => new Request("https://connect.example.test/api/ops/eventos", { method: "POST", headers: { authorization: `Bearer ${token}` } });

  it("a c41k_ com ops:* vale no /api/ops, como compartilhada e conferida pela trava", async () => {
    m.chave.mockResolvedValue({ id: "k1", tenantId: "esc-a", scopes: "ops:*", revokedAt: null, expiresAt: null, allowedIps: null, tenant: { active: true, subscription: { status: "ACTIVE" } } });
    const w = await autenticarWatcher(pedidoDoOps(CHAVE));
    expect(w).toMatchObject({ tenantId: "esc-a", compartilhado: true, credentialId: "k1", origem: "api_key", tokenHash: hashDaChave(CHAVE) });
  });

  it("sem o escopo ops:*, ou revogada, é 401", async () => {
    m.chave.mockResolvedValue({ id: "k1", tenantId: "esc-a", scopes: "empresas:ler", revokedAt: null, expiresAt: null, allowedIps: null, tenant: { active: true, subscription: null } });
    await expect(autenticarWatcher(pedidoDoOps(CHAVE))).rejects.toMatchObject({ status: 401 });
    m.chave.mockResolvedValue({ id: "k1", tenantId: "esc-a", scopes: "ops:*", revokedAt: new Date(), expiresAt: null, allowedIps: null, tenant: { active: true, subscription: null } });
    await expect(autenticarWatcher(pedidoDoOps(CHAVE))).rejects.toMatchObject({ status: 401 });
  });

  it("gerar de novo no Ops revoga a cópia antiga e cria a nova, com ops:*", async () => {
    await espelharTokenDoOps("esc-a", "hash-velho", "hash-novo", "Ops Center (chave do escritório)");
    expect(m.chaveAtualizar).toHaveBeenCalledWith({ where: { tenantId: "esc-a", keyHash: "hash-velho", revokedAt: null }, data: { revokedAt: expect.any(Date) } });
    expect(m.chaveCriar.mock.calls[0][0].data).toMatchObject({ tenantId: "esc-a", keyHash: "hash-novo", scopes: "ops:*", hint: "ops_…" });
  });

  it("revogar a cópia derruba o token ops_ de mesmo hash, só no escritório dela", async () => {
    await revogarOpsDaCopia("esc-a", "hash-x");
    expect(m.credencialAtualizar).toHaveBeenCalledWith({ where: { tenantId: "esc-a", tokenHash: "hash-x" }, data: { tokenHash: null, version: { increment: 1 } } });
    expect(m.opsChaveAtualizar).toHaveBeenCalledWith({ where: { tenantId: "esc-a", tokenHash: "hash-x" }, data: { tokenHash: null, version: { increment: 1 } } });
  });
});
