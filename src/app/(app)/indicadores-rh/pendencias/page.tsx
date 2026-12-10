import { redirect } from "next/navigation";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";

// Pendências documentais e operacionais: uma aba dos Relatórios de pessoas desde 09/12/2026 (MEL-1280,
// D-IRH-1 escolha A). O endereço antigo leva à aba, com a empresa, e passa pelo
// gate do módulo como toda tela da área.
export default async function RelatorioAntigoPage({ searchParams }: { searchParams: Promise<{ empresa?: string | string[] }> }) {
  await abrirTelaDoModulo("gestao_indicadores_rh");
  const pedida = (await searchParams).empresa;
  const empresa = Array.isArray(pedida) ? pedida[0] : pedida;
  redirect(`/indicadores-rh/relatorios?aba=pendencias${empresa ? `&empresa=${encodeURIComponent(empresa)}` : ""}`);
}
