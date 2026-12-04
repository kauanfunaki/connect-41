import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { ProgressoDoMes } from "@/components/fiscal/sped/ProgressoDoMes";

export const dynamic = "force-dynamic";

// O Progresso do Fiscal (04/12/2026, MIG-1056, desenho B) no lugar do Painel
// fiscal: o total do mês e as etapas da empresa. O endereço fica: o menu já
// aponta para cá com o nome "Progresso".
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await abrirTelaDoModulo("fiscal_painel");
  return <ProgressoDoMes params={await searchParams} />;
}
