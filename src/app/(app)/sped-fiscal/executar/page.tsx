import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { ExecutarDoMes } from "@/components/fiscal/sped/ExecutarDoMes";

export const dynamic = "force-dynamic";

// O Executar do Fiscal (04/12/2026, MIG-1056, desenho B): Gerar SPED no alto e
// as abas Fila, Execuções e Erros. O Gerar SPED antigo (/sped-fiscal/gerar) e o
// Executar do motor (/sped-fiscal/motor/operacao) seguem pelo endereço.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await abrirTelaDoModulo("fiscal_operacao");
  return <ExecutarDoMes params={await searchParams} />;
}
