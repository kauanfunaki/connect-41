import type { OpsEvent, PrismaClient } from "@/generated/prisma/client";

// O último evento de cada robô do Ops Center.
//
// Por que não `opsWatcher.findMany({ select: { events: { take: 1 } } })`: no
// Prisma 7 o `take` aninhado lê TODOS os eventos de cada robô e corta em
// memória. O robô da pasta de rede grava um evento por arquivo — com a carga da
// MIG-1120 (~160 mil arquivos), cada abertura do Ops leria a tabela inteira.
//
// Aqui são duas consultas no índice [tenantId, watcherSlug, processedAt]: o
// maior processedAt por robô (groupBy) e as linhas desse instante. Empate no
// mesmo instante fica com o maior id, como o orderBy antigo.
export async function ultimoEventoPorRobo(db: PrismaClient, tenantId: string): Promise<Map<string, OpsEvent>> {
  const maximos = await db.opsEvent.groupBy({
    by: ["watcherSlug"],
    where: { tenantId },
    _max: { processedAt: true },
  });
  const pares = maximos.flatMap((m) => (m._max.processedAt ? [{ watcherSlug: m.watcherSlug, processedAt: m._max.processedAt }] : []));
  const resultado = new Map<string, OpsEvent>();
  if (!pares.length) return resultado;
  const linhas = await db.opsEvent.findMany({
    where: { tenantId, OR: pares },
    orderBy: [{ processedAt: "desc" }, { id: "desc" }],
  });
  for (const e of linhas) if (!resultado.has(e.watcherSlug)) resultado.set(e.watcherSlug, e);
  return resultado;
}
