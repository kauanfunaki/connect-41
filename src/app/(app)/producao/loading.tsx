import { PageContainer } from "@/components/shared/PageContainer";
import { SkeletonPageHeader } from "@/components/shared/SkeletonParts";
import { EsqueletoDoEstoque } from "@/components/omie/EsqueletoDoEstoque";

// O carregamento da rota da Produção (08/12/2026, FUN-1227), o mesmo do
// Estoque do cliente: o cabeçalho com o lugar do "Atualizar do Omie" e a
// tabela, sem a frase da leitura (a empresa ainda não foi escolhida).
export default function LoadingProducao() {
  return (
    <PageContainer>
      <SkeletonPageHeader comAcao />
      <EsqueletoDoEstoque semFrase />
    </PageContainer>
  );
}
