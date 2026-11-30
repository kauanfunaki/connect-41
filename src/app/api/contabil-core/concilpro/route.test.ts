import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({
  ctx: { tenantId: "t1", userId: "u1" } as { tenantId: string | null; userId: string | null },
  pode: vi.fn(),
  audit: vi.fn(),
  after: vi.fn(),
  enviarArquivo: vi.fn(),
  processarArquivo: vi.fn(),
  listarArquivos: vi.fn(),
  statusDoArquivo: vi.fn(),
  resumoDoArquivo: vi.fn(),
  listarFornecedores: vi.fn(),
  fornecedorDetalhado: vi.fn(),
  conciliacaoFifo: vi.fn(),
  listarDivergencias: vi.fn(),
  exportarExcel: vi.fn(),
  exportarLancamentos: vi.fn(),
}));
vi.mock("@/lib/auth/context", () => ({ getAuthContext: async () => m.ctx }));
vi.mock("@/lib/auth/modulo", () => ({ podeNoModulo: m.pode }));
vi.mock("@/lib/audit", () => ({ logAudit: m.audit }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: m.after }));
vi.mock("@/lib/contabil-core/servidor/concilpro", () => ({
  enviarArquivo: m.enviarArquivo,
  processarArquivo: m.processarArquivo,
  listarArquivos: m.listarArquivos,
  statusDoArquivo: m.statusDoArquivo,
  resumoDoArquivo: m.resumoDoArquivo,
  listarFornecedores: m.listarFornecedores,
  fornecedorDetalhado: m.fornecedorDetalhado,
  conciliacaoFifo: m.conciliacaoFifo,
  listarDivergencias: m.listarDivergencias,
  exportarExcel: m.exportarExcel,
  exportarLancamentos: m.exportarLancamentos,
}));
const upload = await import("./upload/route");
const arquivos = await import("./arquivos/route");
const status = await import("./arquivos/[arquivoId]/status/route");
const resumo = await import("./resumo/[arquivoId]/route");
const fornecedores = await import("./fornecedores/route");
const fornecedor = await import("./fornecedores/[fornecedorId]/route");
const fifo = await import("./fornecedores/[fornecedorId]/conciliacao-fifo/route");
const divergencias = await import("./divergencias/route");
const excel = await import("./export/excel/[arquivoId]/route");
const lancamentos = await import("./export/lancamentos/[arquivoId]/route");
const { ACOES_AUDITADAS_NA_ROTA } = await import("@/lib/contabil-core/concilpro/rotaDoConcilpro");

// As rotas do ConcilPro (Fase D3b): permissão (ver para ler e exportar, agir para enviar), a empresa e os ids
// conferidos antes do serviço, as recusas do original (404, 400 do arquivo já importado, 413 do arquivo grande,
// 422 dos parâmetros), o processamento depois da resposta, a auditoria do envio e as exportações como anexo.

const EMPRESA = "00000000-0000-4000-8000-000000000001";
const ARQUIVO = "00000000-0000-4000-8000-000000000002";
const FORNECEDOR = "00000000-0000-4000-8000-000000000003";
const BASE = "http://connect/api/contabil-core/concilpro";
const noArquivo = { params: Promise.resolve({ arquivoId: ARQUIVO }) };
const noFornecedor = { params: Promise.resolve({ fornecedorId: FORNECEDOR }) };
const get = (url: string) => new NextRequest(url);
function envio(campos: Record<string, string | File>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(campos)) form.set(k, v);
  return new NextRequest(`${BASE}/upload`, { method: "POST", body: form });
}
const pdf = () => new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], "razao.pdf", { type: "application/pdf" });
const auditoria = { entidade: "CoreConcilproArquivo", entidadeId: ARQUIVO, acao: "contabil.core.concilpro.arquivo.enviado", dados: { arquivo_id: ARQUIVO } };

