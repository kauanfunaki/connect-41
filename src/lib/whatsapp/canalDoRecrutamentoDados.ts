// O lado do banco do canal do Recrutamento — ver `canalDoRecrutamento.ts`.

import { getPrisma } from "@/lib/prisma";
import type { ConfigDoRecrutamento } from "./canalDoRecrutamento";

/**
 * A configuração do canal do Recrutamento (08/12/2026, MEL-1211): a linha de
 * `atendimento_configs` do canal "recrutamento", nunca a do escritório. Só lê
 * — não cria a linha. `null` sem linha ou se a leitura falhar: o assistente
 * segue com o comportamento de sempre, e o candidato não fica sem resposta por
 * causa da configuração.
 */
export async function configDoCanalDoRecrutamento(tenantId: string): Promise<ConfigDoRecrutamento | null> {
  try {
    return await getPrisma().atendimentoConfig.findUnique({
      where: { tenantId_canal: { tenantId, canal: "recrutamento" } },
      select: { diasDaSemana: true, abreAs: true, fechaAs: true, boasVindas: true, foraDoHorario: true },
    });
  } catch (err) {
    console.error("[whatsapp] configuração do canal do Recrutamento não foi lida", tenantId, err);
    return null;
  }
}
