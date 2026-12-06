import { redirect } from "next/navigation";
import { AreaLocalSped } from "@/components/fiscal/sped/AreaLocalSped";
import { enderecoNaAba } from "@/lib/fiscal/abasDosDocumentos";
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  // Os Contratos e recibos são uma aba de Documentos desde 06/12/2026 (MEL-1132): o endereço antigo leva para lá, com a empresa e o período.
  if (params.vista === "apoio") redirect(enderecoNaAba("contratos", params, { vista: null }));
  return <AreaLocalSped aba="classificacao" params={params} />;
}
