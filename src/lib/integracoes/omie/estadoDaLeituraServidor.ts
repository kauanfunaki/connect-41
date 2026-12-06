// O estado do Omie da empresa em foco, lido do banco (06/12/2026, MEL-1150).
// A regra do que mostrar é de `estadoDaLeitura.ts`; aqui só se lê.

import { getPrisma } from "@/lib/prisma";
import { instanciaDaEmpresa, instanciaDoFinanceiro } from "./contas";
import { leituraDoFinanceiroEmAndamento } from "./sincronizacaoFinanceiro";
import type { EstadoDoOmie } from "./estadoDaLeitura";

/** As leituras pedidas pelo "Ler agora" que ainda não começaram (o `after` roda depois da resposta). */
const pedidas = new Set<string>();

export function marcarLeituraPedida(tenantId: string, companyId: string): () => void {
  const chave = `${tenantId}:${companyId}`;
  pedidas.add(chave);
  return () => pedidas.delete(chave);
}

export async function estadoDoOmieDaEmpresa(tenantId: string, companyId: string): Promise<EstadoDoOmie> {
  const prisma = getPrisma();
  const [empresa, linhas] = await Promise.all([
    prisma.company.findFirst({ where: { id: companyId, tenantId }, select: { omieCutoverAt: true } }),
    prisma.tenantIntegration.findMany({
      where: { tenantId, integrationCode: "omie", instanceKey: { in: [instanciaDaEmpresa(companyId), instanciaDoFinanceiro(companyId)] } },
      select: { instanceKey: true, enabled: true, lastRunAt: true, lastError: true, cursor: true },
    }),
  ]);
  const conta = linhas.find((l) => l.instanceKey === instanciaDaEmpresa(companyId));
  const leitura = linhas.find((l) => l.instanceKey === instanciaDoFinanceiro(companyId));
  if (empresa?.omieCutoverAt) return { tipo: "virada", em: empresa.omieCutoverAt };
  if (!conta || !conta.enabled) return { tipo: "sem_conta" };
  if (!leitura) return { tipo: "nunca_lida" };
  const chave = `${tenantId}:${companyId}`;
  return {
    tipo: "lida",
    em: leitura.lastRunAt,
    erro: leitura.lastError,
    incompleta: leitura.cursor !== null,
    lendo: pedidas.has(chave) || leituraDoFinanceiroEmAndamento(tenantId, companyId),
  };
}
