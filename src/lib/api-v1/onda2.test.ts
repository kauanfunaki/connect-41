import { beforeEach, describe, expect, it, vi } from "vitest";

// A escrita da fase 2 com a chave do escritório (08/12/2026, FUN-1217), da rota
// ao banco de mentira: sem Idempotency-Key é 428; a repetição devolve a resposta
// guardada sem gravar de novo; a mesma chave com outro corpo é 409; o chamado e
// a tarefa de outro escritório são 404; o If-Match velho é 412 com o ETag de
// agora; e a escrita pede o escopo e o módulo API (escrita).

const m = vi.hoisted(() => ({
  chave: vi.fn(), usoDaChave: vi.fn(), log: vi.fn(), contarLog: vi.fn(), moduloLigado: vi.fn(),
  idemAchar: vi.fn(), idemCriar: vi.fn(), idemAtualizar: vi.fn(), idemApagar: vi.fn(),
  pessoa: vi.fn(), criarPessoa: vi.fn(), acharPessoa: vi.fn(), setores: vi.fn(), chamado: vi.fn(), rascunho: vi.fn(), apagarRascunho: vi.fn(), comentario: vi.fn(),
  tarefa: vi.fn(), tarefaAtualizar: vi.fn(), lista: vi.fn(), coluna: vi.fn(), atividade: vi.fn(),
  finalizar: vi.fn(), comentar: vi.fn(), config: vi.fn(), poderes: vi.fn(), auditoria: vi.fn(), auditoriaCriar: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    apiKey: { findUnique: m.chave, updateMany: m.usoDaChave },
    apiRequestLog: { create: m.log, count: m.contarLog },
    apiIdempotencyKey: { findUnique: m.idemAchar, create: m.idemCriar, updateMany: m.idemAtualizar, deleteMany: m.idemApagar },
    user: { findFirst: m.pessoa, create: m.criarPessoa, findUnique: m.acharPessoa },
    sector: { findMany: m.setores },
    helpdeskTicket: { findFirst: m.chamado },
    helpdeskDraft: { create: m.rascunho, deleteMany: m.apagarRascunho },
    helpdeskComment: { findFirst: m.comentario },
    pipelineItem: { findFirst: m.tarefa, updateMany: m.tarefaAtualizar },
    pipeline: { findFirst: m.lista },
    pipelineStage: { findFirst: m.coluna },
    activity: { create: m.atividade },
    auditLog: { create: m.auditoriaCriar },
  }),
}));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: m.moduloLigado }));
vi.mock("@/lib/chamados/contexto", () => ({ configDoHelpdesk: m.config }));
vi.mock("@/lib/chamados/comandos", () => ({ finalizarRascunho: m.finalizar, comentar: m.comentar, json: (v: unknown) => v }));
vi.mock("@/lib/kanban/permissaoDoEspacoServidor", () => ({ poderesNaLista: m.poderes }));
vi.mock("@/lib/drive/servidor", () => ({ armazenamentoDoDrive: {}, guardarArquivo: vi.fn(), pastaParaAEquipe: vi.fn(async () => null) }));

import { POST as abrirChamado } from "@/app/api/v1/chamados/route";
import { POST as comentarChamado } from "@/app/api/v1/chamados/[id]/comentarios/route";
import { POST as enviarArquivo } from "@/app/api/v1/arquivos/route";
import { PATCH as moverTarefa } from "@/app/api/v1/tarefas/[id]/situacao/route";
import { hashDaChave } from "@/lib/chaves-api/servidor";
import { logAudit } from "@/lib/audit";
import { esquecerContagens } from "./limite";
import { comChamadaEmCurso } from "./chamadaEmCurso";
import { erroDoComando } from "./escrita";
import { ErroApi } from "./erros";
import { etagDaTarefa, ifMatchConfere, impressaoDoPedido, jsonCanonico, lerChaveDeIdempotencia } from "./onda2/regras";

// Montada na hora: chave literal em teste barra o PR na varredura de segredos.
const CHAVE_A = `c41k_${"b2".repeat(32)}`;
let contador = 0;
const TODOS = "chamados:ler,chamados:escrever,arquivos:escrever,tarefas:escrever";

