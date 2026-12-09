"use client";

// "Atualizado há X" e "Atualizar do Omie" das Notas a receber e do relatório
// "Compras por categoria" (08/12/2026, módulo 5 do plano do BPO), a mesma peça
// do Estoque e da Produção (`AtualizarDoOmie`).

import { lerNotasDeNovo } from "@/app/(app)/notas-a-receber/actions";
import type { LeituraNaTela } from "@/lib/integracoes/omie/atualizacaoDoEstoque";
import { AtualizarDoOmie } from "./AtualizarDoOmie";

const DICA = "O Connect atualiza as notas de entrada sozinho toda madrugada. Pedindo agora, leva de segundos a alguns minutos; só lê, não grava nada no Omie.";

export function AtualizarNotasDoOmie({ companyId, leitura, agoraDoServidor }: { companyId: string; leitura: LeituraNaTela | null; agoraDoServidor: number }) {
  return <AtualizarDoOmie companyId={companyId} leitura={leitura} agoraDoServidor={agoraDoServidor} atualizar={lerNotasDeNovo} dica={DICA} />;
}
