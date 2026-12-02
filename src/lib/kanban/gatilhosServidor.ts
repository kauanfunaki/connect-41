// Os gatilhos dos quadros no servidor (02/12/2026, funcionalidade-955): o que a
// tela "Abertura automática" lê e o motor que abre as tarefas. A regra mora em
// `gatilhos.ts`; a gravação, nas actions da tela.
//
// O motor roda no agendador dos alertas (a cada 15 min) e logo depois de mexer
// num chamado. Cada evento vira tarefa uma vez só: o disparo é gravado na mesma
// transação da tarefa, com chave única por gatilho e origem — duas passadas ao
// mesmo tempo não abrem em dobro. Só conta o que aconteceu depois de o gatilho
// ser ligado: ligar não despeja o passado no quadro.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { criarComNumero } from "@/lib/enderecoCurtoNumeracao";
import { boardPath } from "@/lib/kanbanPaths";
import { getSectorUsers } from "@/lib/sectorUsers";
import { endereco } from "@/lib/enderecoCurto";
import { LOTE_POR_GATILHO, STATUS_DO_CHAMADO_QUE_DISPARA, eventoDoGatilho, tituloDaTarefaDoChamado } from "./gatilhos";

export type GatilhoNaTela = {
  id: string;
  evento: string;
  rotulo: string;
  modulo: string;
  ativo: boolean;
  coluna: string | null;
  responsavel: string | null;
  disparos: number;
};

export type QuadroDoSetor = {
  id: string;
  nome: string;
  espaco: string;
  pasta: string | null;
  automatico: boolean;
  colunas: { id: string; name: string }[];
  gatilhos: GatilhoNaTela[];
};

/** Os quadros ativos do setor, cada um com os gatilhos dele. */
export async function quadrosComGatilhos(tenantId: string, sectorCode: string): Promise<QuadroDoSetor[]> {
  const prisma = getPrisma();
  const [listas, gatilhos, pessoas] = await Promise.all([
    prisma.pipeline.findMany({
      where: { tenantId, sectorCode, active: true },
      orderBy: [{ space: { order: "asc" } }, { space: { name: "asc" } }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        systemKey: true,
        space: { select: { name: true } },
        folder: { select: { name: true } },
        stages: { orderBy: { order: "asc" }, select: { id: true, name: true } },
      },
    }),
    prisma.gatilhoDoQuadro.findMany({
      where: { tenantId, sectorCode },
      orderBy: { createdAt: "asc" },
      select: { id: true, pipelineId: true, evento: true, ativo: true, stageId: true, responsavelId: true, _count: { select: { disparos: true } } },
    }),
    getSectorUsers(tenantId, sectorCode),
  ]);
  const nomeDaPessoa = new Map(pessoas.map((p) => [p.id, p.name]));
  return listas.map((l) => ({
    id: l.id,
    nome: l.name,
    espaco: l.space.name,
    pasta: l.folder?.name ?? null,
    automatico: l.systemKey != null,
    colunas: l.stages,
    gatilhos: gatilhos
      .filter((g) => g.pipelineId === l.id)
      .map((g) => {
        const ev = eventoDoGatilho(g.evento);
        return {
          id: g.id,
          evento: g.evento,
          rotulo: ev?.rotulo ?? g.evento,
          modulo: ev?.modulo ?? "",
          ativo: g.ativo,
          coluna: l.stages.find((s) => s.id === g.stageId)?.name ?? null,
          responsavel: g.responsavelId ? (nomeDaPessoa.get(g.responsavelId) ?? null) : null,
          disparos: g._count.disparos,
        };
      }),
  }));
}

function revalidar(pipelineId: string) {
  // Fora de uma requisição (o agendador) não há o que revalidar.
  try {
    revalidatePath(boardPath({ id: pipelineId }));
  } catch {
    /* sem requisição */
  }
}

type GatilhoAtivo = {
  id: string;
  tenantId: string;
  sectorCode: string;
  pipelineId: string;
  stageId: string | null;
  responsavelId: string | null;
  createdAt: Date;
};

/** A coluna de entrada e o responsável do gatilho, conferidos na hora (a lista e o setor mudam). */
async function destinoDoGatilho(g: GatilhoAtivo): Promise<{ stageId: string; responsavelId: string | null } | null> {
  const prisma = getPrisma();
  const lista = await prisma.pipeline.findFirst({
    where: { id: g.pipelineId, tenantId: g.tenantId, active: true },
    select: { stages: { orderBy: { order: "asc" }, select: { id: true } } },
  });
  if (!lista || lista.stages.length === 0) return null;
  const stageId = lista.stages.some((s) => s.id === g.stageId) ? g.stageId! : lista.stages[0].id;
  // Quem saiu do setor deixa de receber: a tarefa nasce sem responsável.
  const responsavelId = g.responsavelId && (await getSectorUsers(g.tenantId, g.sectorCode)).some((u) => u.id === g.responsavelId) ? g.responsavelId : null;
  return { stageId, responsavelId };
}