function registroDaChave(sobre: Record<string, unknown> = {}) {
  return {
    id: `chave-esc-${contador}`, tenantId: "esc-a", name: "ERP do escritório", hint: "c41k_b2b2…b2b2", keyHash: hashDaChave(CHAVE_A),
    scopes: TODOS, environment: "producao", expiresAt: null, revokedAt: null, allowedIps: null, lastUsedAt: new Date(),
    createdAt: new Date("2026-12-01T12:00:00Z"), createdById: "admin-a", tenant: { active: true, subscription: { status: "ACTIVE" } },
    ...sobre,
  };
}
const pedido = (caminho: string, init: { method: string; corpo?: unknown; cabecalhos?: Record<string, string> }) =>
  new Request(`https://connect.example.test${caminho}`, {
    method: init.method,
    headers: { authorization: `Bearer ${CHAVE_A}`, "content-type": "application/json", ...init.cabecalhos },
    body: init.corpo === undefined ? undefined : JSON.stringify(init.corpo),
  });
const comId = (id: string) => ({ params: Promise.resolve({ id }) });
const CORPO = { description: "A nota do fornecedor não chegou", requesterSector: "fiscal" };
const chamadoGravado = {
  id: "cham-1", number: 45, title: "A nota do fornecedor não chegou", status: "AGUARDANDO_TRIAGEM", priority: "MEDIA", requesterSectorCode: "fiscal",
  handlingSectorCode: "tech", approvalStatus: "NOT_REQUIRED", createdAt: new Date("2026-12-08T10:00:00Z"), updatedAt: new Date("2026-12-08T10:00:00Z"),
  closedAt: null, finalizedAt: null, category: { id: "cat-1", name: "A classificar" }, description: "A nota do fornecedor não chegou",
};

beforeEach(() => {
  vi.clearAllMocks();
  contador += 1;
  esquecerContagens();
  m.chave.mockResolvedValue(registroDaChave());
  m.usoDaChave.mockResolvedValue({ count: 1 });
  m.contarLog.mockResolvedValue(0);
  m.moduloLigado.mockResolvedValue(true);
  m.idemAchar.mockResolvedValue(null);
  m.idemCriar.mockResolvedValue({});
  m.idemAtualizar.mockResolvedValue({ count: 1 });
  m.idemApagar.mockResolvedValue({ count: 1 });
  // O usuário técnico "Integração" (FUN-1217) já existe em cada escritório: "integ-<escritório>".
  m.pessoa.mockImplementation(async (a: { where: { tenantId: string; technical?: boolean } }) => (a.where.technical ? { id: `integ-${a.where.tenantId}` } : null));
  m.acharPessoa.mockResolvedValue({ name: "Admin", technical: false });
  m.setores.mockResolvedValue([{ code: "fiscal" }, { code: "dp" }, { code: "tech" }]);
  m.config.mockResolvedValue({ enabled: true, sectorCode: "tech", sectorCodes: ["tech"] });
  m.rascunho.mockResolvedValue({ id: "rasc-1", version: 0 });
  m.apagarRascunho.mockResolvedValue({ count: 1 });
  m.finalizar.mockResolvedValue({ ticketId: "cham-1", numero: 45 });
  m.chamado.mockResolvedValue(chamadoGravado);
  m.poderes.mockResolvedValue({ editar: true });
});

