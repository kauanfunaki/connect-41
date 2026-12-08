import type { ReactNode } from "react";
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { Upload, FileText, Truck, Hourglass, CheckCircle2, EyeOff, FileX2, Package, Receipt, Landmark, ListChecks, ReceiptText, FileSignature } from "lucide-react";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { ConferirChaves } from "@/components/fiscal/ConferirChaves";
import { BaixarTodosEmZip } from "@/components/fiscal/BaixarXmlsEmZip";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canActOnSector, canViewSector } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { listarPaginaDoAcervo, contarDocumentos, competenciasDisponiveis, resumoPorDestino, type Contagem, type FiltroDoAcervo } from "@/lib/fiscal/data";
import type { AlcanceFiscal } from "@/lib/fiscal/alcance";
import { SkeletonMetrics } from "@/components/shared/SkeletonParts";
import { AcervoTable, PaginacaoDoAcervo } from "@/components/fiscal/AcervoTable";
import { BuscaDoAcervo, FiltrosDoAcervo } from "@/components/fiscal/AcervoFiltros";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { AbaDosRecusados } from "@/components/fiscal/documentos/AbaDosRecusados";
import { AbaDoCte } from "@/components/fiscal/documentos/AbaDoCte";
import { AbaDaNfse } from "@/components/fiscal/documentos/AbaDaNfse";
import { AreaLocalSped } from "@/components/fiscal/sped/AreaLocalSped";
import { nomeExibicao } from "@/lib/companyName";
import { CAMPOS_DA_EMPRESA_NO_SELETOR } from "@/lib/empresas/opcoesDoSeletor";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { alcanceFiscalDaEscolha } from "@/lib/empresas/escopoDaEscolha";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import type { FiscalDocumentType, FiscalDocumentDestination } from "@/generated/prisma/enums";
import { ehFinalidade } from "@/lib/fiscal/finalidade";
import { contarRecusas } from "@/lib/fiscal/recusasServidor";
import { ABAS_DOS_DOCUMENTOS, abaDosDocumentos, abasVisiveisDosDocumentos, hrefDaAbaDosDocumentos, type AbaDosDocumentos } from "@/lib/fiscal/abasDosDocumentos";
import { CAMINHO_DO_ENVIO } from "@/lib/fiscal/motor/enviarEEntrega";

export const dynamic = "force-dynamic";

// `SECTOR` é a chave do dado (onde o módulo nasce) e o padrão do gate; o
// acesso segue o setor que opera o módulo neste tenant — ver `setorDoModulo`.
const SECTOR = "fiscal";
const MODULE = "fiscal_documentos";
const INTEIRO = new Intl.NumberFormat("pt-BR");

const ICONES_DAS_ABAS: Record<AbaDosDocumentos, ReactNode> = {
  nfe: <FileText />,
  cte: <Truck />,
  nfse: <ReceiptText />,
  contratos: <FileSignature />,
  recusados: <FileX2 />,
  chaves: <ListChecks />,
};

type Params = Record<string, string | undefined>;

/** O envio único, na raiz da empresa da tela quando há uma. */
function hrefDoEnvio(raiz: string | null | undefined): string {
  return raiz && /^\d{8}$/.test(raiz) ? `${CAMINHO_DO_ENVIO}?raiz=${raiz}` : CAMINHO_DO_ENVIO;
}

