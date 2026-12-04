import { redirect } from "next/navigation";

// A tela Conversas saiu do menu da Controladoria em 04/12/2026 (MEL-1060): era
// só a avaliação dos atendentes desde que o Chatwoot saiu (MIG-967), e a
// avaliação foi para Atendimento › Métricas, no bloco "Avaliação da equipe".
// O endereço fica, para favoritos e links antigos.
export default function ConversasPage() {
  redirect("/atendimento/metricas#avaliacao-da-equipe");
}
