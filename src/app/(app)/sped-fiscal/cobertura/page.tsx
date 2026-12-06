import { redirect } from "next/navigation";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { hrefDoProgressoPelaUrl } from "@/lib/fiscal/sped/mesDoFiscal";

export const dynamic = "force-dynamic";

/**
 * A Cobertura virou o alto do Progresso (06/12/2026, MEL-1132, seção 5 A): o que
 * chegou de cada tipo de documento, o "Apurar cobertura" e, embaixo, os 12 meses
 * do ano. O endereço antigo leva para lá, com o estabelecimento trocado pela
 * empresa e a competência, depois do gate do Progresso.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await abrirTelaDoModulo("fiscal_painel");
  redirect(await hrefDoProgressoPelaUrl(await searchParams));
}
