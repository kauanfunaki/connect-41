"use server";

// A "Nova tarefa" em modal (02/12/2026, funcionalidade-954): criar a tarefa
// completa de uma vez, escrever o rascunho da descrição com a Ceci e guardar
// ou apagar os modelos de tarefa do setor.

import { conclusaoPelaColuna } from "@/lib/kanban/conclusao";
import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { criarComNumero } from "@/lib/enderecoCurtoNumeracao";
import { ActivityType, type PipelineEntityType } from "@/generated/prisma/enums";
import { getAuthContext, canManageSector } from "@/lib/auth/context";
import { accessiblePipelineWhere, scopedCompanyWhere, scopedPersonWhere } from "@/lib/auth/scope";
import { poderesNaLista } from "@/lib/kanban/permissaoDoEspacoServidor";
import { canManageMeetings } from "@/lib/integrations/oauth";
import { getSectorUsers } from "@/lib/sectorUsers";
import { sanitizeDocumentHtml } from "@/lib/clientDocuments";
import { boardPath } from "@/lib/kanbanPaths";
import { idCurto, segmentoDaTarefa } from "@/lib/enderecoCurto";
import { logAudit } from "@/lib/audit";
import { gerarEstruturado } from "@/lib/ai";
import { estadoDosAgentes } from "@/lib/ia/data";
import { inicioDoDiaEmSaoPaulo } from "@/lib/ia/chat/regras";
import { getSectorMaps } from "@/lib/sectors";
import {
  AGENTE_DA_DESCRICAO,
  LIMITE_DE_RASCUNHOS_POR_DIA,
  SCHEMA_DO_RASCUNHO,
  descricaoVazia,
  htmlDoRascunho,
  lerNomeDoModelo,
  lerNovaTarefa,
  lerRascunhoDaCeci,
  modeloDaTarefa,
} from "@/lib/kanban/novaTarefa";
import { MODELOS_POR_SETOR, modeloNaTela, type ModeloNaTela } from "@/lib/kanban/novaTarefaServidor";
import { agendarReuniao } from "./meetings-actions";

export type ResultadoDaNovaTarefa = { ok: true; itemId: string; href: string; numero: string; aviso?: string } | { error: string };

/** A lista em que a pessoa cria — achada no escopo dela, com a permissão de editar. */
async function listaParaCriar(pipelineId: string) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return { ctx, erro: "Sua sessão expirou. Entre de novo." } as const;
  const pipeline = await getPrisma().pipeline.findFirst({
    where: { id: pipelineId, ...accessiblePipelineWhere(ctx) },
    include: { stages: { select: { id: true, name: true, type: true } } },
  });
  if (!pipeline) return { ctx, erro: "Essa lista não existe mais ou está fora do seu acesso." } as const;
  if (!(await poderesNaLista(ctx, pipeline)).editar) return { ctx, erro: "Sem permissão para criar tarefas nesta lista." } as const;
  return { ctx, pipeline } as const;
}

/** A descrição do editor, limpa como na edição (`atualizarDescricao`). */
function descricaoLimpa(html: string): string | null {
  if (!html) return null;
  const limpa = sanitizeDocumentHtml(html);
  return descricaoVazia(limpa) ? null : limpa;
}