describe("as regras sem banco", () => {
  it("o corpo com os campos em outra ordem é o mesmo pedido; outro corpo, outra impressão", () => {
    expect(jsonCanonico({ b: 1, a: { d: 2, c: 3 } })).toBe(jsonCanonico({ a: { c: 3, d: 2 }, b: 1 }));
    expect(impressaoDoPedido("POST", "/x", jsonCanonico({ a: 1 }))).not.toBe(impressaoDoPedido("POST", "/x", jsonCanonico({ a: 2 })));
  });

  it("sem Idempotency-Key é 428; com espaço, 422", () => {
    expect(() => lerChaveDeIdempotencia(new Headers())).toThrow(expect.objectContaining({ code: "precondition_required", status: 428 }));
    expect(() => lerChaveDeIdempotencia(new Headers({ "idempotency-key": "com espaco no meio" }))).toThrow(expect.objectContaining({ code: "validation_error" }));
    expect(lerChaveDeIdempotencia(new Headers({ "idempotency-key": " erp-pedido-81723 " }))).toBe("erp-pedido-81723");
  });

  it("o If-Match aceita o ETag fraco e a lista, e não aceita o *", () => {
    const etag = etagDaTarefa({ updatedAt: new Date("2026-12-08T10:00:00Z") });
    expect(ifMatchConfere(`W/${etag}`, etag)).toBe(true);
    expect(ifMatchConfere(`"velho", ${etag}`, etag)).toBe(true);
    expect(ifMatchConfere("*", etag)).toBe(false);
  });

  it("o erro do comando da tela vira o código da v1", () => {
    expect(erroDoComando(new Error("Chamado não encontrado."))).toMatchObject({ code: "not_found" });
    expect(erroDoComando(new Error("O chamado ou rascunho mudou. Atualize a página para continuar."))).toMatchObject({ code: "conflict" });
    expect(erroDoComando(new Error("Setor solicitante não autorizado."))).toMatchObject({ code: "validation_error", status: 422 });
    const banco = new TypeError("falha do banco");
    expect(erroDoComando(banco)).toBe(banco);
  });
});

