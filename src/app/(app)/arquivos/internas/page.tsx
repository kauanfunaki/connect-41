import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { PageHeader } from "@/components/ui/PageHeader";
import { NavegadorDeArquivos } from "@/components/arquivos/NavegadorDeArquivos";
import { BuscaDaPasta } from "@/components/arquivos/BuscaDaPasta";
import { buscarNoDrive, navegadorDaEquipe } from "@/lib/drive/servidor";
import { formatarBytes } from "@/lib/fileSize";
import { paginaPedida, trilhaDaPasta } from "@/lib/drive/tela";
import { abrirArquivos } from "../acesso";

/**
 * As pastas do escritório que não são de nenhuma empresa (09/10/2026): modelos,
 * manuais, contratos da casa. Nunca vão para o portal; uma pasta de setor só o
 * setor vê, como nas empresas. `?pagina=` é a página dos arquivos da pasta
 * aberta (100 por vez, desde 10/11/2026).
 *
 * Como na tela da empresa (06/12/2026, MEL-1139): o uso na linha de meta e a
 * busca ao lado do título, numa linha só.
 */
export default async function PastasDoEscritorioPage({ searchParams }: { searchParams: Promise<{ pasta?: string; busca?: string; pagina?: string }> }) {
  const ctx = await abrirArquivos();
  const { pasta, busca, pagina } = await searchParams;
  const [dados, resultados] = await Promise.all([
    navegadorDaEquipe(ctx, null, busca ? null : pasta || null, paginaPedida(pagina)),
    busca ? buscarNoDrive(ctx, null, busca) : Promise.resolve(null),
  ]);
  if (!dados) notFound();

  return (
    <PageContainer>
      {/* A trilha acima do título, começando em Arquivos (P04, 15/10/2026): ficava
          embaixo dele, ao lado da busca, e começava na pasta raiz. */}
      <Breadcrumb items={[{ label: "Arquivos", href: "/arquivos" }, ...trilhaDaPasta(dados, "/arquivos/internas", "Pastas do escritório")]} />
      <PageHeader
        title="Pastas do escritório"
        meta={
          <span className="tabular-nums">
            {dados.uso.arquivos === 1 ? "1 arquivo" : `${dados.uso.arquivos} arquivos`} · {formatarBytes(dados.uso.bytes)}
          </span>
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <BuscaDaPasta
              key={busca ?? ""}
              base="/arquivos/internas"
              pastaId={dados.pasta?.id ?? null}
              termo={busca ?? null}
              placeholder="Buscar arquivo"
              className="min-w-0 grow basis-48 sm:w-64 sm:flex-none"
            />
          </div>
        }
      />
      <NavegadorDeArquivos
        dados={dados}
        base="/arquivos/internas"
        rotuloDaRaiz="Pastas do escritório"
        noCabecalhoDaTela
        busca={busca ? { termo: busca, resultados: resultados ?? [] } : null}
      />
    </PageContainer>
  );
}