beforeEach(() => {
  vi.clearAllMocks();
  m.ctx = { tenantId: "t1", userId: "u1" };
  m.pode.mockResolvedValue(true);
  m.enviarArquivo.mockResolvedValue({ ok: true, valor: { resposta: { arquivoId: ARQUIVO, status: "PROCESSANDO", message: "Arquivo recebido." }, processar: true, auditoria } });
  m.listarArquivos.mockResolvedValue({ ok: true, valor: [{ id: ARQUIVO }] });
  m.statusDoArquivo.mockResolvedValue({ ok: true, valor: { id: ARQUIVO, status: "CONCLUIDO" } });
  m.resumoDoArquivo.mockResolvedValue({ ok: false, erro: "Arquivo não encontrado", codigo: "NAO_ENCONTRADA" });
  m.listarFornecedores.mockResolvedValue({ ok: true, valor: [] });
  m.fornecedorDetalhado.mockResolvedValue({ ok: false, erro: "Fornecedor não encontrado", codigo: "NAO_ENCONTRADA" });
  m.conciliacaoFifo.mockResolvedValue({ ok: true, valor: { conciliacao: [] } });
  m.listarDivergencias.mockResolvedValue({ ok: true, valor: [] });
  m.exportarExcel.mockResolvedValue({ ok: true, valor: { bytes: new Uint8Array([0x50, 0x4b]), tipoDeMidia: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", nome: "conciliacao_completo.xlsx" } });
  m.exportarLancamentos.mockResolvedValue({ ok: true, valor: { bytes: new TextEncoder().encode("x"), tipoDeMidia: "text/plain; charset=utf-8", nome: `lancamentos_importacao_${ARQUIVO}.txt` } });
});

it("sem sessão é 401 em todas as rotas, e nenhuma chega ao serviço (o original deixou as 9 abertas até 03/08)", async () => {
  m.ctx = { tenantId: null, userId: null };
  const respostas = await Promise.all([
    arquivos.GET(get(`${BASE}/arquivos?empresa=${EMPRESA}`)),
    status.GET(get(`${BASE}/arquivos/${ARQUIVO}/status?empresa=${EMPRESA}`), noArquivo),
    resumo.GET(get(`${BASE}/resumo/${ARQUIVO}?empresa=${EMPRESA}`), noArquivo),
    fornecedores.GET(get(`${BASE}/fornecedores?empresa=${EMPRESA}&arquivo=${ARQUIVO}`)),
    fornecedor.GET(get(`${BASE}/fornecedores/${FORNECEDOR}?empresa=${EMPRESA}`), noFornecedor),
    fifo.GET(get(`${BASE}/fornecedores/${FORNECEDOR}/conciliacao-fifo?empresa=${EMPRESA}`), noFornecedor),
    divergencias.GET(get(`${BASE}/divergencias?empresa=${EMPRESA}&arquivo=${ARQUIVO}`)),
    excel.GET(get(`${BASE}/export/excel/${ARQUIVO}?empresa=${EMPRESA}`), noArquivo),
    lancamentos.GET(get(`${BASE}/export/lancamentos/${ARQUIVO}?empresa=${EMPRESA}`), noArquivo),
    upload.POST(envio({ empresa: EMPRESA, arquivo: pdf() })),
  ]);
  expect(respostas.map((r) => r.status)).toEqual(Array(10).fill(401));
  const excelSemAuth = await respostas[7].arrayBuffer();
  expect(new Uint8Array(excelSemAuth).slice(0, 2)).not.toEqual(new Uint8Array([0x50, 0x4b]));
  for (const f of Object.values(m)) if (typeof f === "function" && "mock" in f && f !== m.pode && f !== m.audit && f !== m.after) expect(f).not.toHaveBeenCalled();
});

it("ver lê e exporta; enviar pede agir (concilpro.read × concilpro.execute)", async () => {
  m.pode.mockImplementation(async (_c: unknown, _m: string, nivel: string) => nivel === "ver");
  expect((await arquivos.GET(get(`${BASE}/arquivos?empresa=${EMPRESA}`))).status).toBe(200);
  expect((await excel.GET(get(`${BASE}/export/excel/${ARQUIVO}?empresa=${EMPRESA}`), noArquivo)).status).toBe(200);
  const r = await upload.POST(envio({ empresa: EMPRESA, arquivo: pdf() }));
  expect(r.status).toBe(403);
  expect(m.enviarArquivo).not.toHaveBeenCalled();
  expect(m.pode).toHaveBeenCalledWith(expect.anything(), "contabil_core", "agir");
});

it("a empresa e os ids são conferidos antes do serviço", async () => {
  expect((await arquivos.GET(get(`${BASE}/arquivos?empresa=nada`))).status).toBe(400);
  expect((await resumo.GET(get(`${BASE}/resumo/1?empresa=${EMPRESA}`), { params: Promise.resolve({ arquivoId: "1" }) })).status).toBe(404);
  expect((await fornecedor.GET(get(`${BASE}/fornecedores/x?empresa=${EMPRESA}`), { params: Promise.resolve({ fornecedorId: "x" }) })).status).toBe(404);
  expect((await fornecedores.GET(get(`${BASE}/fornecedores?empresa=${EMPRESA}`))).status).toBe(422);
  expect((await divergencias.GET(get(`${BASE}/divergencias?empresa=${EMPRESA}&arquivo=1`))).status).toBe(422);
  expect((await upload.POST(envio({ empresa: "x", arquivo: pdf() }))).status).toBe(400);
  expect((await upload.POST(envio({ empresa: EMPRESA }))).status).toBe(400);
  expect(m.resumoDoArquivo).not.toHaveBeenCalled();
  expect(m.fornecedorDetalhado).not.toHaveBeenCalled();
  expect(m.listarFornecedores).not.toHaveBeenCalled();
  expect(m.enviarArquivo).not.toHaveBeenCalled();
});

it("as consultas passam a empresa e o tenant da sessão e respondem com a chave de cada uma", async () => {
  const r = await arquivos.GET(get(`${BASE}/arquivos?empresa=${EMPRESA}`));
  expect(await r.json()).toEqual({ ok: true, arquivos: [{ id: ARQUIVO }] });
  expect(r.headers.get("Cache-Control")).toBe("no-store");
  expect(m.listarArquivos).toHaveBeenCalledWith({ tenantId: "t1", empresaId: EMPRESA });
  await fornecedores.GET(get(`${BASE}/fornecedores?empresa=${EMPRESA}&arquivo_id=${ARQUIVO}&status=EM_ABERTO&skip=10&limit=20`));
  expect(m.listarFornecedores).toHaveBeenCalledWith({ tenantId: "t1", empresaId: EMPRESA }, { arquivoId: ARQUIVO, status: "EM_ABERTO", skip: 10, limit: 20 });
  await fornecedores.GET(get(`${BASE}/fornecedores?empresa=${EMPRESA}&arquivo=${ARQUIVO}`));
  expect(m.listarFornecedores).toHaveBeenLastCalledWith({ tenantId: "t1", empresaId: EMPRESA }, { arquivoId: ARQUIVO, status: null, skip: 0, limit: 500 });
  expect((await fornecedores.GET(get(`${BASE}/fornecedores?empresa=${EMPRESA}&arquivo=${ARQUIVO}&skip=-1`))).status).toBe(422);
  const s = await status.GET(get(`${BASE}/arquivos/${ARQUIVO}/status?empresa=${EMPRESA}`), noArquivo);
  expect(await s.json()).toEqual({ ok: true, arquivo: { id: ARQUIVO, status: "CONCLUIDO" } });
  const f = await fifo.GET(get(`${BASE}/fornecedores/${FORNECEDOR}/conciliacao-fifo?empresa=${EMPRESA}`), noFornecedor);
  expect(await f.json()).toEqual({ ok: true, fifo: { conciliacao: [] } });
  expect(m.conciliacaoFifo).toHaveBeenCalledWith({ tenantId: "t1", empresaId: EMPRESA }, FORNECEDOR);
  await divergencias.GET(get(`${BASE}/divergencias?empresa=${EMPRESA}&arquivo=${ARQUIVO}`));
  expect(m.listarDivergencias).toHaveBeenCalledWith({ tenantId: "t1", empresaId: EMPRESA }, ARQUIVO);
});

it("o 404 do serviço volta com a frase do original; o erro inesperado não vaza", async () => {
  const r = await resumo.GET(get(`${BASE}/resumo/${ARQUIVO}?empresa=${EMPRESA}`), noArquivo);
  expect(r.status).toBe(404);
  expect((await r.json()).error).toBe("Arquivo não encontrado");
  const d = await fornecedor.GET(get(`${BASE}/fornecedores/${FORNECEDOR}?empresa=${EMPRESA}`), noFornecedor);
  expect(d.status).toBe(404);
  m.listarArquivos.mockRejectedValue(new Error("SELECT * FROM core_concilpro_arquivos — CNPJ 99.999.999/0001-99"));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const e = await arquivos.GET(get(`${BASE}/arquivos?empresa=${EMPRESA}`));
  expect(e.status).toBe(500);
  expect(JSON.stringify(await e.json())).not.toMatch(/SELECT|CNPJ/);
});

it("o envio grava, audita e processa depois da resposta; o repetido não processa de novo", async () => {
  const r = await upload.POST(envio({ empresa: EMPRESA, arquivo: pdf() }));
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({ ok: true, envio: { arquivoId: ARQUIVO, status: "PROCESSANDO", message: "Arquivo recebido." } });
  expect(m.enviarArquivo).toHaveBeenCalledWith({ tenantId: "t1", empresaId: EMPRESA, userId: "u1" }, expect.any(Uint8Array), "razao.pdf");
  expect(m.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "contabil.core.concilpro.arquivo.enviado", entityType: "CoreConcilproArquivo", entityId: ARQUIVO, tenantId: "t1", userId: "u1" }));
  expect(m.after).toHaveBeenCalledTimes(1);
  expect(m.processarArquivo).not.toHaveBeenCalled();
  await m.after.mock.calls[0][0]();
  expect(m.processarArquivo).toHaveBeenCalledWith(ARQUIVO, "u1");

  vi.clearAllMocks();
  m.pode.mockResolvedValue(true);
  m.enviarArquivo.mockResolvedValue({ ok: true, valor: { resposta: { arquivoId: ARQUIVO, status: "PROCESSANDO", message: "Arquivo já está sendo processado." }, processar: false, auditoria: null } });
  const de_novo = await upload.POST(envio({ empresa: EMPRESA, file: pdf() }));
  expect(de_novo.status).toBe(200);
  expect(m.after).not.toHaveBeenCalled();
  expect(m.audit).not.toHaveBeenCalled();
});

it("o arquivo já importado é 400 com a frase do original; o grande, 413", async () => {
  m.enviarArquivo.mockResolvedValue({ ok: false, erro: "Arquivo já foi importado anteriormente", codigo: "JA_IMPORTADO" });
  const r = await upload.POST(envio({ empresa: EMPRESA, arquivo: pdf() }));
  expect(r.status).toBe(400);
  expect(await r.json()).toEqual({ error: "Arquivo já foi importado anteriormente", codigo: "JA_IMPORTADO" });
  expect(m.after).not.toHaveBeenCalled();
  const grande = new File([new Uint8Array(25 * 1024 * 1024 + 1)], "grande.pdf");
  const g = await upload.POST(envio({ empresa: EMPRESA, arquivo: grande }));
  expect(g.status).toBe(413);
  expect((await g.json()).error).toBe("Arquivo maior que o limite de 25 MB.");
});

it("as exportações conferem tipo e formato e saem como anexo, sem cache e com nosniff", async () => {
  expect((await excel.GET(get(`${BASE}/export/excel/${ARQUIVO}?empresa=${EMPRESA}&tipo=tudo`), noArquivo)).status).toBe(422);
  expect((await lancamentos.GET(get(`${BASE}/export/lancamentos/${ARQUIVO}?empresa=${EMPRESA}&formato=pdf`), noArquivo)).status).toBe(422);
  expect(m.exportarExcel).not.toHaveBeenCalled();
  const x = await excel.GET(get(`${BASE}/export/excel/${ARQUIVO}?empresa=${EMPRESA}&tipo=em_aberto`), noArquivo);
  expect(m.exportarExcel).toHaveBeenCalledWith({ tenantId: "t1", empresaId: EMPRESA }, ARQUIVO, "em_aberto");
  expect(x.headers.get("Content-Disposition")).toBe("attachment; filename=conciliacao_completo.xlsx");
  expect(x.headers.get("X-Content-Type-Options")).toBe("nosniff");
  await excel.GET(get(`${BASE}/export/excel/${ARQUIVO}?empresa=${EMPRESA}`), noArquivo);
  expect(m.exportarExcel).toHaveBeenLastCalledWith({ tenantId: "t1", empresaId: EMPRESA }, ARQUIVO, "completo");
  const t = await lancamentos.GET(get(`${BASE}/export/lancamentos/${ARQUIVO}?empresa=${EMPRESA}&formato=txt`), noArquivo);
  expect(t.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
  expect(t.headers.get("Content-Disposition")).toBe(`attachment; filename=lancamentos_importacao_${ARQUIVO}.txt`);
  await lancamentos.GET(get(`${BASE}/export/lancamentos/${ARQUIVO}?empresa=${EMPRESA}`), noArquivo);
  expect(m.exportarLancamentos).toHaveBeenLastCalledWith({ tenantId: "t1", empresaId: EMPRESA }, ARQUIVO, "xlsx");
  m.exportarLancamentos.mockResolvedValue({ ok: false, erro: "Arquivo não encontrado", codigo: "NAO_ENCONTRADA" });
  expect((await lancamentos.GET(get(`${BASE}/export/lancamentos/${ARQUIVO}?empresa=${EMPRESA}`), noArquivo)).status).toBe(404);
});

it("as ações auditadas na rota são as do serviço e estão no catálogo da auditoria", async () => {
  const servico = readFileSync(path.join(process.cwd(), "src/lib/contabil-core/servidor/concilpro.ts"), "utf8");
  const doServico = [...servico.matchAll(/"(contabil\.core\.concilpro\.[a-z_.]+)"/g)].map((x) => x[1]);
  expect(new Set(doServico)).toEqual(new Set(ACOES_AUDITADAS_NA_ROTA));
  const { ACOES } = await import("@/lib/auditoria/acoes");
  for (const a of ACOES_AUDITADAS_NA_ROTA) expect(ACOES[a]).toBeDefined();
});
