import { getPrisma } from "@/lib/prisma";
import { motivoDaFalha } from "./falhaDaIa";
import { casosParecidos, type ExemploDaTriagem } from "./historico";

// Os casos que vieram do Hub (17/11/2026, funcionalidade-727), como exemplos da
// triagem. A importação, a leitura pela IA e a revisão saíram em 17/12/2026
// (MIG-1189): o Hub saiu de uso, e não entra caso novo.

const log = (texto: string) => `[chamados] histórico do Hub: ${texto}`;

/** Quantos casos confirmados entram na busca dos exemplos, os mais recentes primeiro. */
const CASOS_NA_BUSCA = 3000;

/**
 * Os exemplos da triagem (17/11/2026, melhoria-766): os casos confirmados mais
 * parecidos com o pedido. Falha aqui não segura a triagem: sem exemplos, a IA
 * classifica como antes.
 */
export async function exemplosParaATriagem(tenantId: string, pedido: string): Promise<ExemploDaTriagem[]> {
  try {
    const casos = await getPrisma().helpdeskHistoricCase.findMany({
      where: { tenantId, status: "CONFIRMADO", finalCategoryId: { not: null } },
      select: { title: true, summary: true, description: true, tags: true, finalCategoryId: true },
      orderBy: { openedAt: "desc" },
      take: CASOS_NA_BUSCA,
    });
    return casosParecidos(
      pedido.slice(0, 4000),
      casos.map((c) => ({ titulo: c.title, resumo: c.summary, descricao: c.description, tags: Array.isArray(c.tags) ? c.tags.filter((t): t is string => typeof t === "string") : [], categoryId: c.finalCategoryId! }))
    );
  } catch (err) {
    console.warn(log(`os exemplos da triagem não saíram, segue sem: ${motivoDaFalha(err)}`));
    return [];
  }
}
