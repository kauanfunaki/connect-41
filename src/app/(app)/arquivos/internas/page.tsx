import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { NavegadorDeArquivos } from "@/components/arquivos/NavegadorDeArquivos";
import { buscarNoDrive, navegadorDaEquipe } from "@/lib/drive/servidor";
import { NOME_DOS_ARQUIVOS } from "@/lib/drive/nome";
import { COLUNAS_DA_PASTA, lerOrdem } from "@/lib/drive/ordem";
import { ROTULO_DAS_INTERNAS, paginaPedida } from "@/lib/drive/tela";
import { abrirArquivos } from "../acesso";

/**
 * As pastas do escritório que não são de nenhuma empresa (09/10/2026): modelos,
 * manuais, contratos da casa. Nunca vão para o portal; uma pasta de setor só o
 * setor vê, como nas empresas. `?pagina=` é a página dos arquivos da pasta
 * aberta (100 por vez, desde 10/11/2026).
 */
export default async function PastasDoEscritorioPage({ searchParams }: { searchParams: Promise<{ pasta?: string; busca?: string; pagina?: string; ordem?: string | string[]; sentido?: string | string[] }> }) {
  const ctx = await abrirArquivos();
  const { pasta, busca, pagina, ordem, sentido } = await searchParams;
  const [dados, resultados] = await Promise.all([
    navegadorDaEquipe(ctx, null, busca ? null : pasta || null, paginaPedida(pagina), lerOrdem(COLUNAS_DA_PASTA, { ordem, sentido })),
    busca ? buscarNoDrive(ctx, null, busca) : Promise.resolve(null),
  ]);
  if (!dados) notFound();

  return (
    <PageContainer>
      <PageHeader title={ROTULO_DAS_INTERNAS} />
      <NavegadorDeArquivos
        dados={dados}
        base="/arquivos/internas"
        rotuloDaRaiz={ROTULO_DAS_INTERNAS}
        antes={{ rotulo: NOME_DOS_ARQUIVOS, href: "/arquivos" }}
        busca={busca ? { termo: busca, resultados: resultados ?? [] } : null}
      />
    </PageContainer>
  );
}
