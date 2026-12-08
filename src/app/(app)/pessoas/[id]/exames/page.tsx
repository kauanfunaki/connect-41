import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { irParaODp } from "@/lib/dp/irParaODpServidor";

/**
 * Exames da ficha da pessoa: os exames admissionais do DP atual
 * (`exames_admissionais`) saíram em 07/12/2026 (MIG-1173, etapa 5 do DP
 * único). O ASO do DP é o S-2220, gerado em DP › eSocial, e o ASO periódico
 * vencendo aparece nos avisos do Painel do DP. O endereço antigo leva ao
 * eSocial da empresa da pessoa.
 */
export default async function ExamesDaPessoaNoDp({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ctx } = await abrirTelaDoModulo("dp2_esocial");
  return irParaODp(ctx, id, "afastamento");
}
