import { Card } from "@/components/ui/Card";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { abrirPeloEndereco } from "@/lib/enderecoCurtoServidor";
import { adicionarServico, atribuirResponsavelServico, marcarEmpresaDoEscritorio } from "../actions";
import { getAuthContext, canWrite, isFullWrite, canManageSector, podeExcluir } from "@/lib/auth/context";
import { scopedCompanyWhere, scopedPersonWhere } from "@/lib/auth/scope";
import { EmpresaDoEscritorio } from "@/components/empresas/EmpresaDoEscritorio";
import { getSectorMaps, getAllSectors } from "@/lib/sectors";
import { getSectorUsers } from "@/lib/sectorUsers";
import { listDocuments } from "@/lib/documents";
import { formatCalendarDate, formatInstantDate } from "@/lib/format";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { PageContainer } from "@/components/shared/PageContainer";
import { CompanyHeader } from "@/components/empresas/CompanyHeader";
import { CompanyDetailTabs } from "@/components/empresas/CompanyDetailTabs";
import { NavegadorDeArquivos } from "@/components/arquivos/NavegadorDeArquivos";
import { navegadorDaEquipe } from "@/lib/drive/servidor";
import { MODULO_ARQUIVOS } from "@/lib/drive/regras";
import { isModuleEnabled } from "@/lib/modules";
import { acessoAsAutorizacoes, autorizacaoDaEmpresa } from "@/lib/autorizacoes/servidor";
import { hojeIso } from "@/lib/datas/calendario";
import { configuracaoDoSerpro, prontidaoDoSerpro } from "@/lib/serpro/cliente";
import { receitaDaEmpresa } from "@/lib/serpro/acompanhamento";
import { ReceitaFederalNaFicha } from "@/components/autorizacoes/ReceitaFederalNaFicha";
import { guiaDoRegime } from "@/lib/serpro/guias";
import { CompanyFiliaisSection } from "@/components/empresas/CompanyFiliaisSection";
import { nomeExibicao, razaoSocialSecundaria } from "@/lib/companyName";
import type { CompanyStatus } from "@/generated/prisma/enums";
import { CompanyOverviewSection } from "@/components/empresas/CompanyOverviewSection";
import { ServicesSection } from "@/components/empresas/ServicesSection";
import { CompanyPeopleSection } from "@/components/empresas/CompanyPeopleSection";
import { CompanyOperationsSection } from "@/components/empresas/CompanyOperationsSection";
import { CompanyHistorySection } from "@/components/empresas/CompanyHistorySection";
import { DocumentsSection } from "@/components/documents/DocumentsSection";
import { AiCompanySummary } from "@/components/empresas/AiCompanySummary";
import { AtendimentosDoCadastro } from "@/components/atendimento/AtendimentosDoCadastro";
import { atendimentosDoCadastro } from "@/lib/atendimento/doCadastro";
import { gerarResumoEmpresa } from "./ai-actions";
import { gravarUltimaEmpresa } from "@/lib/empresas/ultimaEmpresa";
import { acessoAoPortalDaEmpresa } from "@/lib/portal/acessoNaFicha";
import { AcessoAoPortalDaEmpresa } from "@/components/portal/AcessoAoPortalDaEmpresa";
import {
  criarAcessoDoPortal,
  enviarLinkDeSenha,
  alternarAcessoDoPortal,
  resumoDoAcessoParaExcluir,
  excluirAcessoDoPortal,
  ligarEmpresaAoAcesso,
  desligarEmpresaDoAcesso,
} from "@/app/(app)/admin/portal/actions";
import { definirTelaDaEmpresa } from "@/app/(app)/admin/portal/telas-actions";
import { telasDoPortalNaFicha } from "@/lib/portal/telasDaEmpresaServidor";
import { FALTA_ATUALIZAR_O_BANCO_DAS_EXCECOES } from "@/lib/portal/telasLiberadas";
import { TelasDoPortalDaEmpresa } from "@/components/portal/TelasDoPortalDaEmpresa";
import { abaSpedDaFicha } from "@/lib/empresas/abaSpedServidor";
import { AbaSpedDaEmpresa } from "@/components/empresas/AbaSpedDaEmpresa";
import { salvarAbaSpedDaEmpresa } from "./sped-actions";

const STATUS_LABEL: Record<CompanyStatus, string> = {
  PROSPECT: "Prospecto",
  ACTIVE:   "Ativo",
  INACTIVE: "Inativo",
  CHURNED:  "Cancelado",
};

