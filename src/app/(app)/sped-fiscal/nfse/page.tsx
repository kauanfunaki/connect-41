import { redirect } from "next/navigation";
import { enderecoNaAba } from "@/lib/fiscal/abasDosDocumentos";
import { PARAMETRO_DA_SECAO_DA_NFSE } from "@/lib/fiscal/motor/nfse";

/**
 * A NFS-e é uma aba de Documentos desde 06/12/2026 (MEL-1132, decisão 2 A):
 * o endereço antigo leva para a aba, com a raiz, a competência, o período e a
 * busca de antes; a aba interna (Por competência, Retenções, Notas) vira a
 * `secao`. A planilha das retenções continua em /sped-fiscal/nfse/retencoes.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(enderecoNaAba("nfse", await searchParams, { aba: PARAMETRO_DA_SECAO_DA_NFSE }));
}
