// Transferência e chamado recebidos viram tarefa do Quadro (18/12/2026,
// FUN-1472): o motor das duas opções da Abertura automática. A regra mora em
// `aberturaAutomatica.ts`; a gravação, na action da tela.
//
// - Abrir: a parte da transferência (ou o chamado) que chegou ao setor depois de
//   a opção ser salva vira uma tarefa na lista escolhida, na primeira coluna,
//   com quem já responde pela origem, o prazo e o link de volta. A coluna
//   única da tarefa (`handoffSectorId`, `helpdeskTicketId`) barra a segunda:
//   duas passadas ao mesmo tempo, ou o gatilho do quadro com o mesmo evento,
//   não abrem em dobro.
// - Concluir: finalizar a parte ou encerrar o chamado leva a tarefa para a
//   coluna concluída da lista. A passada do agendador confere de novo, para a
//   origem que fechou por outro caminho.
//
// Roda logo depois de criar a transferência e de mexer no chamado, e no
// agendador dos alertas (a cada 15 min).

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { criarComNumero } from "@/lib/enderecoCurtoNumeracao";
import { boardPath } from "@/lib/kanbanPaths";
import { endereco } from "@/lib/enderecoCurto";
import { nomeExibicao } from "@/lib/companyName";
import { tituloDaTransferencia } from "@/lib/handoffs";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { fechado } from "@/lib/chamados/regras";
import { conclusaoPelaColuna } from "./conclusao";
import { LOTE_POR_GATILHO, PRIORIDADE_DA_TRANSFERENCIA, STATUS_DO_CHAMADO_QUE_DISPARA, tituloDaTarefaDaTransferencia, tituloDaTarefaDoChamado, trechoDoPedido } from "./gatilhos";
import { ORIGENS_RECEBIDAS, PRIORIDADE_DO_CHAMADO, desdeQuandoConta, type OrigemRecebida } from "./aberturaAutomatica";

type Configuracao = { tenantId: string; sectorCode: string; origem: OrigemRecebida; pipelineId: string; updatedAt: Date };

type TarefaNova = {
  title: string;
  description: string;
  dueDate: Date | null;
  priority: number;
  entidade?: { tipo: "COMPANY" | "PERSON"; id: string };
  responsaveis: string[];
  origem: { handoffSectorId: string } | { helpdeskTicketId: string };
};

function revalidar(pipelineId: string) {
  // Fora de uma requisição (o agendador) não há o que revalidar.
  try {
    revalidatePath(boardPath({ id: pipelineId }));
  } catch {
    /* sem requisição */
  }
}

