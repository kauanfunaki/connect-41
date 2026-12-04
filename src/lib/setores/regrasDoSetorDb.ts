// A leitura das regras do setor (04/12/2026, MEL-1063). A regra mora em
// `regrasDoSetor.ts`; aqui, só a consulta e o "falhou, valem os padrões".

import { cache } from "react";
import { getPrisma } from "@/lib/prisma";
import { lerTrocas, type TrocasGravadas } from "./regrasDoSetor";

/**
 * As trocas gravadas no setor. Uma consulta por requisição (`cache`). Nunca
 * derruba o menu: erro (inclusive a coluna ainda não existir, deploy antes da
 * migration) vira "sem escolha", e valem as trocas do Connect.
 */
export const lerTrocasDoSetor = cache(async (tenantId: string, setor: string): Promise<TrocasGravadas> => {
  if (!tenantId || !setor) return {};
  try {
    const linha = await getPrisma().sector.findFirst({ where: { tenantId, code: setor }, select: { screenSwaps: true } });
    return lerTrocas(linha?.screenSwaps);
  } catch (err) {
    console.error("[regras-do-setor] leitura das trocas", err);
    return {};
  }
});
