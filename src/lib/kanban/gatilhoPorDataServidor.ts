// O que a Abertura automática lê para o gatilho por data e para o "A Ceci
// sugere" (06/12/2026, MEL-1137). A regra mora em `gatilhoPorData.ts` e em
// `sugestoesDeGatilho.ts`; aqui só o banco. Só servidor.

import { getPrisma } from "@/lib/prisma";
import { feriadosDoEscritorio } from "@/lib/feriados";
import { addDaysToKey, saoPauloParts } from "@/lib/agenda";
import { MESES_OLHADOS, chaveDoNome, nomeSemAParteQueMuda, sugestoesDeGatilho, type SugestaoDeGatilho } from "./sugestoesDeGatilho";

/** Os feriados do escritório de hoje a pouco mais de um ano, para o "Próximas: …" da tela. */
export async function feriadosDaTela(tenantId: string, hoje: string): Promise<string[]> {
  const ate = addDaysToKey(hoje, 400);
  return [...(await feriadosDoEscritorio(tenantId)).keys()].filter((d) => d >= hoje && d <= ate).sort();
}

/** Quantas tarefas do quadro a sugestão lê, no máximo (as mais recentes). */
const TETO_DE_TAREFAS = 3000;

/**
 * As sugestões de gatilho por data de um quadro: as tarefas de cima abertas à
 * mão nos últimos meses — sem as que um gatilho, uma solicitação, um processo
 * ou uma obrigação abriram. `titulosCobertos` são os títulos dos gatilhos por
 * data que o quadro já tem.
 */
export async function sugestoesDoQuadro(tenantId: string, pipelineId: string, hoje: string, titulosCobertos: string[]): Promise<SugestaoDeGatilho[]> {
  const prisma = getPrisma();
  const desde = new Date(`${addDaysToKey(hoje, -(MESES_OLHADOS * 31 + 7))}T00:00:00Z`);
  const [itens, disparadas] = await Promise.all([
    prisma.pipelineItem.findMany({
      where: {
        tenantId,
        pipelineId,
        parentItemId: null,
        serviceRequestId: null,
        processId: null,
        obrigacaoGerada: { is: null },
        title: { not: null },
        createdAt: { gte: desde },
      },
      orderBy: { createdAt: "desc" },
      take: TETO_DE_TAREFAS,
      // Sem `take` no aninhado: no Prisma 7 ele lê todas as filhas mesmo assim.
      select: { id: true, title: true, createdAt: true, assignees: { select: { userId: true } } },
    }),
    prisma.disparoDoGatilho.findMany({
      where: { tenantId, gatilho: { pipelineId }, pipelineItemId: { not: null }, createdAt: { gte: desde } },
      select: { pipelineItemId: true },
    }),
  ]);
  const abertasPorGatilho = new Set(disparadas.map((d) => d.pipelineItemId));
  const tarefas = itens
    .filter((i) => !abertasPorGatilho.has(i.id) && i.title)
    .map((i) => ({ titulo: i.title!, abertaEm: saoPauloParts(i.createdAt).dateKey, responsavelId: i.assignees[0]?.userId ?? null }));
  const cobertas = new Set(titulosCobertos.map((t) => chaveDoNome(nomeSemAParteQueMuda(t))));
  return sugestoesDeGatilho(tarefas, hoje, cobertas);
}