export async function criarTarefaPeloModal(pipelineId: string, entrada: unknown): Promise<ResultadoDaNovaTarefa> {
  const achada = await listaParaCriar(pipelineId);
  if ("erro" in achada) return { error: achada.erro! };
  const { ctx, pipeline } = achada;
  const tenantId = ctx.tenantId;
  const userId = ctx.userId!;

  const lido = lerNovaTarefa(entrada, { temEntidade: true });
  if (!lido.ok) return { error: lido.erro };
  const d = lido.dados;

  const coluna = pipeline.stages.find((s) => s.id === d.stageId);
  if (!coluna) return { error: "Essa situação não é desta lista. Escolha outra." };
  if (d.reuniao && !canManageMeetings(ctx)) return { error: "Só quem coordena o setor agenda reunião. Crie como tarefa." };

  const prisma = getPrisma();
  // Empresa ou pessoa só do escopo de quem cria, como no seletor.
  if (d.entidadeId) {
    const achou =
      pipeline.entityType === "COMPANY"
        ? await prisma.company.findFirst({ where: { id: d.entidadeId, ...(await scopedCompanyWhere(ctx)) }, select: { id: true } })
        : await prisma.person.findFirst({ where: { id: d.entidadeId, ...(await scopedPersonWhere(ctx)) }, select: { id: true } });
    if (!achou) return { error: pipeline.entityType === "COMPANY" ? "Essa empresa está fora do seu acesso." : "Essa pessoa está fora do seu acesso." };
  }
  // Etiquetas do setor e responsáveis do setor: o resto é ignorado.
  const [etiquetas, pessoas] = await Promise.all([
    d.etiquetas.length > 0
      ? prisma.tag.findMany({ where: { tenantId, sectorCode: pipeline.sectorCode, id: { in: d.etiquetas } }, select: { id: true } })
      : Promise.resolve([]),
    d.responsaveis.length > 0 ? getSectorUsers(tenantId, pipeline.sectorCode) : Promise.resolve([]),
  ]);
  const responsaveis = d.responsaveis.filter((id) => pessoas.some((p) => p.id === id));

  let item: { id: string; number: number };
  try {
    item = await criarComNumero("tarefa", tenantId, (tx, number) =>
      tx.pipelineItem.create({
        data: {
          tenantId,
          number,
          pipelineId: pipeline.id,
          stageId: coluna.id,
          ...conclusaoPelaColuna(coluna.type),
          entityType: d.entidadeId ? (pipeline.entityType as PipelineEntityType) : null,
          entityId: d.entidadeId,
          title: d.titulo || null,
          description: descricaoLimpa(d.descricao),
          dueDate: d.vencimento ? new Date(d.vencimento) : null,
          priority: d.prioridade,
          coverColor: d.capa,
          estimateMinutes: d.estimativaMin,
          recurring: d.aba === "RECORRENTE",
          recurrenceFrequency: d.aba === "RECORRENTE" ? d.frequencia : null,
          tags: etiquetas.length > 0 ? { create: etiquetas.map((t) => ({ tagId: t.id })) } : undefined,
          assignees: responsaveis.length > 0 ? { create: responsaveis.map((id) => ({ userId: id })) } : undefined,
        },
        select: { id: true, number: true },
      }),
    );
    await prisma.activity.create({
      data: { tenantId, pipelineItemId: item.id, userId, type: ActivityType.CREATED, content: `Criado em "${coluna.name}"` },
    });
  } catch (err) {
    console.error("[criarTarefaPeloModal]", err);
    return { error: "Não deu para criar a tarefa. Tente de novo." };
  }

  // A reunião vai depois da tarefa, pela mesma ação do detalhe: se o provedor
  // recusar, a tarefa fica e o aviso diz o que faltou.
  let aviso: string | undefined;
  if (d.reuniao) {
    const form = new FormData();
    form.set("title", d.titulo || "Reunião");
    form.set("provider", d.reuniao.provedor);
    form.set("startAt", d.reuniao.inicio);
    form.set("endAt", d.reuniao.fim);
    for (const id of responsaveis) form.append("attendeeIds", id);
    const r = await agendarReuniao(pipeline.id, item.id, null, form);
    if (r && "error" in r) aviso = `A tarefa foi criada, mas a reunião não: ${r.error}`;
  }

  const base = boardPath(pipeline);
  revalidatePath(base);
  return { ok: true, itemId: item.id, href: `${base}/itens/${segmentoDaTarefa(item)}`, numero: idCurto("tarefa", item.number), aviso };
}

const SISTEMA_DO_RASCUNHO = [
  "Você é a Ceci, assistente da equipe de um escritório de contabilidade.",
  "Escreva o rascunho da descrição de uma tarefa a partir do nome dela, em português do Brasil, simples e direto.",
  "Devolva um resumo de uma ou duas frases e de 2 a 8 passos curtos, no infinitivo, na ordem em que se fazem.",
  "Não invente nomes de clientes, valores, datas nem prazos legais: onde faltar informação, escreva o passo de forma geral.",
].join(" ");