/** Abre a tarefa e grava o disparo juntos; a origem que já abriu é pulada. */
async function abrirTarefa(
  g: GatilhoAtivo,
  destino: { stageId: string; responsavelId: string | null },
  origem: { tipo: string; id: string },
  tarefa: { title: string; description: string },
): Promise<boolean> {
  try {
    await criarComNumero("tarefa", g.tenantId, async (tx, number) => {
      const item = await tx.pipelineItem.create({
        data: {
          tenantId: g.tenantId,
          number,
          pipelineId: g.pipelineId,
          stageId: destino.stageId,
          title: tarefa.title,
          description: tarefa.description,
          assignees: destino.responsavelId ? { create: [{ userId: destino.responsavelId }] } : undefined,
        },
        select: { id: true },
      });
      await tx.disparoDoGatilho.create({
        data: { tenantId: g.tenantId, gatilhoId: g.id, origemTipo: origem.tipo, origemId: origem.id, pipelineItemId: item.id },
      });
      return item;
    });
    return true;
  } catch (err) {
    // A chave única do disparo: outra passada abriu primeiro. Nada a fazer.
    if (typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002") return false;
    throw err;
  }
}

const JANELA_EM_DIAS = 30;

function escapar(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** "Chamado chegou ao setor": os chamados com o setor, abertos depois de ligado o gatilho. */
async function dispararChamados(g: GatilhoAtivo): Promise<number> {
  const prisma = getPrisma();
  const evento = eventoDoGatilho("chamado.no_setor")!;
  // A janela: o que entrou depois de ligado o gatilho e nos últimos 30 dias. O
  // agendador passa a cada 15 min, então nada fica de fora, e a lista do que
  // já abriu não cresce sem fim.
  const desde = new Date(Math.max(g.createdAt.getTime(), Date.now() - JANELA_EM_DIAS * 86_400_000));
  const ja = await prisma.disparoDoGatilho.findMany({
    where: { gatilhoId: g.id, origemTipo: evento.origemTipo, createdAt: { gte: new Date(desde.getTime() - 86_400_000) } },
    select: { origemId: true },
  });
  const chamados = await prisma.helpdeskTicket.findMany({
    where: {
      tenantId: g.tenantId,
      handlingSectorCode: g.sectorCode,
      status: { in: [...STATUS_DO_CHAMADO_QUE_DISPARA] },
      createdAt: { gte: desde },
      ...(ja.length > 0 ? { id: { notIn: ja.map((d) => d.origemId) } } : {}),
    },
    orderBy: { createdAt: "asc" },
    take: LOTE_POR_GATILHO,
    select: { id: true, number: true, title: true },
  });
  if (chamados.length === 0) return 0;
  const destino = await destinoDoGatilho(g);
  if (!destino) return 0;
  let abertas = 0;
  for (const c of chamados) {
    const href = endereco("chamado", c.number);
    const ok = await abrirTarefa(g, destino, { tipo: evento.origemTipo, id: c.id }, {
      title: tituloDaTarefaDoChamado(c.number, c.title),
      description: `<p>Aberta pelo gatilho do quadro quando o chamado chegou ao setor.</p><p><a href="${escapar(href)}">Abrir o chamado nº ${c.number}</a></p>`,
    });
    if (ok) abertas++;
  }
  if (abertas > 0) revalidar(g.pipelineId);
  return abertas;
}

const DISPARADORES: Record<string, (g: GatilhoAtivo) => Promise<number>> = {
  "chamado.no_setor": dispararChamados,
};

/**
 * Roda os gatilhos ligados — de um escritório e de um evento, quando quem chama
 * sabe o que mudou (o chamado), ou todos (o agendador). Um gatilho que falha
 * não para os outros.
 */
export async function rodarGatilhosDosQuadros(filtro: { tenantId?: string; evento?: string } = {}): Promise<{ gatilhos: number; abertas: number }> {
  const prisma = getPrisma();
  const ativos = await prisma.gatilhoDoQuadro.findMany({
    where: { ativo: true, ...(filtro.tenantId ? { tenantId: filtro.tenantId } : {}), ...(filtro.evento ? { evento: filtro.evento } : {}) },
    select: { id: true, tenantId: true, sectorCode: true, pipelineId: true, evento: true, stageId: true, responsavelId: true, createdAt: true },
  });
  let abertas = 0;
  for (const g of ativos) {
    const disparar = DISPARADORES[g.evento];
    if (!disparar) continue;
    try {
      abertas += await disparar(g);
    } catch (err) {
      console.error(`[gatilhos] o gatilho ${g.id} (${g.evento}) falhou`, err);
    }
  }
  return { gatilhos: ativos.length, abertas };
}
