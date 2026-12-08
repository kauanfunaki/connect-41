import { redirect } from "next/navigation";
import { destinoDoEnderecoAntigo } from "@/lib/ia/abasDaCeci";

/**
 * A Inteligência artificial das Configurações mudou para a tela Ceci da Tech
 * (08/12/2026, Notion 07/12, ponto 17, tema 18B, MEL-1194). O endereço antigo
 * (favoritos, links nos chamados, o "Mudar" das permissões) leva à aba
 * correspondente de lá. Quem não abre a Ceci recebe o "não encontrado" dela.
 */
export default async function InteligenciaArtificialAntiga({ searchParams }: { searchParams: Promise<{ aba?: string | string[] }> }) {
  const { aba } = await searchParams;
  redirect(destinoDoEnderecoAntigo(aba));
}