function escapar(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function descricao(motivo: string, link: { href: string; rotulo: string }, trecho?: string): string {
  return `<p>Aberta pela abertura automática do setor: ${escapar(motivo)}.</p>${trecho ? `<blockquote>${escapar(trecho)}</blockquote>` : ""}<p><a href="${escapar(link.href)}">${escapar(link.rotulo)}</a></p>`;
}

/** A primeira coluna da lista, conferida na hora (a lista pode ter saído do setor ou sido desativada). */
async function colunaDeEntrada(c: Configuracao): Promise<string | null> {
  const lista = await getPrisma().pipeline.findFirst({
    where: { id: c.pipelineId, tenantId: c.tenantId, sectorCode: c.sectorCode, active: true },
    select: { stages: { orderBy: { order: "asc" }, take: 1, select: { id: true } } },
  });
  return lista?.stages[0]?.id ?? null;
}

async function abrir(c: Configuracao, stageId: string, t: TarefaNova): Promise<boolean> {
  try {
    await criarComNumero("tarefa", c.tenantId, (tx, number) =>
      tx.pipelineItem.create({
        data: {
          tenantId: c.tenantId,
          number,
          pipelineId: c.pipelineId,
          stageId,
          title: t.title,
          description: t.description,
          dueDate: t.dueDate,
          priority: t.priority,
          assignees: t.responsaveis.length > 0 ? { create: t.responsaveis.map((userId) => ({ userId })) } : undefined,
          ...(t.entidade ? { entityType: t.entidade.tipo, entityId: t.entidade.id } : {}),
          ...t.origem,
        },
        select: { id: true },
      }),
    );
    return true;
  } catch (err) {
    // A coluna única da origem: outra passada (ou o gatilho do quadro) abriu primeiro.
    if (typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002") return false;
    throw err;
  }
}

/** As partes que chegaram ao setor e ainda não têm tarefa. */
async function abrirTransferencias(c: Configuracao): Promise<number> {
  const prisma = getPrisma();
  const partes = await prisma.handoffSector.findMany({
    where: {
      tenantId: c.tenantId,
      sectorCode: c.sectorCode,
      status: { in: ["NEW", "IN_PROGRESS"] },
      createdAt: { gte: desdeQuandoConta(c.updatedAt) },
      tarefaDoQuadro: { is: null },
    },
    orderBy: { createdAt: "asc" },
    take: LOTE_POR_GATILHO,
    select: {
      id: true,
      instruction: true,
      assignees: { select: { userId: true } },
      tasks: { orderBy: { position: "asc" }, select: { title: true } },
      handoff: { select: { number: true, subject: true, description: true, fromSector: true, priority: true, prazo: true, entityType: true, entityId: true } },
    },
  });
  if (partes.length === 0) return 0;
  const stageId = await colunaDeEntrada(c);
  if (!stageId) return 0;

  const ids = (tipo: "COMPANY" | "PERSON") => [...new Set(partes.filter((p) => p.handoff.entityType === tipo).map((p) => p.handoff.entityId))];
  const [empresas, pessoas, { labels }] = await Promise.all([
    prisma.company.findMany({ where: { tenantId: c.tenantId, id: { in: ids("COMPANY") } }, select: { id: true, name: true, displayName: true } }),
    prisma.person.findMany({ where: { tenantId: c.tenantId, id: { in: ids("PERSON") } }, select: { id: true, name: true } }),
    getSectorMaps(c.tenantId),
  ]);
  const nomes = new Map([...empresas.map((e) => [e.id, nomeExibicao(e)] as const), ...pessoas.map((p) => [p.id, p.name] as const)]);

  let abertas = 0;
  for (const { id, instruction, assignees, tasks, handoff: h } of partes) {
    const ok = await abrir(c, stageId, {
      title: tituloDaTarefaDaTransferencia(h.number, tituloDaTransferencia(h), nomes.get(h.entityId) ?? null),
      description:
        descricao(
          `transferência pedida pelo setor ${sectorLabel(labels, h.fromSector)}`,
          { href: endereco("transferencia", h.number), rotulo: `Abrir a transferência nº ${h.number}` },
          trechoDoPedido(instruction || h.description || "") || undefined,
        ) + (tasks.length > 0 ? `<ul>${tasks.map((t) => `<li>${escapar(t.title)}</li>`).join("")}</ul>` : ""),
      dueDate: h.prazo,
      priority: PRIORIDADE_DA_TRANSFERENCIA[h.priority],
      // A empresa ou pessoa excluída não vira vínculo da tarefa.
      entidade: nomes.has(h.entityId) ? { tipo: h.entityType, id: h.entityId } : undefined,
      responsaveis: assignees.map((a) => a.userId),
      origem: { handoffSectorId: id },
    });
    if (ok) abertas++;
  }
  if (abertas > 0) revalidar(c.pipelineId);
  return abertas;
}

/** Os chamados com o setor que ainda não têm tarefa. O prazo é o da solução, no ciclo aberto. */
async function abrirChamados(c: Configuracao): Promise<number> {
  const chamados = await getPrisma().helpdeskTicket.findMany({
    where: {
      tenantId: c.tenantId,
      handlingSectorCode: c.sectorCode,
      status: { in: [...STATUS_DO_CHAMADO_QUE_DISPARA] },
      createdAt: { gte: desdeQuandoConta(c.updatedAt) },
      tarefaDoQuadro: { is: null },
    },
    orderBy: { createdAt: "asc" },
    take: LOTE_POR_GATILHO,
    select: {
      id: true,
      number: true,
      title: true,
      description: true,
      priority: true,
      assignees: { select: { userId: true } },
      cycles: { where: { resolvedAt: null }, orderBy: { resolutionDueAt: "desc" }, take: 1, select: { resolutionDueAt: true } },
    },
  });
  if (chamados.length === 0) return 0;
  const stageId = await colunaDeEntrada(c);
  if (!stageId) return 0;

  let abertas = 0;
  for (const t of chamados) {
    const ok = await abrir(c, stageId, {
      title: tituloDaTarefaDoChamado(t.number, t.title),
      description: descricao("o chamado chegou ao setor", { href: endereco("chamado", t.number), rotulo: `Abrir o chamado nº ${t.number}` }, trechoDoPedido(t.description) || undefined),
      dueDate: t.cycles[0]?.resolutionDueAt ?? null,
      priority: PRIORIDADE_DO_CHAMADO[t.priority],
      responsaveis: t.assignees.map((a) => a.userId),
      origem: { helpdeskTicketId: t.id },
    });
    if (ok) abertas++;
  }
  if (abertas > 0) revalidar(c.pipelineId);
  return abertas;
}

/**
 * Abre as tarefas das origens ligadas — de um escritório e de uma origem, quando
 * quem chama sabe o que mudou, ou todas (o agendador). Uma configuração que
 * falha não para as outras.
 */
export async function abrirTarefasRecebidas(filtro: { tenantId?: string; origem?: OrigemRecebida } = {}): Promise<number> {
  const linhas = await getPrisma().aberturaAutomatica.findMany({
    where: {
      ativo: true,
      pipelineId: { not: null },
      origem: filtro.origem ? filtro.origem : { in: [...ORIGENS_RECEBIDAS] },
      ...(filtro.tenantId ? { tenantId: filtro.tenantId } : {}),
    },
    select: { tenantId: true, sectorCode: true, origem: true, pipelineId: true, updatedAt: true },
  });
  let abertas = 0;
  for (const l of linhas) {
    const c = { ...l, pipelineId: l.pipelineId!, origem: l.origem as OrigemRecebida };
    try {
      abertas += c.origem === "TRANSFERENCIA_RECEBIDA" ? await abrirTransferencias(c) : await abrirChamados(c);
    } catch (err) {
      console.error(`[abertura automática] ${c.origem} do setor ${c.sectorCode} falhou`, err);
    }
  }
  return abertas;
}

// ─── Concluir junto com a origem ─────────────────────────────────────────────

type Onde = { handoffSectorId: string } | { helpdeskTicketId: string };

/**
 * Leva a tarefa aberta pela origem para a coluna concluída da lista dela. Sem
 * tarefa, ou já concluída, nada muda. `quem`: quem fechou a origem, para o
 * histórico da tarefa; sem ele (o agendador), a tarefa muda sem a linha.
 */
export async function concluirTarefaDaOrigem(tenantId: string, onde: Onde, quem?: { userId: string; motivo: string }): Promise<boolean> {
  const prisma = getPrisma();
  const item = await prisma.pipelineItem.findFirst({
    where: { tenantId, ...onde },
    select: { id: true, pipelineId: true, stage: { select: { isTerminal: true } } },
  });
  if (!item || item.stage.isTerminal) return false;
  const concluida = await prisma.pipelineStage.findFirst({ where: { pipelineId: item.pipelineId, isTerminal: true }, orderBy: { order: "desc" }, select: { id: true, type: true } });
  if (!concluida) return false;
  await prisma.$transaction(async (tx) => {
    await tx.pipelineItem.update({ where: { id: item.id }, data: { stageId: concluida.id, ...conclusaoPelaColuna(concluida.type) } });
    if (quem) {
      await tx.activity.create({ data: { tenantId, pipelineItemId: item.id, userId: quem.userId, type: "COMPLETED", content: quem.motivo } });
    }
  });
  revalidar(item.pipelineId);
  return true;
}

/**
 * O chamado mudou (qualquer operação): abre a tarefa, se o setor ligou e ela
 * ainda não existe, e conclui a tarefa do chamado que fechou.
 */
export async function sincronizarChamadoNoQuadro(tenantId: string, ticketId: string, userId: string): Promise<void> {
  await abrirTarefasRecebidas({ tenantId, origem: "CHAMADO_RECEBIDO" });
  const t = await getPrisma().helpdeskTicket.findFirst({ where: { tenantId, id: ticketId }, select: { number: true, status: true } });
  if (t && fechado(t.status)) {
    await concluirTarefaDaOrigem(tenantId, { helpdeskTicketId: ticketId }, { userId, motivo: `Concluída junto com o chamado nº ${t.number}` });
  }
}

/**
 * A conferência do agendador: a tarefa aberta cuja origem já fechou por outro
 * caminho (o encerramento automático do chamado, uma correção no banco) é
 * concluída. Pelo índice das colunas únicas; sem tarefa assim, duas consultas.
 */
export async function concluirTarefasDasOrigensFechadas(): Promise<number> {
  const prisma = getPrisma();
  const [partes, chamados] = await Promise.all([
    prisma.pipelineItem.findMany({
      where: { handoffSectorId: { not: null }, stage: { isTerminal: false }, parteDaTransferencia: { is: { status: "DONE" } } },
      take: 200,
      select: { tenantId: true, handoffSectorId: true },
    }),
    prisma.pipelineItem.findMany({
      where: { helpdeskTicketId: { not: null }, stage: { isTerminal: false }, chamado: { is: { status: { in: ["RESOLVIDO", "CANCELADO"] } } } },
      take: 200,
      select: { tenantId: true, helpdeskTicketId: true },
    }),
  ]);
  let concluidas = 0;
  for (const p of partes) if (await concluirTarefaDaOrigem(p.tenantId, { handoffSectorId: p.handoffSectorId! })) concluidas++;
  for (const c of chamados) if (await concluirTarefaDaOrigem(c.tenantId, { helpdeskTicketId: c.helpdeskTicketId! })) concluidas++;
  return concluidas;
}

/** As tarefas abertas pelas partes de uma transferência, para o link na tela dela. */
export async function tarefasDasPartes(tenantId: string, handoffSectorIds: readonly string[]): Promise<Map<string, { id: string; number: number; pipelineId: string }>> {
  if (handoffSectorIds.length === 0) return new Map();
  const itens = await getPrisma().pipelineItem.findMany({
    where: { tenantId, handoffSectorId: { in: [...handoffSectorIds] } },
    select: { id: true, number: true, pipelineId: true, handoffSectorId: true },
  });
  return new Map(itens.map((i) => [i.handoffSectorId!, { id: i.id, number: i.number, pipelineId: i.pipelineId }]));
}

/** A tarefa aberta pelo chamado, para o link na tela dele. */
export async function tarefaDoChamado(tenantId: string, ticketId: string): Promise<{ id: string; number: number; pipelineId: string } | null> {
  return getPrisma().pipelineItem.findFirst({ where: { tenantId, helpdeskTicketId: ticketId }, select: { id: true, number: true, pipelineId: true } });
}
