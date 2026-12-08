import { PageContainer } from "@/components/shared/PageContainer";
import { SkeletonPageHeader } from "@/components/shared/SkeletonParts";
import { EsqueletoDoEstoque } from "@/components/omie/EsqueletoDoEstoque";

// O carregamento da rota das Notas a receber (08/12/2026, módulo 5 do plano do
// BPO), o mesmo da Produção: o cabeçalho com o lugar do "Atualizar do Omie" e a
// tabela, sem a frase da leitura (a empresa ainda não foi escolhida).
export default function LoadingNotasAReceber() {
  return (
    <PageContainer>
      <SkeletonPageHeader comAcao />
      <EsqueletoDoEstoque semFrase />
    </PageContainer>
  );
}