export async function escreverDescricaoComCeci(pipelineId: string, titulo: string): Promise<{ ok: true; html: string } | { error: string }> {
  const achada = await listaParaCriar(pipelineId);
  if ("erro" in achada) return { error: achada.erro! };
  const { ctx, pipeline } = achada;
  const nome = typeof titulo === "string" ? titulo.trim().slice(0, 200) : "";
  if (nome.length < 3) return { error: "Escreva o nome da tarefa primeiro: a Ceci parte dele." };

  const estado = (await estadoDosAgentes(ctx.tenantId, [AGENTE_DA_DESCRICAO])).get(AGENTE_DA_DESCRICAO);
  if (!estado?.ligado || !estado.temChave) return { error: "A Ceci não está ligada para isso. Peça a quem administra em Administração › IA." };

  const hoje = await getPrisma().agentRun.count({
    where: { tenantId: ctx.tenantId, agentCode: AGENTE_DA_DESCRICAO, userId: ctx.userId, startedAt: { gte: inicioDoDiaEmSaoPaulo(new Date()) } },
  });
  if (hoje >= LIMITE_DE_RASCUNHOS_POR_DIA) {
    return { error: `Você já pediu ${LIMITE_DE_RASCUNHOS_POR_DIA} rascunhos hoje. Amanhã a Ceci volta a escrever.` };
  }

  const setor = (await getSectorMaps(ctx.tenantId)).labels[pipeline.sectorCode] ?? pipeline.sectorCode;
  try {
    const { valor } = await gerarEstruturado({
      tenantId: ctx.tenantId,
      agentCode: AGENTE_DA_DESCRICAO,
      sistema: SISTEMA_DO_RASCUNHO,
      texto: `Setor: ${setor}. Lista: ${pipeline.name}. Nome da tarefa: ${nome}.`,
      nome: "rascunho_da_tarefa",
      schema: SCHEMA_DO_RASCUNHO as unknown as Record<string, unknown>,
      maxTokens: 800,
      esforco: "low",
      contexto: { userId: ctx.userId, entityType: "lista", entityId: pipeline.id },
    });
    const rascunho = lerRascunhoDaCeci(valor);
    if (!rascunho) return { error: "A Ceci não conseguiu escrever um rascunho para esse nome. Tente detalhar o nome." };
    return { ok: true, html: htmlDoRascunho(rascunho) };
  } catch (err) {
    console.error("[escreverDescricaoComCeci]", err);
    return { error: err instanceof Error && err.message ? err.message : "A Ceci não respondeu agora. Tente de novo." };
  }
}

export async function salvarModeloDeTarefa(
  pipelineId: string,
  nomeBruto: string,
  entrada: unknown,
): Promise<{ ok: true; modelo: ModeloNaTela } | { error: string }> {
  const achada = await listaParaCriar(pipelineId);
  if ("erro" in achada) return { error: achada.erro! };
  const { ctx, pipeline } = achada;
  const nome = lerNomeDoModelo(nomeBruto);
  if (!nome.ok) return { error: nome.erro };

  const dados = modeloDaTarefa((typeof entrada === "object" && entrada !== null ? entrada : {}) as Record<string, unknown>);
  dados.descricao = descricaoLimpa(dados.descricao) ?? "";

  const prisma = getPrisma();
  const quantos = await prisma.modeloDeTarefa.count({ where: { tenantId: ctx.tenantId, sectorCode: pipeline.sectorCode } });
  if (quantos >= MODELOS_POR_SETOR) return { error: `O setor já tem ${MODELOS_POR_SETOR} modelos. Exclua algum antes de salvar outro.` };

  const criado = await prisma.modeloDeTarefa.create({
    data: { tenantId: ctx.tenantId, sectorCode: pipeline.sectorCode, nome: nome.dados, dados, criadoPorId: ctx.userId },
    select: { id: true, nome: true, dados: true, criadoPorId: true, sectorCode: true },
  });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "kanban.modelo_de_tarefa.criar",
    entityType: "ModeloDeTarefa",
    entityId: criado.id,
    metadata: { setor: pipeline.sectorCode, nome: criado.nome },
  });
  revalidatePath(boardPath(pipeline));
  return { ok: true, modelo: modeloNaTela(ctx, criado) };
}

export async function excluirModeloDeTarefa(id: string): Promise<{ ok: true } | { error: string }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return { error: "Sua sessão expirou. Entre de novo." };
  const prisma = getPrisma();
  const modelo = await prisma.modeloDeTarefa.findFirst({
    where: { id, tenantId: ctx.tenantId },
    select: { id: true, nome: true, sectorCode: true, criadoPorId: true },
  });
  if (!modelo) return { error: "Esse modelo já foi excluído." };
  if (modelo.criadoPorId !== ctx.userId && !canManageSector(ctx, modelo.sectorCode)) {
    return { error: "Só quem salvou o modelo ou quem coordena o setor exclui." };
  }
  await prisma.modeloDeTarefa.delete({ where: { id: modelo.id } });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "kanban.modelo_de_tarefa.excluir",
    entityType: "ModeloDeTarefa",
    entityId: modelo.id,
    metadata: { setor: modelo.sectorCode, nome: modelo.nome },
  });
  revalidatePath("/kanban/[id]", "page");
  return { ok: true };
}