describe("abrir chamado com Idempotency-Key", () => {
  it("sem Idempotency-Key responde 428, sem gravar", async () => {
    const r = await abrirChamado(pedido("/api/v1/chamados", { method: "POST", corpo: CORPO }));
    expect(r.status).toBe(428);
    expect((await r.json()).error.code).toBe("precondition_required");
    expect(m.finalizar).not.toHaveBeenCalled();
  });

  it("abre (201), guarda a resposta e grava a Auditoria pelo comando da tela", async () => {
    const r = await abrirChamado(pedido("/api/v1/chamados", { method: "POST", corpo: CORPO, cabecalhos: { "idempotency-key": "erp-1" } }));
    expect(r.status).toBe(201);
    const corpo = await r.json();
    expect(corpo).toMatchObject({ id: "cham-1", number: 45, status: "AGUARDANDO_TRIAGEM" });
    // O rascunho nasce no escritório da chave, no nome da Integração (FUN-1217).
    expect(m.rascunho.mock.calls[0][0].data).toMatchObject({ tenantId: "esc-a", createdById: "integ-esc-a" });
    expect(m.idemCriar.mock.calls[0][0].data).toMatchObject({ tenantId: "esc-a", idemKey: "erp-1", route: "/api/v1/chamados" });
    expect(JSON.parse(m.idemAtualizar.mock.calls[0][0].data.responseBody)).toMatchObject({ id: "cham-1" });
    expect(r.headers.get("Idempotent-Replayed")).toBeNull();
  });

  it("a repetição com o mesmo corpo devolve a resposta guardada, sem abrir outro", async () => {
    const impressao = impressaoDoPedido("POST", "/api/v1/chamados", jsonCanonico(CORPO));
    m.idemAchar.mockResolvedValue({ requestHash: impressao, status: 201, responseBody: JSON.stringify({ id: "cham-1" }), expiresAt: new Date(Date.now() + 3600_000) });
    const r = await abrirChamado(pedido("/api/v1/chamados", { method: "POST", corpo: { requesterSector: "fiscal", description: CORPO.description }, cabecalhos: { "idempotency-key": "erp-1" } }));
    expect(r.status).toBe(201);
    expect(r.headers.get("Idempotent-Replayed")).toBe("true");
    expect(await r.json()).toEqual({ id: "cham-1" });
    expect(m.finalizar).not.toHaveBeenCalled();
  });

  it("a mesma Idempotency-Key com outro corpo é 409 idempotency_conflict", async () => {
    m.idemAchar.mockResolvedValue({ requestHash: "outro", status: 201, responseBody: "{}", expiresAt: new Date(Date.now() + 3600_000) });
    const r = await abrirChamado(pedido("/api/v1/chamados", { method: "POST", corpo: CORPO, cabecalhos: { "idempotency-key": "erp-1" } }));
    expect(r.status).toBe(409);
    expect((await r.json()).error.code).toBe("idempotency_conflict");
  });

  it("a gravação recusada solta a reserva e apaga o rascunho: o mesmo valor pode tentar de novo", async () => {
    m.finalizar.mockRejectedValue(new Error("Setor solicitante não autorizado."));
    const r = await abrirChamado(pedido("/api/v1/chamados", { method: "POST", corpo: CORPO, cabecalhos: { "idempotency-key": "erp-2" } }));
    expect(r.status).toBe(422);
    expect(m.apagarRascunho).toHaveBeenCalledWith({ where: { id: "rasc-1", tenantId: "esc-a", submittedAt: null } });
    expect(m.idemApagar).toHaveBeenCalledWith({ where: { tenantId: "esc-a", idemKey: "erp-2", status: null } });
  });

  it("sem o escopo de escrita é 403 insufficient_scope; com o módulo API (escrita) desligado, 403 module_disabled", async () => {
    m.chave.mockResolvedValue(registroDaChave({ scopes: "chamados:ler" }));
    const semEscopo = await abrirChamado(pedido("/api/v1/chamados", { method: "POST", corpo: CORPO, cabecalhos: { "idempotency-key": "erp-3" } }));
    expect(semEscopo.status).toBe(403);
    expect((await semEscopo.json()).error.code).toBe("insufficient_scope");

    m.chave.mockResolvedValue(registroDaChave());
    m.moduloLigado.mockImplementation(async (_t: string, modulo: string) => modulo !== "api_escrita");
    const desligado = await abrirChamado(pedido("/api/v1/chamados", { method: "POST", corpo: CORPO, cabecalhos: { "idempotency-key": "erp-3" } }));
    expect(desligado.status).toBe(403);
    expect((await desligado.json()).error.code).toBe("module_disabled");
    expect(m.finalizar).not.toHaveBeenCalled();
  });

  it("quem criou a chave foi rebaixado (ou saiu): a escrita segue, como a Integração, com a coordenação dos setores ativos", async () => {
    // A pessoa que criou a chave nem é consultada: só o técnico do escritório.
    m.pessoa.mockImplementation(async (a: { where: { id?: string; tenantId: string; technical?: boolean } }) =>
      a.where.technical ? { id: `integ-${a.where.tenantId}` } : { id: "admin-a", active: false, role: "SECTOR_USER", sectors: [] });
    const r = await abrirChamado(pedido("/api/v1/chamados", { method: "POST", corpo: CORPO, cabecalhos: { "idempotency-key": "erp-4" } }));
    expect(r.status).toBe(201);
    expect(m.pessoa.mock.calls.every(([a]) => a.where.technical === true)).toBe(true);
    const contexto = m.finalizar.mock.calls[0][0] as { ctx: { userId: string; tenantId: string; role: string; sectors: string[] } };
    expect(contexto.ctx).toMatchObject({ userId: "integ-esc-a", tenantId: "esc-a", role: "SECTOR_ADMIN" });
    expect(contexto.ctx.sectors).toEqual(expect.arrayContaining(["fiscal", "dp", "tech"]));
    expect(m.setores.mock.calls[0][0].where).toEqual({ tenantId: "esc-a", active: true });
  });

  it("a chave de antes do técnico: a primeira gravação cria a Integração do escritório, inativa e sem senha", async () => {
    m.pessoa.mockResolvedValue(null);
    m.criarPessoa.mockResolvedValue({ id: "integ-nova" });
    const r = await abrirChamado(pedido("/api/v1/chamados", { method: "POST", corpo: CORPO, cabecalhos: { "idempotency-key": "erp-6" } }));
    expect(r.status).toBe(201);
    expect(m.criarPessoa).toHaveBeenCalledTimes(1);
    expect(m.criarPessoa.mock.calls[0][0].data).toMatchObject({ tenantId: "esc-a", name: "Integração", technical: true, active: false, role: "SECTOR_ADMIN" });
    expect(m.rascunho.mock.calls[0][0].data).toMatchObject({ createdById: "integ-nova" });
  });

  it("campo desconhecido no corpo é 422", async () => {
    const r = await abrirChamado(pedido("/api/v1/chamados", { method: "POST", corpo: { ...CORPO, tenantId: "esc-b" }, cabecalhos: { "idempotency-key": "erp-5" } }));
    expect(r.status).toBe(422);
    expect((await r.json()).error.message).toContain("tenantId");
  });
});

