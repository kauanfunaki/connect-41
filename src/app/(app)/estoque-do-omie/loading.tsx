import { PageContainer } from "@/components/shared/PageContainer";
import { SkeletonPageHeader } from "@/components/shared/SkeletonParts";
import { EsqueletoDoEstoque } from "@/components/omie/EsqueletoDoEstoque";

// O carregamento da rota (06/12/2026, BUG-1146): enquanto o servidor escolhe a
// empresa, o cabeçalho com o lugar do "Atualizar do Omie" e a tabela no formato da
// leitura do Omie — o mesmo desenho do carregamento de dentro da página, para
// a tela não trocar de forma quando o cabeçalho de verdade chegar. Sem a frase
// da leitura: o Omie ainda não foi chamado.
export default function LoadingEstoqueDoOmie() {
  return (
    <PageContainer>
      <SkeletonPageHeader comAcao />
      <EsqueletoDoEstoque semFrase />
    </PageContainer>
  );
}
