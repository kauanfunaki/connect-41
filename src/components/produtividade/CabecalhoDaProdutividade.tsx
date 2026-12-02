import { PageHeader } from "@/components/ui/PageHeader";

/**
 * O título da Produtividade. Foram três abas (Painel, Pessoas e GitHub) até
 * 09/11/2026 e duas (Pessoas e GitHub) até 02/12/2026; desde então
 * (melhoria-956) é só o GitHub do time — o que cada pessoa entregou mora no
 * Resumo do Controle interno —, e uma aba sozinha não é aba: sai a fileira.
 * Sem hook — serve ao painel cliente do GitHub.
 */
export function CabecalhoDaProdutividade({ subtitulo, acao }: { subtitulo: string; acao?: React.ReactNode }) {
  return <PageHeader title="Produtividade" subtitle={subtitulo} action={acao} />;
}
