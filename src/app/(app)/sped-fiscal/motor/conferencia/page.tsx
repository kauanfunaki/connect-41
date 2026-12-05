import { redirect } from "next/navigation";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { abaDoEnderecoAntigo, hrefDaPrevia, MODULO_DA_PREVIA } from "@/lib/financeiro/previaDeFechamento";
import { competenciaValida } from "@/lib/financeiro/periodo";

/**
 * A Conferência fiscal virou a Prévia de fechamento do BPO (05/12/2026,
 * MIG-1084): o endereço antigo leva para lá, com a competência e a aba
 * ("confronto" abre na Conferência do Omie). A raiz do CNPJ não vai junto: no
 * BPO quem escolhe é a empresa em que a pessoa está trabalhando. O gate é o da
 * tela nova, antes do redirecionamento — quem não abre a prévia recebe o 404.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await abrirTelaDoModulo(MODULO_DA_PREVIA);
  const params = await searchParams;
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const aba = abaDoEnderecoAntigo(um(params.aba));
  redirect(hrefDaPrevia({ mes: competenciaValida(um(params.competencia)) ?? undefined, aba: aba === "previa" ? undefined : aba }));
}
