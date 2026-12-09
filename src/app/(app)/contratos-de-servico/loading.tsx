import { PageContainer } from "@/components/shared/PageContainer";
import { SkeletonPageHeader } from "@/components/shared/SkeletonParts";
import { EsqueletoDoEstoque } from "@/components/omie/EsqueletoDoEstoque";

// O carregamento dos Contratos de serviço (08/12/2026, FUN-1262), o mesmo do
// Estoque do cliente: o cabeçalho com o lugar do "Atualizar do Omie" e a
// tabela, sem a frase da leitura (a empresa ainda não foi escolhida).
export default function LoadingContratosDeServico() {
  return (
    <PageContainer>
      <SkeletonPageHeader comAcao />
      <EsqueletoDoEstoque semFrase />
    </PageContainer>
  );
}
