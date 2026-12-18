import { notFound } from "next/navigation";
import { Building2 } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { PageContainer } from "@/components/shared/PageContainer";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { NavegadorDeArquivos } from "@/components/arquivos/NavegadorDeArquivos";
import { BarraDeEndereco } from "@/components/arquivos/BarraDeEndereco";
import { CabecalhoDaEmpresaNosArquivos, type EmpresaDoCabecalho } from "@/components/arquivos/CabecalhoDaEmpresaNosArquivos";
import { buscarNoDrive, destinosDaEmpresa, navegadorDaEquipe, pastaDeEnviados } from "@/lib/drive/servidor";
import { anexosDoConnect } from "@/lib/drive/doConnect";
import { NOME_DOS_ARQUIVOS } from "@/lib/drive/nome";
import { COLUNAS_DA_PASTA } from "@/lib/drive/ordem";
import { ordemLembrada } from "@/lib/drive/ordemServidor";
import { CHAVES_DE_PREFERENCIA } from "@/lib/preferencias/servidor";
import { enderecoDaPasta, paginaPedida } from "@/lib/drive/tela";
import { nomeExibicao } from "@/lib/companyName";
import { PastaDoConnect } from "@/components/arquivos/PastaDoConnect";
import { FixarEmpresa } from "@/components/arquivos/FixarNoInicio";
import { fixadasDaPessoa, registrarAbertura } from "@/lib/drive/atalhosServidor";
import { exibicaoDaPessoa } from "@/lib/drive/exibicaoServidor";
import { exibicaoNaTela } from "@/lib/drive/exibicao";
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
 * O cabeçalho é o da ficha da empresa (06/12/2026, MEL-1139, alternativa A). O
 * caminho e a busca ficam na barra de endereço, colada na lista (17/12/2026,
 * MEL-1418).
 */
export default async function ArquivosDaEmpresaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ pasta?: string; busca?: string; pagina?: string; ordem?: string | string[]; sentido?: string | string[] }>;
}) {
  const ctx = await abrirArquivos();
  const { id } = await params;
  const { pasta, busca, pagina, ordem, sentido } = await searchParams;
  const base = `/arquivos/empresa/${id}`;

  const ficha = (
    <Button href={`/empresas/${id}`} variant="secondary" size="sm">
      <Building2 size={14} /> Ficha da empresa
    </Button>
  );

  // "Do Connect": os anexos dos módulos, só leitura, por origem.
  if (pasta === "do-connect" && !busca) {
    // A mesma consulta do `empresaDoDrive` (a empresa do escritório), com o que o cabeçalho mostra.
    const cabecalho = await empresaDoCabecalho(ctx.tenantId, id);
    if (!cabecalho) notFound();
    const [grupos, destinos] = await Promise.all([anexosDoConnect(ctx, id), destinosDaEmpresa(ctx, id)]);
    return (
      <PageContainer>
        <CabecalhoDaEmpresaNosArquivos empresa={cabecalho} uso={null} acao={ficha} />
        <Card className="mb-4 px-4 py-2.5">
          <BarraDeEndereco
            subir={{ href: base, para: cabecalho.nome }}
            itens={[{ label: NOME_DOS_ARQUIVOS, href: "/arquivos" }, { label: cabecalho.nome, href: enderecoDaPasta(base, null) }, { label: "Do Connect" }]}
          />
        </Card>
        <PastaDoConnect grupos={grupos} destinos={destinos ?? []} />
      </PageContainer>
    );
  }

  const pastaId = pasta === "enviados" ? await pastaDeEnviados(ctx.tenantId, id).catch(() => null) : pasta || null;
  // A ordem de dentro das pastas é lembrada por pessoa (18/12/2026, MEL-1476, C1).
  const ordemQueVale = await ordemLembrada(ctx, CHAVES_DE_PREFERENCIA.ordemDaPasta, COLUNAS_DA_PASTA, { ordem, sentido });
  const [dados, resultados, cabecalho, fixadas, exibicao] = await Promise.all([
    navegadorDaEquipe(ctx, id, busca ? null : pastaId, paginaPedida(pagina), ordemQueVale),
    busca ? buscarNoDrive(ctx, id, busca) : Promise.resolve(null),
    empresaDoCabecalho(ctx.tenantId, id),
    fixadasDaPessoa(ctx),
    // Detalhes ou Grade, lembrado pela pessoa em cada pasta (18/12/2026, MEL-1478, I3).
    exibicaoDaPessoa(ctx),
  ]);
  if (!dados?.empresa || !cabecalho) notFound();
  // "Abertas por você" no início dos Arquivos (18/12/2026, MEL-1477, H1).
  if (dados.pasta) await registrarAbertura(ctx, dados.pasta.id);
  const empresaFixada = fixadas.some((f) => f.tipo === "empresa" && f.id === id);

  return (
    <PageContainer>
      <CabecalhoDaEmpresaNosArquivos
        empresa={cabecalho}
        uso={null}
        acao={
          <div className="flex flex-wrap items-center gap-2">
            <FixarEmpresa id={id} nome={cabecalho.nome} fixada={empresaFixada} />
            {ficha}
          </div>
        }
      />
      <NavegadorDeArquivos
        dados={{ ...dados, fixadas: fixadas.filter((f) => f.tipo === "pasta").map((f) => f.id), exibicao: exibicaoNaTela(exibicao, dados.pasta?.id ?? null, dados.arquivos) }}
        base={base}
        rotuloDaRaiz={dados.empresa.nome}
        antes={{ rotulo: NOME_DOS_ARQUIVOS, href: "/arquivos" }}
        busca={busca ? { termo: busca, resultados: resultados ?? [] } : null}
      />
    </PageContainer>
  );
}
