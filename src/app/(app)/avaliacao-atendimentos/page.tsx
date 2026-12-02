import { redirect } from "next/navigation";

// Rota antiga — a Avaliação de Atendimentos mora em /conversas (desde
// 02/12/2026, MIG-967, é a tela inteira). Mantido como redirect só pra não
// quebrar links/favoritos antigos.
export default function AvaliacaoAtendimentosRedirect() {
  redirect("/conversas");
}
