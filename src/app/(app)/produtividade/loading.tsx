import { PageContainer } from "@/components/shared/PageContainer";
import { SkeletonBlocks, SkeletonMetrics, SkeletonPageHeader } from "@/components/shared/SkeletonParts";

// No formato do GitHub, a única tela da Produtividade desde 02/12/2026
// (melhoria-956; a aba Pessoas foi para o Resumo do Controle interno): título,
// os números do time e os blocos do calendário e da atividade.
export default function CarregandoProdutividade() {
  return (
    <PageContainer>
      <div aria-busy>
        <span className="sr-only" role="status">
          Carregando a produtividade…
        </span>
        <SkeletonPageHeader comAcao />
        <SkeletonMetrics />
        <SkeletonBlocks blocos={2} />
      </div>
    </PageContainer>
  );
}
