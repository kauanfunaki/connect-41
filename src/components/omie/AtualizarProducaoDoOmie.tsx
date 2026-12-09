"use client";

// "Atualizado há X" e "Atualizar do Omie" da Produção (08/12/2026, FUN-1227),
// o mesmo do Estoque do cliente (`AtualizarDoOmie`).

import { lerProducaoDeNovo } from "@/app/(app)/producao/actions";
import type { LeituraNaTela } from "@/lib/integracoes/omie/atualizacaoDoEstoque";
import { AtualizarDoOmie } from "./AtualizarDoOmie";

const DICA = "O Connect atualiza a produção sozinho toda madrugada. Pedindo agora, leva de segundos a alguns minutos; só lê, não grava nada no Omie.";

export function AtualizarProducaoDoOmie({ companyId, leitura, agoraDoServidor }: { companyId: string; leitura: LeituraNaTela | null; agoraDoServidor: number }) {
  return <AtualizarDoOmie companyId={companyId} leitura={leitura} agoraDoServidor={agoraDoServidor} atualizar={lerProducaoDeNovo} dica={DICA} />;
}
