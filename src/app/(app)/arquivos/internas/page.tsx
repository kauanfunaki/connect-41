import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { NavegadorDeArquivos } from "@/components/arquivos/NavegadorDeArquivos";
import { buscarNoDrive, navegadorDaEquipe } from "@/lib/drive/servidor";
import { NOME_DOS_ARQUIVOS } from "@/lib/drive/nome";
import { COLUNAS_DA_PASTA } from "@/lib/drive/ordem";
import { ordemLembrada } from "@/lib/drive/ordemServidor";
import { CHAVES_DE_PREFERENCIA } from "@/lib/preferencias/servidor";
import { ROTULO_DAS_INTERNAS, paginaPedida } from "@/lib/drive/tela";
import { fixadasDaPessoa, registrarAbertura } from "@/lib/drive/atalhosServidor";
import { exibicaoDaPessoa } from "@/lib/drive/exibicaoServidor";
import { exibicaoNaTela } from "@/lib/drive/exibicao";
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
  // A ordem de dentro das pastas é lembrada por pessoa (18/12/2026, MEL-1476, C1).
  const ordemQueVale = await ordemLembrada(ctx, CHAVES_DE_PREFERENCIA.ordemDaPasta, COLUNAS_DA_PASTA, { ordem, sentido });
  const [dados, resultados, fixadas, exibicao] = await Promise.all([
    navegadorDaEquipe(ctx, null, busca ? null : pasta || null, paginaPedida(pagina), ordemQueVale),
    busca ? buscarNoDrive(ctx, null, busca) : Promise.resolve(null),
    fixadasDaPessoa(ctx),
    // Detalhes ou Grade, lembrado pela pessoa em cada pasta (18/12/2026, MEL-1478, I3).
    exibicaoDaPessoa(ctx),
  ]);
  if (!dados) notFound();
  // "Abertas por você" no início dos Arquivos (18/12/2026, MEL-1477, H1).
  if (dados.pasta) await registrarAbertura(ctx, dados.pasta.id);

  return (
    <PageContainer>
      <PageHeader title={ROTULO_DAS_INTERNAS} />
      <NavegadorDeArquivos
        dados={{ ...dados, fixadas: fixadas.filter((f) => f.tipo === "pasta").map((f) => f.id), exibicao: exibicaoNaTela(exibicao, dados.pasta?.id ?? null, dados.arquivos) }}
        base="/arquivos/internas"
        rotuloDaRaiz={ROTULO_DAS_INTERNAS}
        antes={{ rotulo: NOME_DOS_ARQUIVOS, href: "/arquivos" }}
        busca={busca ? { termo: busca, resultados: resultados ?? [] } : null}
      />
    </PageContainer>
  );
}
