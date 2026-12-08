import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { irParaODp } from "@/lib/dp/irParaODpServidor";

/**
 * Benefícios da ficha da pessoa: desde 07/12/2026 (MIG-1173, etapa 3 do DP
 * único, decisão 3) o VR e o VA são rubricas fixas do contrato no DP (a carga
 * é scripts/dp-unico-etapa-3.ts), e o plano de saúde e o vale-transporte já
 * eram do contrato. O endereço antigo leva ao contrato da pessoa em DP ›
 * Colaboradores.
 */
export default async function BeneficiosDaPessoaNoDp({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ctx } = await abrirTelaDoModulo("dp2_colaboradores");
  return irParaODp(ctx, id, "contrato");
}
