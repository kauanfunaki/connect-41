// O que o modal "Nova tarefa" precisa para abrir (02/12/2026, funcionalidade-954):
// as colunas, as pessoas e as etiquetas do setor, os modelos de tarefa, se a
// Ceci está ligada e se a pessoa pode agendar reunião. Só servidor.

import { getPrisma } from "@/lib/prisma";
import { canManageSector, type AuthContext } from "@/lib/auth/context";
import { canManageMeetings } from "@/lib/integrations/oauth";
import { getSectorUsers } from "@/lib/sectorUsers";
import { estadoDosAgentes } from "@/lib/ia/data";
import { AGENTE_DA_DESCRICAO, lerDadosDoModelo, type DadosDoModelo, type ProvedorDaReuniao } from "@/lib/kanban/novaTarefa";

export type ModeloNaTela = { id: string; nome: string; dados: DadosDoModelo; podeExcluir: boolean };

export type ContextoDaNovaTarefa = {
  pipelineId: string;
  /** Pasta › lista, no seletor de quadro do topo do modal. */
  trilha: string[];
  entityType: "COMPANY" | "PERSON";
  colunas: { id: string; name: string; color: string | null }[];
  usuarios: { id: string; name: string }[];
  etiquetas: { id: string; name: string; color: string }[];
  modelos: ModeloNaTela[];
  /** O "Escrever com a Ceci" só aparece com o agente ligado e a chave do escritório. */
  ceciLigada: boolean;
  /** A aba Reunião: quem pode agendar e as contas que a pessoa ligou. */
  reuniao: { pode: boolean; provedores: ProvedorDaReuniao[] };
};

/** No máximo tantos modelos por setor — o menu "Modelos" não é um arquivo. */
export const MODELOS_POR_SETOR = 100;

export function modeloNaTela(
  ctx: AuthContext,
  m: { id: string; nome: string; dados: unknown; criadoPorId: string | null; sectorCode: string },
): ModeloNaTela {
  return {
    id: m.id,
    nome: m.nome,
    dados: lerDadosDoModelo(m.dados),
    podeExcluir: (m.criadoPorId != null && m.criadoPorId === ctx.userId) || canManageSector(ctx, m.sectorCode),
  };
}

export async function carregarNovaTarefa(
  ctx: AuthContext,
  pipeline: {
    id: string;
    name: string;
    sectorCode: string;
    entityType: "COMPANY" | "PERSON";
    folder: { name: string } | null;
    stages: { id: string; name: string; color: string | null }[];
  },
): Promise<ContextoDaNovaTarefa> {
  const prisma = getPrisma();
  const podeReuniao = canManageMeetings(ctx);
  const [usuarios, etiquetas, modelos, agentes, contas] = await Promise.all([
    getSectorUsers(ctx.tenantId, pipeline.sectorCode),
    prisma.tag.findMany({
      where: { tenantId: ctx.tenantId, sectorCode: pipeline.sectorCode },
      orderBy: { name: "asc" },
      select: { id: true, name: true, color: true },
    }),
    prisma.modeloDeTarefa.findMany({
      where: { tenantId: ctx.tenantId, sectorCode: pipeline.sectorCode },
      orderBy: { nome: "asc" },
      take: MODELOS_POR_SETOR,
      select: { id: true, nome: true, dados: true, criadoPorId: true, sectorCode: true },
    }),
    estadoDosAgentes(ctx.tenantId, [AGENTE_DA_DESCRICAO]),
    podeReuniao && ctx.userId
      ? prisma.oAuthAccount.findMany({ where: { tenantId: ctx.tenantId, userId: ctx.userId }, select: { provider: true } })
      : Promise.resolve([]),
  ]);
  const ceci = agentes.get(AGENTE_DA_DESCRICAO);
  return {
    pipelineId: pipeline.id,
    trilha: [pipeline.folder?.name, pipeline.name].filter((p): p is string => !!p),
    entityType: pipeline.entityType,
    colunas: pipeline.stages.map((s) => ({ id: s.id, name: s.name, color: s.color })),
    usuarios: usuarios.map((u) => ({ id: u.id, name: u.name })),
    etiquetas,
    modelos: modelos.map((m) => modeloNaTela(ctx, m)),
    ceciLigada: !!ceci && ceci.ligado && ceci.temChave,
    reuniao: { pode: podeReuniao, provedores: contas.map((c) => c.provider) },
  };
}
