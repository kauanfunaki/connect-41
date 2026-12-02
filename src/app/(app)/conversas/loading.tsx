import { PageContainer } from "@/components/shared/PageContainer";
import { SkeletonPageHeader, SkeletonLine, SkeletonMetrics, SkeletonTiles } from "@/components/shared/SkeletonParts";

// Espelha o formato de /conversas, que desde 02/12/2026 (MIG-967) é só a
// Avaliação dos atendentes: o título da seção, os quatro totais e os cartões
// de cada atendente.
export default function LoadingConversas() {
  return (
    <PageContainer>
      <SkeletonPageHeader />
      <div className="mb-4">
        <SkeletonLine w="w-32" h="h-5" />
      </div>
      <SkeletonMetrics cartoes={4} />
      <SkeletonTiles tiles={6} />
    </PageContainer>
  );
}
