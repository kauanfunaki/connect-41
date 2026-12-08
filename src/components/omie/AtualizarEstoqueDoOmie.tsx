"use client";

// "Atualizado há X" e "Atualizar do Omie" do Estoque do cliente (08/12/2026,
// BUG-1200, escolha E2 = A do Kauan). Era o "Ler de novo" (03/12/2026,
// FUN-1001). Desde 08/12/2026 (FUN-1227) o desenho e o relógio moram no
// `AtualizarDoOmie`, que a Produção também usa; aqui, só a leitura que o botão
// pede e a dica.

import { lerEstoqueDeNovo } from "@/app/(app)/estoque-do-omie/actions";
import type { LeituraNaTela } from "@/lib/integracoes/omie/atualizacaoDoEstoque";
import { AtualizarDoOmie } from "./AtualizarDoOmie";

const DICA = "O Connect atualiza o estoque sozinho toda madrugada. Pedindo agora, leva de segundos a alguns minutos; só lê, não grava nada no Omie.";

export function AtualizarEstoqueDoOmie({ companyId, leitura, agoraDoServidor }: { companyId: string; leitura: LeituraNaTela | null; agoraDoServidor: number }) {
  return <AtualizarDoOmie companyId={companyId} leitura={leitura} agoraDoServidor={agoraDoServidor} atualizar={lerEstoqueDeNovo} dica={DICA} />;
}
