"use client";

// "Atualizado há X" e "Atualizar do Omie" dos Contratos de serviço
// (08/12/2026, FUN-1262), a peça de toda cópia do Omie (`AtualizarDoOmie`).

import { lerContratosDeNovo } from "@/app/(app)/contratos-de-servico/actions";
import type { LeituraNaTela } from "@/lib/integracoes/omie/atualizacaoDoEstoque";
import { AtualizarDoOmie } from "../AtualizarDoOmie";

const DICA = "O Connect atualiza os contratos junto com as contas do Omie, de 6 em 6 horas. Pedindo agora, leva de segundos a um minuto; só lê, não grava nada no Omie.";

export function AtualizarContratosDoOmie({ companyId, leitura, agoraDoServidor }: { companyId: string; leitura: LeituraNaTela | null; agoraDoServidor: number }) {
  return <AtualizarDoOmie companyId={companyId} leitura={leitura} agoraDoServidor={agoraDoServidor} atualizar={lerContratosDeNovo} dica={DICA} />;
}