const STATUS_COLOR: Record<CompanyStatus, string> = {
  PROSPECT: "var(--c41-warning)",
  ACTIVE:   "var(--c41-success)",
  INACTIVE: "var(--c41-fg-muted)",
  CHURNED:  "var(--c41-fg-muted)",
};

export default async function EmpresaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id: segmento } = await params;
  const ctx = await getAuthContext();
  // O endereço curto (10/11/2026, pedido do Kauan): /empresas/empresa-301. O
  // endereço com o uuid passa para ele, com a aba e o resto da query.
  const { id } = await abrirPeloEndereco("empresa", ctx.tenantId, segmento, await searchParams);
  const canEdit = canWrite(ctx.role);
  const canRequestHandoff = isFullWrite(ctx.role) || (ctx.role === "SECTOR_ADMIN" && ctx.sectors.length > 0);

  const prisma = getPrisma();
  const company = await prisma.company.findFirst({
    where: { id, ...(await scopedCompanyWhere(ctx)) },
    include: {
      services: { orderBy: { createdAt: "asc" } },
      // Na empresa do escritório, o quadro é a equipe (06/12/2026, MEL-1141):
      // só quem alcança os Colaboradores a vê — o mesmo recorte das Pessoas.
      people: { where: await scopedPersonWhere(ctx), orderBy: { name: "asc" }, take: 10 },
      parent: { select: { id: true, number: true, name: true, displayName: true, cnpj: true } },
      filiais: {
        orderBy: { name: "asc" },
        select: { id: true, number: true, name: true, displayName: true, cnpj: true, status: true, city: true, stateCode: true },
      },
    },
  });

  if (!company) notFound();

  // A ficha aberta vira a última empresa da pessoa (13/10/2026): as telas de
  // uma empresa por vez (Lançamentos, Conciliação, DRE…) abrem nela. Depois da
  // resposta, para não atrasar a ficha; erro ao gravar não chega à tela.
  const empresaAberta = company.id;
  after(() => gravarUltimaEmpresa(ctx, empresaAberta));

  // A aba Arquivos (09/10/2026): o primeiro nível das pastas da empresa. Abrir
  // uma pasta leva à tela dos Arquivos — a ficha não é refeita a cada clique.
  const arquivos =
    ctx.tenantId && (await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS)) ? await navegadorDaEquipe(ctx, company.id, null) : null;

  // Autorização de acesso na Receita (09/10/2026): a da raiz do CNPJ, para
  // quem vê o setor do módulo (o Fiscal).
  const acessoAutorizacao = await acessoAsAutorizacoes(ctx);
  const autorizacao = acessoAutorizacao ? await autorizacaoDaEmpresa(ctx.tenantId, company.id) : null;
  // Na demonstração (20/10/2026) a conferência não roda: o trial só responde aos exemplos.
  const serpro = acessoAutorizacao ? await configuracaoDoSerpro(ctx.tenantId) : null;
  const prontidaoSerpro = serpro ? prontidaoDoSerpro(serpro) : null;
  const serproPronto = !!acessoAutorizacao?.podeEditar && !!prontidaoSerpro?.pronta && serpro?.ambiente === "producao";
  // O que o Serpro disse da empresa (Fase 1, 20/10/2026): com a conexão de produção salva.
  const receita = serpro?.ambiente === "producao" ? await receitaDaEmpresa(ctx.tenantId, company.id) : null;

  const [sectorMaps, documents, pipelineItems, activities] = await Promise.all([
    getSectorMaps(ctx.tenantId),
    // Com os Arquivos ligados, a aba Documentos sai da ficha (09/10/2026): os
    // documentos antigos aparecem em Arquivos › "Do Connect".
    arquivos ? Promise.resolve([]) : listDocuments(ctx.tenantId, "COMPANY", id),
    prisma.pipelineItem.findMany({
      where: { tenantId: ctx.tenantId, entityType: "COMPANY", entityId: id },
      include: { pipeline: { select: { id: true, name: true, sectorCode: true } }, stage: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.activity.findMany({
      where: { tenantId: ctx.tenantId, pipelineItem: { entityType: "COMPANY", entityId: id } },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { user: { select: { name: true } }, pipelineItem: { include: { pipeline: { select: { name: true } } } } },
    }),
  ]);

  // Acesso ao portal (14/10/2026): quem entra no portal e vê esta empresa. Só
  // para quem administra o portal — a mesma régua de Administração › Portal
  // do cliente; excluir, só administrador.
  const portal = isFullWrite(ctx.role) ? await acessoAoPortalDaEmpresa(ctx.tenantId, company.id) : null;
  // As telas do portal só para esta empresa (02/12/2026, FUN-968), na mesma aba e para o mesmo público.
  const telasDoPortal = portal ? await telasDoPortalNaFicha(ctx.tenantId, company.id) : null;

  // A aba SPED (04/12/2026, MIG-1056, Empresas A): para quem vê o SPED do Fiscal, em empresa com CNPJ.
  const sped = await abaSpedDaFicha(ctx, company);

  // Os atendimentos do WhatsApp do escritório (02/12/2026, MIG-967; eram as
  // conversas do Chatwoot). Falhar aqui não derruba a ficha.
  const conversations = await atendimentosDoCadastro(ctx, { companyId: id }).catch((err) => {
    console.error("[empresas:ficha] atendimentos", err);
    return [];
  });

  // Serviços contratados + responsável por setor ("tag" no vocabulário do
  // Acessorias) — setores que o usuário atual pode gerenciar, e os usuários
  // elegíveis como responsável em cada um (membros do setor + admins).
  const allSectors = await getAllSectors(ctx.tenantId);
  const manageableSectors = allSectors
    .filter((s) => s.active && canManageSector(ctx, s.code))
    .map((s) => ({ code: s.code, label: sectorMaps.labels[s.code] ?? s.code, color: sectorMaps.colors[s.code] ?? "#586577" }));

  const relevantSectorCodes = [...new Set([...company.services.map((s) => s.sectorCode), ...manageableSectors.map((s) => s.code)])];
  const usersBySectorEntries = await Promise.all(
    relevantSectorCodes.map(async (code) => [code, await getSectorUsers(ctx.tenantId, code)] as const)
  );
  const usersBySector = Object.fromEntries(usersBySectorEntries);

  // Sem "Trabalhar nesta empresa" na ficha (09/11/2026, pedido do Victor): a
  // empresa se escolhe e se troca só na faixa "Trabalhando em" do topo.

  return (
    <PageContainer>
      {/* Era uma cópia à mão da trilha (até 30/09), com outro espaçamento
          que o das sub-páginas da empresa. */}
      <Breadcrumb
        items={[
          { label: "Empresas", href: "/empresas" },
          // Sem o corte de 200px (pente fino de 05/12/2026, BUG-1077): é o
          // último item, com a linha inteira livre, e cortava sem dica.
          { label: company.name },
        ]}
      />

      <CompanyHeader
        id={company.id}
        numero={company.number}
        name={nomeExibicao(company)}
        tradeName={razaoSocialSecundaria(company) ?? company.tradeName}
        kind={company.kind}
        cnpj={company.cnpj}
        cpf={company.cpf}
        status={company.status}
        city={company.city}
        stateCode={company.stateCode}
        email={company.email}
        phone={company.phone}
        logoUrl={company.logoUrl}
        canEdit={canEdit}
        canRemoveLogo={podeExcluir(ctx)}
        canRequestHandoff={canRequestHandoff}
        podeExcluir={podeExcluir(ctx)}
      />

      <CompanyDetailTabs
        portal={
          portal ? (
            <div className="space-y-4">
              <AcessoAoPortalDaEmpresa
                empresa={{
                  id: company.id,
                  nome: nomeExibicao(company),
                  filiais: company.filiais.length,
                  matriz: company.parent ? { id: company.parent.id, nome: nomeExibicao(company.parent) } : null,
                }}
                acessos={portal.acessos}
                outras={portal.outras}
                podeExcluir={podeExcluir(ctx)}
                criarAction={criarAcessoDoPortal}
                ligarAction={ligarEmpresaAoAcesso}
                desligarAction={desligarEmpresaDoAcesso}
                enviarLinkAction={enviarLinkDeSenha}
                alternarAction={alternarAcessoDoPortal}
                resumoParaExcluirAction={resumoDoAcessoParaExcluir}
                excluirAction={excluirAcessoDoPortal}
              />
              {telasDoPortal && (
                <TelasDoPortalDaEmpresa
                  companyId={company.id}
                  telas={telasDoPortal.telas}
                  definirAction={definirTelaDaEmpresa}
                  somenteLeitura={telasDoPortal.situacao !== "ok" || ctx.subscriptionReadOnly}
                  aviso={
                    telasDoPortal.situacao === "sem-tabela"
                      ? FALTA_ATUALIZAR_O_BANCO_DAS_EXCECOES
                      : telasDoPortal.situacao === "erro"
                        ? "Não foi possível ler as telas do portal agora. Atualize a página em instantes."
                        : ctx.subscriptionReadOnly
                          ? "A assinatura está em somente leitura: dá para ver, mas não para mudar."
                          : null
                  }
                />
              )}
            </div>
          ) : undefined
        }
        overview={
          <div className="space-y-4">
            <AiCompanySummary action={gerarResumoEmpresa.bind(null, company.id)} />
            <CompanyOverviewSection company={company} />
            {isFullWrite(ctx.role) && !ctx.subscriptionReadOnly && (
              <EmpresaDoEscritorio marcada={company.isOfficeCompany} marcar={marcarEmpresaDoEscritorio.bind(null, company.id)} />
            )}
            {/* Um cartão só para a Receita (16/11/2026, melhoria-715): a autorização
                e o que vem do Serpro, cada parte com o próprio portão. */}
            {(autorizacao || receita) && (
              <ReceitaFederalNaFicha
                autorizacao={
                  autorizacao
                    ? { dados: autorizacao, nome: nomeExibicao(company), hoje: hojeIso(), podeEditar: acessoAutorizacao!.podeEditar, serpro: serproPronto }
                    : null
                }
                receita={
                  receita
                    ? {
                        dados: receita,
                        companyId: company.id,
                        podePedir: acessoAutorizacao!.podeEditar,
                        podeAbrir: acessoAutorizacao!.podeConfigurar,
                        motivo: prontidaoSerpro && !prontidaoSerpro.pronta ? prontidaoSerpro.motivo : null,
                        guiaSugerida: guiaDoRegime(company.taxRegimeKind),
                      }
                    : null
                }
              />
            )}
            <ServicesSection
              companyId={company.id}
              services={company.services}
              sectorLabels={sectorMaps.labels}
              sectorColors={sectorMaps.colors}
              manageableSectors={manageableSectors}
              usersBySector={usersBySector}
              addAction={adicionarServico}
              assignAction={atribuirResponsavelServico}
            />
          </div>
        }
        filiais={
          <CompanyFiliaisSection
            matriz={company.parent}
            filiais={company.filiais}
            statusLabel={STATUS_LABEL}
            statusColor={STATUS_COLOR}
          />
        }
        sped={
          sped ? (
            <AbaSpedDaEmpresa
              action={salvarAbaSpedDaEmpresa}
              companyId={company.id}
              valores={sped.valores}
              podeCadastro={sped.podeCadastro && !ctx.subscriptionReadOnly}
              podePerfil={sped.podePerfil && !ctx.subscriptionReadOnly}
              contabilistaPadrao={sped.contabilistaPadrao}
            />
          ) : undefined
        }
        people={<CompanyPeopleSection companyId={company.id} people={company.people} />}
        operations={<CompanyOperationsSection companyId={company.id} numero={company.number} />}
        documents={
          arquivos ? undefined : (
            <DocumentsSection
              semTitulo
              entityType="COMPANY"
              entityId={company.id}
              canUpload={canEdit}
              documents={documents.map((d) => ({
                id: d.id,
                fileName: d.fileName,
                category: d.category,
                sensitive: d.sensitive,
                uploadedByName: d.uploadedBy.name,
                createdAtLabel: formatInstantDate(d.createdAt),
                expiresAtLabel: d.expiresAt ? formatCalendarDate(d.expiresAt) : null,
                expired: d.expiresAt != null && d.expiresAt < new Date(),
              }))}
            />
          )
        }
        files={
          arquivos ? (
            <NavegadorDeArquivos dados={arquivos} base={`/arquivos/empresa/${company.id}`} rotuloDaRaiz="Pastas da empresa" />
          ) : undefined
        }
        conversations={
          <Card className="px-4 py-2">
            <AtendimentosDoCadastro atendimentos={conversations} />
          </Card>
        }
        history={
          <CompanyHistorySection
            pipelineItems={pipelineItems.map((p) => ({
              id: p.id,
              number: p.number,
              pipelineId: p.pipeline.id,
              pipelineName: p.pipeline.name,
              pipelineSectorCode: p.pipeline.sectorCode,
              stageName: p.stage.name,
            }))}
            activities={activities.map((a) => ({
              id: a.id,
              type: a.type,
              content: a.content,
              createdAt: a.createdAt,
              userName: a.user.name,
              contextLabel: a.pipelineItem.pipeline.name,
            }))}
          />
        }
      />
    </PageContainer>
  );
}