// Documentos do Fiscal (06/12/2026, MEL-1132, decisões 2 e 3, alternativas A):
// uma tela, com uma aba por tipo — NF-e e CT-e (o acervo), Consultar CT-e (a
// consulta ao vivo no SPED, desde 07/12/2026), NFS-e, Contratos e recibos,
// Recusados e Conferir chaves. Cada aba obedece ao módulo de antes e
// traz as colunas, os filtros e as ações de antes. No alto, uma ação só, o
// "Enviar documentos" (o envio único, que grava no acervo e no motor), e as
// ferramentas no "Mais ações".
//
// O acervo NÃO emite nada: reflete, aceita o que falta (deduplicando) e vira
// lançamento. Emissão está em standby desde 2026-08-21.
export default async function DocumentosFiscaisPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  // Abre para quem vê: a Diretoria lê (02/12/2026, FUN-962); os botões e as actions pedem "agir".
  const setores = (await setoresDoModulo(ctx.tenantId, MODULE)) ?? SECTOR;
  // Gate de módulo além do gate de setor: o módulo é vendido por plano, e quem
  // é do fiscal num tenant que não contratou não deve ver a aba.
  const [acervoLigado, veNfse, veContratos, agirNoMotor] = await Promise.all([
    isModuleEnabled(ctx.tenantId, MODULE),
    podeNoModulo(ctx, "fiscal_acervo", "ver"),
    podeNoModulo(ctx, "fiscal_classificacao", "ver"),
    podeNoModulo(ctx, "fiscal_acervo", "agir"),
  ]);
  const veAcervo = acervoLigado && canViewSector(ctx, setores);
  const podeAgir = veAcervo && canActOnSector(ctx, setores);
  const visiveis = abasVisiveisDosDocumentos({ fiscal_documentos: veAcervo, fiscal_acervo: veNfse, fiscal_classificacao: veContratos });

  const params = await searchParams;
  const aba = abaDosDocumentos(params.aba, visiveis);
  if (!aba) notFound();

  // O número na aba só onde a contagem é leve: os recusados (uma contagem numa
  // tabela pequena). O acervo, a NFS-e e os contratos pedem leituras pesadas.
  const recusados = visiveis.includes("recusados") ? await contarRecusas(ctx.tenantId) : 0;

  const montarCabecalho = (recorte: { empresa?: string | null; raiz?: string | null } = {}) => {
    const deAba = { empresa: recorte.empresa ?? params.empresa, raiz: recorte.raiz ?? params.raiz, competencia: params.competencia };
    return (
      <>
        <PageHeader
          title="Documentos"
          action={
            <div className="flex flex-wrap items-center gap-2">
              {/* As ferramentas do acervo saíram do alto (06/12/2026, MEL-1132, decisão 3 A):
                  eram seis botões; o "XML recusados" virou a aba Recusados, e o
                  "Consultar CT-e" a aba dele (07/12/2026, Notion 07/12, ponto 20). */}
              {veAcervo && (
                <MenuDeMaisAcoes rotulo="Mais ações" size="md" width={240} sempreMenu classeDoGatilho="h-9! w-9!">
                  {/* O cadastro fiscal (27/11/2026, funcionalidade-899). */}
                  <ItemDoMenu href="/documentos-fiscais/cadastro" icone={<Package />}>Cadastro fiscal</ItemDoMenu>
                  {/* As guias estaduais e municipais (30/11/2026, funcionalidade-901). */}
                  <ItemDoMenu href="/documentos-fiscais/guias" icone={<Receipt />}>Guias de ICMS e ISS</ItemDoMenu>
                  {/* A EFD-Reinf pelas retenções do acervo (30/11/2026, funcionalidade-902). */}
                  <ItemDoMenu href="/documentos-fiscais/reinf" icone={<Landmark />}>EFD-Reinf</ItemDoMenu>
                </MenuDeMaisAcoes>
              )}
              {/* O envio único: grava o XML no acervo e manda ao motor do SPED quando ele está ligado. */}
              {(podeAgir || agirNoMotor) && (
                <Button href={hrefDoEnvio(deAba.raiz)}>
                  <Upload size={14} /> Enviar documentos
                </Button>
              )}
            </div>
          }
        />
        <AbasDeLink
          aria-label="Tipos de documento"
          ativa={aba}
          abas={ABAS_DOS_DOCUMENTOS.filter((a) => visiveis.includes(a.chave)).map((a) => ({
            chave: a.chave,
            rotulo: a.rotulo,
            href: hrefDaAbaDosDocumentos(a.chave, deAba),
            icone: ICONES_DAS_ABAS[a.chave],
            ...(a.chave === "recusados" && recusados > 0 ? { contagem: recusados } : {}),
          }))}
        />
      </>
    );
  };

  // As abas que não são do acervo trazem o recorte delas (a raiz da NFS-e, a
  // empresa e o período dos contratos) e montam a tela com o cabeçalho daqui.
  if (aba === "nfse") {
    return (
      <PageContainer>
        <AbaDaNfse ctx={ctx} params={params} cabecalho={montarCabecalho()} />
      </PageContainer>
    );
  }
  if (aba === "contratos") {
    return <AreaLocalSped aba="classificacao" params={{ ...params, vista: "apoio" }} cabecalho={montarCabecalho()} vistaFixa />;
  }
  // A consulta de CT-e é ao vivo no SPED, pela raiz do CNPJ do cliente (não
  // pela empresa da faixa): a raiz vem do link da aba ou do campo dela.
  if (aba === "cte") {
    return (
      <PageContainer>
        {montarCabecalho()}
        <AbaDoCte tenantId={ctx.tenantId} params={params} />
      </PageContainer>
    );
  }
  if (aba === "recusados") {
    return (
      <PageContainer>
        {montarCabecalho()}
        <AbaDosRecusados tenantId={ctx.tenantId} />
      </PageContainer>
    );
  }

  const prisma = getPrisma();

  // Uma empresa por vez (13/10/2026): a da faixa "Trabalhando em" (05/11/2026),
  // ou nenhuma — e a tela pede, sem ler o acervo. Era "todas" por padrão, e o
  // acervo tem 252 mil documentos num banco de cache pequeno: a busca por
  // texto e os filtros raros varriam a tabela inteira (ver TETO_DA_CONTAGEM em
  // `src/lib/fiscal/data.ts`). "Todas as empresas" não é oferecido aqui.
  const empresas = (
    await prisma.company.findMany({
      where: { tenantId: ctx.tenantId, status: { in: ["ACTIVE", "PROSPECT"] } },
      select: CAMPOS_DA_EMPRESA_NO_SELETOR,
    })
  )
    .map((e) => ({ id: e.id, nome: nomeExibicao(e), logoUrl: e.logoUrl, cnpj: e.cnpj, matrizId: e.parentCompanyId }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });
  const alcance = alcanceFiscalDaEscolha(ctx.tenantId, escolha);

  // A empresa da tela vai para as outras abas: a NFS-e pela raiz do CNPJ.
  const raizDaEmpresa = empresa?.cnpj ? empresa.cnpj.replace(/\D/g, "").slice(0, 8) : null;
  const cabecalho = montarCabecalho({ empresa: empresa?.id ?? null, raiz: raizDaEmpresa });
  const filtroDaEmpresa = <FiltroDaEmpresa foco={foco} />;

  if (!alcance || !empresa) {
    return (
      <PageContainer>
        {cabecalho}
        {filtroDaEmpresa}
        <EscolhaAEmpresa escolha={escolha} porQue="O acervo tem centenas de milhares de documentos; a tela mostra os de uma empresa por vez." />
      </PageContainer>
    );
  }

  if (aba === "chaves") {
    return (
      <PageContainer>
        {cabecalho}
        {filtroDaEmpresa}
        {/* A key troca o estado da conferência quando a empresa muda. */}
        <ConferirChaves key={empresa.id} empresaId={empresa.id} />
      </PageContainer>
    );
  }

  const filtro = {
    competencia: params.competencia || undefined,
    tipo: (params.tipo as FiscalDocumentType) || undefined,
    destino: (params.destino as FiscalDocumentDestination) || undefined,
    // Finalidade da NF-e (19/11/2026): só um dos seis códigos; outro valor na URL é ignorado.
    finalidade: ehFinalidade(params.finalidade) ? params.finalidade : undefined,
    busca: params.q || undefined,
  };
  const pagina = Math.max(1, Number(params.pagina) || 1);

  // A tabela não espera a contagem (10/11/2026): a página (51 linhas) sai já, e
  // o total, os cartões e a última página entram quando a contagem chega, cada
  // um no seu `<Suspense>`. A contagem é uma promessa só, dividida entre eles.
  const [{ documentos, temProxima, porPagina }, competencias] = await Promise.all([
    listarPaginaDoAcervo(alcance, filtro, pagina),
    competenciasDisponiveis(alcance),
  ]);
  const contagem = contarDocumentos(alcance, filtro);
  // Na tela vazia ninguém espera a contagem: sem isto, um erro nela viraria
  // rejeição sem tratamento. Quem espera (`await contagem`) continua recebendo o erro.
  contagem.catch(() => undefined);

  // Página além do fim (link antigo, ou a última esvaziou): volta para a última.
  if (pagina > 1 && documentos.length === 0) {
    const { total } = await contagem;
    if (total > 0) {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) if (k !== "pagina" && typeof v === "string" && v) q.set(k, v);
      const ultima = Math.ceil(total / porPagina);
      if (ultima > 1) q.set("pagina", String(ultima));
      redirect(`/documentos-fiscais${q.size ? `?${q}` : ""}`);
    }
  }

  const semFiltro = !params.q && !params.competencia && !params.tipo && !params.destino && !params.finalidade;
  const semNenhum = documentos.length === 0 && pagina === 1 && semFiltro;

  // O cartão de destino é atalho para o recorte, mantendo os outros filtros; o
  // do recorte ativo volta para todos (o mesmo gesto de /processos).
  const hrefDoDestino = (destino: string) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (k !== "pagina" && k !== "destino" && typeof v === "string" && v) q.set(k, v);
    }
    // A empresa vai explícita: sem ela, o cartão voltaria à última aberta.
    q.set("empresa", empresa.id);
    if (destino !== params.destino) q.set("destino", destino);
    const s = q.toString();
    return s ? `/documentos-fiscais?${s}` : "/documentos-fiscais";
  };

  return (
    <PageContainer>
      {cabecalho}
      {filtroDaEmpresa}

      {semNenhum ? (
        <Card>
          <EmptyState
            icon={<FileText />}
            title="Nenhum documento desta empresa no acervo"
            description="Os documentos chegam pela sincronização com o SPED ou pelo Enviar documentos."
          />
        </Card>
      ) : (
        <>
          <Suspense fallback={<SkeletonMetrics cartoes={3} />}>
            <CartoesDoAcervo alcance={alcance} filtro={filtro} destinoAtivo={params.destino} hrefDoDestino={hrefDoDestino} />
          </Suspense>

          {/* Contagem, busca e filtros na barra do casco (07/10/2026), como as
              filas irmãs de 05/10 — eram uma fileira acima da tabela, a
              contagem só aparecia no rodapé e o vazio era um cartão à parte. */}
          <CascoDaTabela
            contagem={
              <Suspense fallback={<span className="text-fg-muted">Contando…</span>}>
                <ContagemDoAcervo contagem={contagem} />
              </Suspense>
            }
            busca={<BuscaDoAcervo />}
            filtros={<FiltrosDoAcervo competencias={competencias} />}
            acoes={documentos.length > 0 && <BaixarTodosEmZip href={hrefDoZip(empresa.id, params)} />}
          >
            {documentos.length === 0 ? (
              <EmptyState
                icon={<FileText />}
                title="Nenhum documento com estes filtros"
                description="Limpe os filtros ou mude a competência."
              />
            ) : (
              <AcervoTable documentos={documentos} />
            )}
          </CascoDaTabela>

          <Suspense fallback={<PaginacaoDoAcervo temProxima={temProxima} pagina={pagina} porPagina={porPagina} filtrosDaUrl={params} />}>
            <PaginacaoContada contagem={contagem} temProxima={temProxima} pagina={pagina} porPagina={porPagina} filtrosDaUrl={params} />
          </Suspense>
        </>
      )}
    </PageContainer>
  );
}

