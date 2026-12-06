import { redirect } from "next/navigation";
import { enderecoNaAba } from "@/lib/fiscal/abasDosDocumentos";

// Os XML recusados são uma aba de Documentos desde 06/12/2026 (MEL-1132): o
// endereço antigo (cartão do Início, favoritos) leva para a aba. O gate é o da
// tela de Documentos.
export default async function XmlRecusadosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(enderecoNaAba("recusados", await searchParams));
}
