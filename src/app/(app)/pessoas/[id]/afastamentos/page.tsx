import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { irParaODp } from "@/lib/dp/irParaODpServidor";

/**
 * Afastamentos da ficha da pessoa: desde 07/12/2026 (MIG-1173, etapa 2 do DP único)
 * o lançamento é no DP, e o endereço antigo leva à tela de lá, com a empresa
 * e a pessoa escolhidas (src/lib/dp/irParaODpServidor.ts).
 */
export default async function AfastamentosDaPessoaNoDp({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ctx } = await abrirTelaDoModulo("dp2_esocial");
  return irParaODp(ctx, id, "afastamento");
}