describe("isolamento entre escritórios na escrita", () => {
  it("a chave do B age como a Integração do B: o técnico do A nunca grava no B", async () => {
    m.chave.mockResolvedValue(registroDaChave({ tenantId: "esc-b", createdById: "admin-b" }));
    const r = await abrirChamado(pedido("/api/v1/chamados", { method: "POST", corpo: CORPO, cabecalhos: { "idempotency-key": "iso-1" } }));
    expect(r.status).toBe(201);
    // O técnico é procurado (e seria criado) só no escritório da chave.
    expect(m.pessoa.mock.calls.map(([a]) => a.where)).toEqual([{ tenantId: "esc-b", technical: true }]);
    expect(m.rascunho.mock.calls[0][0].data).toMatchObject({ tenantId: "esc-b", createdById: "integ-esc-b" });
    expect((m.finalizar.mock.calls[0][0] as { ctx: { userId: string; tenantId: string } }).ctx).toMatchObject({ userId: "integ-esc-b", tenantId: "esc-b" });
    expect(m.setores.mock.calls[0][0].where).toEqual({ tenantId: "esc-b", active: true });
  });

  it("comentar no chamado do B: a consulta é pelo escritório da chave, 404, e nada é gravado", async () => {
    m.chamado.mockResolvedValue(null);
    const r = await comentarChamado(
      pedido("/api/v1/chamados/cham-do-b/comentarios", { method: "POST", corpo: { body: "Olá" }, cabecalhos: { "idempotency-key": "c-1" } }),
      comId("cham-do-b"),
    );
    expect(r.status).toBe(404);
    expect(m.chamado.mock.calls[0][0].where).toEqual({ id: "cham-do-b", tenantId: "esc-a" });
    expect(m.comentar).not.toHaveBeenCalled();
  });

  it("mover a tarefa do B: 404, sem gravar", async () => {
    m.tarefa.mockResolvedValue(null);
    const r = await moverTarefa(
      pedido("/api/v1/tarefas/tar-do-b/situacao", { method: "PATCH", corpo: { stageId: "col-1" }, cabecalhos: { "if-match": "\"t0\"" } }),
      comId("tar-do-b"),
    );
    expect(r.status).toBe(404);
    expect(m.tarefa.mock.calls[0][0].where).toEqual({ id: "tar-do-b", tenantId: "esc-a" });
    expect(m.tarefaAtualizar).not.toHaveBeenCalled();
  });

  it("enviar para a pasta do B: 404 (a pasta é procurada no escritório da chave)", async () => {
    const form = new FormData();
    form.set("pasta", "pasta-do-b");
    form.set("arquivo", new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "nota.pdf", { type: "application/pdf" }));
    const r = await enviarArquivo(new Request("https://connect.example.test/api/v1/arquivos", {
      method: "POST", headers: { authorization: `Bearer ${CHAVE_A}`, "idempotency-key": "arq-1" }, body: form,
    }));
    expect(r.status).toBe(404);
  });
});

