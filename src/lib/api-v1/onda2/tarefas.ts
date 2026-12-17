import type { z } from "zod";
import { conclusaoPelaColuna } from "@/lib/kanban/conclusao";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { poderesNaLista } from "@/lib/kanban/permissaoDoEspacoServidor";
import type { AtorDaChave } from "@/lib/chaves-api/servidor";
import { ErroApi } from "../erros";
import { lerJson } from "../http";
import { naoEncontrado, type SaidaDaRota } from "../comChave";
import { acessoDaEscrita } from "../escrita";
import { dadosDaTarefa, registrarEvento } from "@/lib/webhooks/eventos";
import { corpoDaSituacaoDaTarefa, type saidaDaTarefa } from "./contrato";
import { etagDaTarefa, ifMatchConfere, lerCorpo, lerIfMatch } from "./regras";

// `PATCH /api/v1/tarefas/{id}/situacao` (08/12/2026, fase 2 da API, FUN-1217):
// muda a coluna de uma tarefa dos Quadros pela chave do escritório, com o
// If-Match do ETag da tarefa — sem ele, 428; diferente do atual, 412, com o ETag
// de agora no cabeçalho. É o "mover" da tela (a atividade "Movido de … para …"),
// com o acesso do usuário técnico "Integração" à lista. O cartão de uma solicitação ou de
// um processo societário não se move pela API: quem manda na coluna dele é a
// solicitação ou o processo (a confirmar no FUN-1217).

const campos = {
  id: true, number: true, title: true, pipelineId: true, stageId: true, updatedAt: true, serviceRequestId: true, processId: true, concludedAt: true,
  stage: { select: { id: true, name: true, type: true } },
} as const;
type Linha = { id: string; number: number; title: string | null; pipelineId: string; updatedAt: Date; stage: { id: string; name: string; type: string } };

export function tarefaNaApi(t: Linha): z.infer<typeof saidaDaTarefa> {
  return {
    id: t.id, number: t.number, title: t.title, pipelineId: t.pipelineId,
    stage: { id: t.stage.id, name: t.stage.name, type: t.stage.type }, updatedAt: t.updatedAt.toISOString(), etag: etagDaTarefa(t),
  };
}

const desatualizada = (etag: string) =>
  new ErroApi("precondition_failed", "A tarefa mudou depois da leitura (o If-Match não é o ETag atual). Leia a tarefa de novo e repita.", { etag }, { ETag: etag });

export async function moverTarefaPelaApi(ator: AtorDaChave, request: Request, id: string): Promise<SaidaDaRota> {
  const ifMatch = lerIfMatch(request.headers);
  const corpo = lerCorpo(corpoDaSituacaoDaTarefa, await lerJson(request));
  const db = getPrisma();
  const tarefa = await db.pipelineItem.findFirst({ where: { id, tenantId: ator.tenantId }, select: campos });
  if (!tarefa) naoEncontrado("Tarefa não encontrada.");
  const lista = await db.pipeline.findFirst({ where: { id: tarefa.pipelineId, tenantId: ator.tenantId }, select: { id: true, sectorCode: true, spaceId: true } });
  if (!lista) naoEncontrado("Tarefa não encontrada.");
  const ctx = await acessoDaEscrita(ator);
  if (!(await poderesNaLista(ctx, lista)).editar) throw new ErroApi("forbidden", "A integração não move tarefas desta lista: o setor da lista está desativado.");
  if (!ifMatchConfere(ifMatch, etagDaTarefa(tarefa))) throw desatualizada(etagDaTarefa(tarefa));
  if (tarefa.serviceRequestId || tarefa.processId) {
    throw new ErroApi("conflict", "Esta tarefa acompanha uma solicitação ou um processo, que decide a coluna dela. Mude pela tela do Connect.");
  }
  // A coluna é da mesma lista da tarefa: o id vem do pedido.
  const destino = await db.pipelineStage.findFirst({ where: { id: corpo.stageId, pipelineId: tarefa.pipelineId }, select: { id: true, name: true, type: true } });
  if (!destino) throw new ErroApi("validation_error", "stageId: a coluna não é da lista desta tarefa.", [{ path: ["stageId"], message: "Coluna não encontrada nesta lista." }]);

  if (destino.id !== tarefa.stageId) {
    // Grava só se a tarefa ainda é a lida: outra mudança no meio responde 412.
    const r = await db.pipelineItem.updateMany({ where: { id, tenantId: ator.tenantId, updatedAt: tarefa.updatedAt, stageId: tarefa.stageId }, data: { stageId: destino.id, ...conclusaoPelaColuna(destino.type, tarefa.concludedAt) } });
    if (r.count !== 1) {
      const agora = await db.pipelineItem.findFirst({ where: { id, tenantId: ator.tenantId }, select: { updatedAt: true } });
      throw desatualizada(agora ? etagDaTarefa(agora) : etagDaTarefa(tarefa));
    }
    await db.activity.create({
      data: {
        tenantId: ator.tenantId, pipelineItemId: id, userId: ctx.userId, type: "STATUS_CHANGE",
        content: `Movido de "${tarefa.stage.name}" para "${destino.name}" pela API (${ator.chave.nome})`,
        metadata: { stageFrom: tarefa.stage.id, stageTo: destino.id },
      },
    });
    await logAudit({
      tenantId: ator.tenantId, userId: ctx.userId, action: "kanban.tarefa.mover", entityType: "PipelineItem", entityId: id,
      metadata: { tarefa: tarefa.number, titulo: tarefa.title ?? "", de: tarefa.stage.name, para: destino.name },
    });
    // O webhook do escritório (fase 3, FUN-1218): a tarefa chegou à coluna concluída.
    if (destino.type === "DONE" && tarefa.stage.type !== "DONE") {
      await registrarEvento(null, ator.tenantId, "tarefa.concluida", dadosDaTarefa({ ...tarefa, stageId: destino.id }));
    }
  }
  const atual = await db.pipelineItem.findFirst({ where: { id, tenantId: ator.tenantId }, select: campos });
  if (!atual) naoEncontrado("Tarefa não encontrada.");
  const saida = tarefaNaApi(atual);
  return { corpo: saida, registros: 1, cabecalhos: { ETag: saida.etag } };
}
