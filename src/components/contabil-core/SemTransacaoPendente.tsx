import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

// A lista vazia do "Associar" de notas e comprovantes (09/12/2026). Só a transação pendente aceita
// associação; com o extrato todo classificado, a lista vinha vazia sem dizer por quê nem o que fazer.

export function SemTransacaoPendente({ busca, oQue }: { busca: string; oQue: "a nota" | "o comprovante" }) {
  const termo = busca.trim();
  return (
    <VazioDeSecao centro anunciar>
      {termo ? `Nenhuma transação pendente com “${termo}” no histórico.` : "Nenhuma transação pendente no extrato."} Só a transação ainda não classificada
      recebe {oQue}: se a certa já foi classificada, desfaça a classificação dela na aba Extrato (botão Desfazer) e volte aqui.
    </VazioDeSecao>
  );
}