describe("mover tarefa com If-Match", () => {
  const atualizada = new Date("2026-12-08T10:00:00Z");
  const tarefa = (sobre: Record<string, unknown> = {}) => ({
    id: "tar-1", number: 77, title: "Conferir a folha", pipelineId: "lista-1", stageId: "col-1", updatedAt: atualizada,
    serviceRequestId: null, processId: null, stage: { id: "col-1", name: "A fazer", type: "NOT_STARTED" }, ...sobre,
  });
  beforeEach(() => {
    m.tarefa.mockResolvedValue(tarefa());
    m.lista.mockResolvedValue({ id: "lista-1", sectorCode: "dp", spaceId: "esp-1" });
    m.coluna.mockResolvedValue({ id: "col-2", name: "Feito" });
    m.tarefaAtualizar.mockResolvedValue({ count: 1 });
  });

  it("sem If-Match é 428", async () => {
    const r = await moverTarefa(pedido("/api/v1/tarefas/tar-1/situacao", { method: "PATCH", corpo: { stageId: "col-2" } }), comId("tar-1"));
    expect(r.status).toBe(428);
  });

  it("o If-Match velho é 412, com o ETag de agora no cabeçalho", async () => {
    const r = await moverTarefa(pedido("/api/v1/tarefas/tar-1/situacao", { method: "PATCH", corpo: { stageId: "col-2" }, cabecalhos: { "if-match": "\"tvelho\"" } }), comId("tar-1"));
    expect(r.status).toBe(412);
    expect(r.headers.get("ETag")).toBe(etagDaTarefa({ updatedAt: atualizada }));
    expect(m.tarefaAtualizar).not.toHaveBeenCalled();
  });

  it("com o If-Match certo, move só se a tarefa ainda é a lida, registra a atividade e devolve o ETag novo", async () => {
    const depois = new Date("2026-12-08T10:05:00Z");
    m.tarefa.mockResolvedValueOnce(tarefa()).mockResolvedValueOnce(tarefa({ stageId: "col-2", updatedAt: depois, stage: { id: "col-2", name: "Feito", type: "DONE" } }));
    const r = await moverTarefa(
      pedido("/api/v1/tarefas/tar-1/situacao", { method: "PATCH", corpo: { stageId: "col-2" }, cabecalhos: { "if-match": etagDaTarefa({ updatedAt: atualizada }) } }),
      comId("tar-1"),
    );
    expect(r.status).toBe(200);
    expect(m.tarefaAtualizar.mock.calls[0][0].where).toEqual({ id: "tar-1", tenantId: "esc-a", updatedAt: atualizada, stageId: "col-1" });
    expect(m.atividade.mock.calls[0][0].data).toMatchObject({ tenantId: "esc-a", userId: "integ-esc-a", type: "STATUS_CHANGE" });
    expect(r.headers.get("ETag")).toBe(etagDaTarefa({ updatedAt: depois }));
    expect((await r.json()).stage).toEqual({ id: "col-2", name: "Feito", type: "DONE" });
  });

  it("a tarefa de uma solicitação não se move pela API (409)", async () => {
    m.tarefa.mockResolvedValue(tarefa({ serviceRequestId: "sol-1" }));
    const r = await moverTarefa(
      pedido("/api/v1/tarefas/tar-1/situacao", { method: "PATCH", corpo: { stageId: "col-2" }, cabecalhos: { "if-match": etagDaTarefa({ updatedAt: atualizada }) } }),
      comId("tar-1"),
    );
    expect(r.status).toBe(409);
  });
});

describe("a Auditoria da escrita leva a chave e o requestId", () => {
  it("o logAudit dentro da chamada em curso grava o nome da chave e o requestId nos detalhes", async () => {
    await comChamadaEmCurso({ chaveId: "chave-1", chaveNome: "ERP do escritório", requestId: "req_x" }, () =>
      logAudit({ tenantId: "esc-a", userId: "admin-a", action: "helpdesk.created", metadata: { numero: 45 }, origem: null }),
    );
    expect(m.auditoriaCriar.mock.calls[0][0].data.metadata).toEqual({ numero: 45, chaveApi: "ERP do escritório", chaveApiId: "chave-1", requestId: "req_x" });
    await logAudit({ tenantId: "esc-a", userId: "admin-a", action: "helpdesk.created", metadata: { numero: 46 }, origem: null });
    expect(m.auditoriaCriar.mock.calls[1][0].data.metadata).toEqual({ numero: 46 });
  });

  it("a linha da Integração leva o nome da chave: \"Integração (chave …)\"", async () => {
    m.acharPessoa.mockResolvedValue({ name: "Integração", technical: true });
    await comChamadaEmCurso({ chaveId: "chave-1", chaveNome: "ERP do escritório", requestId: "req_y" }, () =>
      logAudit({ tenantId: "esc-a", userId: "integ-esc-a", action: "helpdesk.created", metadata: { numero: 47 }, origem: null }),
    );
    expect(m.auditoriaCriar.mock.calls[0][0].data).toMatchObject({ userId: "integ-esc-a", actorName: "Integração (chave ERP do escritório)" });
  });

  it("ErroApi do erroDoComando é o próprio", () => {
    const e = new ErroApi("not_found", "x");
    expect(erroDoComando(e)).toBe(e);
  });
});
