import { getPrisma } from "@/lib/prisma";
import { isPrismaMissingColumnError } from "@/lib/prismaErrors";
import { lerLimitesDaApi, limitesPadrao, type LimitesDaApi } from "./limitesDoPlano";

// Os limites da API do escritório, pelo plano da assinatura (08/12/2026, fase 4,
// FUN-1219). Lembrados por 60 segundos na memória: o limite é conferido a cada
// chamada, e o plano muda pouco. Sem assinatura, sem plano ou sem a coluna (o
// deploy antes da migration), vale o padrão.

const LEMBRAR_MS = 60_000;
const lembrados = new Map<string, { limites: LimitesDaApi; ate: number }>();

/** Só para os testes e para a tela de Planos depois de gravar. */
export function esquecerLimites(tenantId?: string) {
  if (tenantId) lembrados.delete(tenantId);
  else lembrados.clear();
}

export async function limitesDoEscritorio(tenantId: string, agora = Date.now()): Promise<LimitesDaApi> {
  const lembrado = lembrados.get(tenantId);
  if (lembrado && lembrado.ate > agora) return lembrado.limites;
  let limites = limitesPadrao();
  try {
    const assinatura = await getPrisma().subscription.findUnique({ where: { tenantId }, select: { plan: { select: { apiLimits: true } } } });
    limites = lerLimitesDaApi(assinatura?.plan.apiLimits);
  } catch (err) {
    // Sem a coluna (o deploy antes da migration) ou o banco falhou: vale o padrão,
    // e a API segue — o limite não pode derrubar a chamada.
    if (!isPrismaMissingColumnError(err)) console.error("[api-v1] limites do plano", err instanceof Error ? err.name : "erro");
  }
  lembrados.set(tenantId, { limites, ate: agora + LEMBRAR_MS });
  return limites;
}
