import { redirect } from "next/navigation";
import { hrefDaAbaDosAssuntos } from "@/lib/solicitacoes/listaDosAssuntos";

// O formulário abre no painel ao lado da lista desde 20/10/2026 (escolha 2B
// dos Ajustes de 15/10), e a lista mora na aba do Portal do cliente desde
// 07/12/2026 (MEL-1212). Este endereço fica para os links antigos.
export default async function EditarAssuntoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(hrefDaAbaDosAssuntos({ editar: id }));
}
