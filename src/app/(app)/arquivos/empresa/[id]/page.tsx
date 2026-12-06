import { notFound } from "next/navigation";
import { Building2 } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { Button } from "@/components/ui/Button";
import { NavegadorDeArquivos } from "@/components/arquivos/NavegadorDeArquivos";
import { BuscaDaPasta } from "@/components/arquivos/BuscaDaPasta";
import { CabecalhoDaEmpresaNosArquivos, type EmpresaDoCabecalho } from "@/components/arquivos/CabecalhoDaEmpresaNosArquivos";
import { buscarNoDrive, destinosDaEmpresa, navegadorDaEquipe, pastaDeEnviados } from "@/lib/drive/servidor";
import { anexosDoConnect } from "@/lib/drive/doConnect";
import { enderecoDaPasta, paginaPedida, trilhaDaPasta } from "@/lib/drive/tela";
import { nomeExibicao } from "@/lib/companyName";
import { PastaDoConnect } from "@/components/arquivos/PastaDoConnect";
import { abrirArquivos } from "../../acesso";

/** O que o cabeçalho da empresa mostra (06/12/2026, MEL-1139): o da ficha do cadastro, sem as ações. */
async function empresaDoCabecalho(tenantId: string, id: string): Promise<EmpresaDoCabecalho | null> {
  const e = await getPrisma().company.findFirst({
    where: { id, tenantId },
    select: { name: true, displayName: true, kind: true, cnpj: true, cpf: true, status: true, city: true, stateCode: true, logoUrl: true },
  });
  if (!e) return null;
  return { nome: nomeExibicao(e), kind: e.kind, cnpj: e.cnpj, cpf: e.cpf, status: e.status, cidade: e.city, uf: e.stateCode, logoUrl: e.logoUrl };
}

/**
 * Os Arquivos de uma empresa (09/10/2026): as pastas do modelo, "Enviados pelo
 * cliente" e o que a equipe criar. `?pasta=` abre uma pasta; `?pasta=enviados`
 * é o atalho do aviso de arquivo novo do cliente; `?busca=` procura pelo nome
 * em todas as pastas da empresa; `?pagina=` é a página dos arquivos da pasta
 * aberta (100 por vez, desde 10/11/2026).
 *
 * O cabeçalho é o da ficha da empresa (06/12/2026, MEL-1139, alternativa A), e
 * a busca e o "Ficha da empresa" ficam ao lado dele, numa linha só
 * (observação do Kauan, para economizar espaço).
 */
export default async function ArquivosDaEmpresaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ pasta?: string; busca?: string; pagina?: string }>;
}) {
  const ctx = await abrirArquivos();
  const { id } = await params;
  const { pasta, busca, pagina } = await searchParams;
  const base = `/arquivos/empresa/${id}`;

  /** A busca e o "Ficha da empresa", à direita do cabeçalho. */
  const acoes = (pastaId: string | null) => (
    <div className="flex flex-wrap items-center gap-2">
      {/* `key`: a caixa recomeça com o termo da tela quando a busca muda por um link ("Limpar busca"). */}
      <BuscaDaPasta
        key={busca ?? ""}
        base={base}
        pastaId={pastaId}
        termo={busca ?? null}
        placeholder="Buscar arquivo na empresa"
        className="min-w-0 grow basis-48 sm:w-64 sm:flex-none"
      />
      <Button href={`/empresas/${id}`} variant="secondary" size="sm">
        <Building2 size={14} /> Ficha da empresa
      </Button>
    </div>
  );

  // "Do Connect": os anexos dos módulos, só leitura, por origem.
  if (pasta === "do-connect" && !busca) {
    // A mesma consulta do `empresaDoDrive` (a empresa do escritório), com o que o cabeçalho mostra.
    const cabecalho = await empresaDoCabecalho(ctx.tenantId, id);
    if (!cabecalho) notFound();
    const [grupos, destinos] = await Promise.all([anexosDoConnect(ctx, id), destinosDaEmpresa(ctx, id)]);
    return (
      <PageContainer>
        <Breadcrumb
          items={[
            { label: "Arquivos", href: "/arquivos" },
            { label: cabecalho.nome, href: enderecoDaPasta(base, null), truncate: true },
            { label: "Do Connect" },
          ]}
        />
        <CabecalhoDaEmpresaNosArquivos empresa={cabecalho} uso={null} acao={acoes(null)} />
        <PastaDoConnect grupos={grupos} destinos={destinos ?? []} />
      </PageContainer>
    );
  }

  const pastaId = pasta === "enviados" ? await pastaDeEnviados(ctx.tenantId, id).catch(() => null) : pasta || null;
  const [dados, resultados, cabecalho] = await Promise.all([
    navegadorDaEquipe(ctx, id, busca ? null : pastaId, paginaPedida(pagina)),
    busca ? buscarNoDrive(ctx, id, busca) : Promise.resolve(null),
    empresaDoCabecalho(ctx.tenantId, id),
  ]);
  if (!dados?.empresa || !cabecalho) notFound();

  return (
    <PageContainer>
      {/* A trilha acima do título, começando em Arquivos (P04, 15/10/2026): ficava
          embaixo dele, ao lado da busca, e começava na pasta raiz. */}
      <Breadcrumb items={[{ label: "Arquivos", href: "/arquivos" }, ...trilhaDaPasta(dados, base, dados.empresa.nome)]} />
      <CabecalhoDaEmpresaNosArquivos empresa={cabecalho} uso={dados.uso} acao={acoes(dados.pasta?.id ?? null)} />
      <NavegadorDeArquivos
        dados={dados}
        base={base}
        rotuloDaRaiz="Pastas da empresa"
        noCabecalhoDaTela
        busca={busca ? { termo: busca, resultados: resultados ?? [] } : null}
      />
    </PageContainer>
  );
}