/** O "Baixar todos em ZIP" leva os filtros da tela, e a empresa explícita. */
function hrefDoZip(empresaId: string, params: Record<string, string | undefined>): string {
  const q = new URLSearchParams({ empresa: empresaId });
  for (const k of ["competencia", "tipo", "destino", "finalidade", "q"]) if (params[k]) q.set(k, params[k]!);
  return `/api/documentos-fiscais/xml?${q}`;
}

// As partes que esperam contagem, cada uma no seu `<Suspense>` (10/11/2026).

async function ContagemDoAcervo({ contagem }: { contagem: Promise<Contagem> }) {
  const { total, limitado } = await contagem;
  return <>{contarItens(total, "documento", "documentos", limitado)}</>;
}

async function PaginacaoContada({
  contagem,
  ...resto
}: { contagem: Promise<Contagem>; temProxima: boolean; pagina: number; porPagina: number; filtrosDaUrl: Record<string, string | undefined> }) {
  const { total, limitado } = await contagem;
  return <PaginacaoDoAcervo total={total} totalLimitado={limitado} {...resto} />;
}

// Eram três células coladas numa grade de 1px; viraram os cartões do padrão
// (30/09), e cada um abre o recorte do destino que conta.
async function CartoesDoAcervo({
  alcance,
  filtro,
  destinoAtivo,
  hrefDoDestino,
}: {
  alcance: AlcanceFiscal;
  filtro: FiltroDoAcervo;
  destinoAtivo: string | undefined;
  hrefDoDestino: (destino: string) => string;
}) {
  const resumo = await resumoPorDestino(alcance, { ...filtro, destino: undefined });
  return (
    <FaixaDeTotais
      itens={(["PENDENTE", "LANCADO", "IGNORADO"] as const).map((d) => ({
        rotulo: d === "PENDENTE" ? "Pendentes de decisão" : d === "LANCADO" ? "Lançados" : "Ignorados",
        valor: `${INTEIRO.format(resumo[d].total)}${resumo[d].limitado ? "+" : ""}`,
        icone: d === "PENDENTE" ? <Hourglass /> : d === "LANCADO" ? <CheckCircle2 /> : <EyeOff />,
        tom: d === "LANCADO" ? "text-success-fg" : d === "IGNORADO" ? "text-fg-muted" : undefined,
        detalhe: destinoAtivo === d ? "mostrando agora" : undefined,
        ativo: destinoAtivo === d,
        href: hrefDoDestino(d),
      }))}
    />
  );
}
