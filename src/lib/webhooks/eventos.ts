import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";
import { idCurto } from "@/lib/enderecoCurto";
import type { EventoDoWebhook } from "./regras";

// O evento dos webhooks gravado na mesma transação da mudança (08/12/2026,
// fase 3 da API, FUN-1218): se a mudança volta atrás, o evento some com ela; se
// ela fica, o evento fica, e a rotina de minuto em minuto entrega. Sem endpoint
// ativo no escritório, nada é gravado — uma consulta pelo índice (tenantId,
// active) e pronto.
//
// O conteúdo é enxuto: o resumo do objeto e o caminho da API (`apiPath`). O dado
// completo se busca com a chave, que respeita o escopo de hoje.

type Tx = Prisma.TransactionClient;

// Se o escritório tem webhook ativo, lembrado por 30 segundos: a carga da pasta
// de rede grava arquivo atrás de arquivo, e a consulta de cada um somaria (MEL-1155).
// O cadastro e a retomada do endpoint esquecem na hora (`esquecerWebhooksDoEscritorio`).
const LEMBRAR_MS = 30_000;
const lembrados = new Map<string, { ativo: boolean; ate: number }>();

export function esquecerWebhooksDoEscritorio(tenantId?: string) {
  if (tenantId) lembrados.delete(tenantId);
  else lembrados.clear();
}

async function temWebhookAtivo(db: Tx, tenantId: string): Promise<boolean> {
  const agora = Date.now();
  const lembrado = lembrados.get(tenantId);
  if (lembrado && lembrado.ate > agora) return lembrado.ativo;
  const ativo = Boolean(await db.webhookEndpoint.findFirst({ where: { tenantId, active: true }, select: { id: true } }));
  lembrados.set(tenantId, { ativo, ate: agora + LEMBRAR_MS });
  return ativo;
}

/**
 * Grava o evento, se o escritório tem webhook ativo. A falha aqui (sem a
 * tabela, com o deploy antes da migration, ou qualquer outra) não derruba a
 * mudança: o webhook perde esse evento, e o log do servidor diz qual tipo. No
 * MySQL, o comando que falha dentro da transação não a desfaz.
 */
export async function registrarEvento(
  tx: Tx | null, tenantId: string, tipo: EventoDoWebhook, dados: Record<string, unknown> | (() => Promise<Record<string, unknown>>),
): Promise<void> {
  try {
    const db = tx ?? getPrisma();
    if (!(await temWebhookAtivo(db, tenantId))) return;
    const conteudo = typeof dados === "function" ? await dados() : dados;
    await db.webhookEvent.create({ data: { tenantId, type: tipo, data: conteudo as Prisma.InputJsonValue } });
  } catch (err) {
    if (isPrismaMissingTableError(err)) return;
    console.error("[webhooks] evento não gravado", tipo, err instanceof Error ? err.name : "erro");
  }
}

// ── O resumo de cada objeto ──────────────────────────────────────────────────

export const dadosDoChamado = (t: { id: string; number: number; title: string; status: string }) => ({
  id: t.id, number: t.number, shortId: idCurto("chamado", t.number), title: t.title, status: t.status, apiPath: `/api/v1/chamados/${t.id}`,
});

export const dadosDoArquivo = (a: { id: string; name: string; folderId: string; companyId: string | null }) => ({
  id: a.id, name: a.name, folderId: a.folderId, companyId: a.companyId, apiPath: `/api/v1/arquivos/${a.id}/conteudo`,
});

export const dadosDaTarefa = (t: { id: string; number: number; title: string | null; pipelineId: string; stageId: string }) => ({
  id: t.id, number: t.number, shortId: idCurto("tarefa", t.number), title: t.title, pipelineId: t.pipelineId, stageId: t.stageId,
  apiPath: `/api/v1/tarefas/${t.id}`,
});

export const dadosDaEmpresa = (e: { id: string; number: number; name: string; cnpj: string | null }) => ({
  id: e.id, number: e.number, shortId: idCurto("empresa", e.number), name: e.name, cnpj: e.cnpj, apiPath: `/api/v1/empresas/${e.id}`,
});

export const dadosDoDocumentoFiscal = (d: { id: string; companyId: string; type: string; number: string; accessKey: string | null }) => ({
  id: d.id, companyId: d.companyId, type: d.type.toLowerCase(), number: d.number, accessKey: d.accessKey, apiPath: `/api/v1/documentos-fiscais/${d.id}`,
});
