import { redirect } from "next/navigation";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";

/**
 * Avalia-se na grade do ciclo desde 09/12/2026 (MEL-1280, D-AVA-1 escolha C).
 * Este endereço — o da ficha da pessoa e dos links antigos — leva à grade com
 * o painel da pessoa aberto. Quem só vê o módulo cai na mesma grade, em
 * leitura (notas, observações e plano, sem formulário — D-AVA-4); antes,
 * essa pessoa caía num 404.
 */
export default async function AvaliarColaboradorPage({ params }: { params: Promise<{ id: string; personId: string }> }) {
  const { id, personId } = await params;
  await abrirTelaDoModulo("dp_avaliacoes");
  redirect(`/avaliacoes/${encodeURIComponent(id)}?pessoa=${encodeURIComponent(personId)}`);
}
