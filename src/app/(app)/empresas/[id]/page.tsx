import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { ehPrefetch } from "@/lib/manutencao/regras";
import { getPrisma } from "@/lib/prisma";
import { abrirPeloEndereco } from "@/lib/enderecoCurtoServidor";
import { adicionarServico, marcarResponsavelDoServico, marcarEmpresaDoEscritorio } from "../actions";
import { getAuthContext, canWrite, canAct, isFullWrite, canManageSector, podeExcluir } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { getSectorMaps, getAllSectors } from "@/lib/sectors";
import { getSectorUsers } from "@/lib/sectorUsers";
import { listDocuments } from "@/lib/documents";
import { formatCalendarDate, formatCnpj, formatInstantDate } from "@/lib/format";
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
import { leituraDaFicha } from "@/lib/societario/ieDoPr/painel";
import { ServicesSection } from "@/components/empresas/ServicesSection";
import { ORDEM_DOS_RESPONSAVEIS } from "@/lib/empresas/responsaveisDoServicoServidor";
import { CompanyPeopleSection } from "@/components/empresas/CompanyPeopleSection";
import { CompanyOperationsSection } from "@/components/empresas/CompanyOperationsSection";
import { CompanyHistorySection } from "@/components/empresas/CompanyHistorySection";
import { DocumentsSection } from "@/components/documents/DocumentsSection";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { Selo } from "@/components/ui/Selo";
import { NovoContato } from "@/components/contatos/NovoContato";
import { criarContato } from "@/app/(app)/contatos/actions";
import { contatosDaEmpresa } from "@/lib/contatos/consultas";
import { veColaboradoresNaFicha } from "@/lib/empresas/colaboradoresNaFicha";
import { colaboradoresNaFicha } from "@/lib/colaboradores/consultas";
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
      services: {
        orderBy: { createdAt: "asc" },
        // Os responsáveis na ordem da lista: o primeiro é o principal (09/12/2026, MEL-1283).
        include: { responsaveis: { orderBy: ORDEM_DOS_RESPONSAVEIS, select: { user: { select: { id: true, name: true, photoUrl: true } } } } },
      },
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
  if (!ehPrefetch(await headers())) after(() => gravarUltimaEmpresa(ctx, empresaAberta));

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
  // As telas do portal só para esta empresa (02/12/2026, FUN-968) eram uma
  // lista longa nesta aba; desde 07/12/2026 (Notion, ponto 6) são um botão que
  // leva à configuração das telas, já nesta empresa — só para quem configura
  // (a régua de `definirTelaDaEmpresa` e de Administração › Portal do cliente).
  const telasDoPortalHref = portal && isFullWrite(ctx.role) ? `/admin/portal?aba=telas&empresa=${encodeURIComponent(company.id)}` : null;

  // A aba SPED (04/12/2026, MIG-1056, Empresas A): para quem vê o SPED do Fiscal, em empresa com CNPJ.
  const sped = await abaSpedDaFicha(ctx, company);

  // Os atendimentos do WhatsApp do escritório (02/12/2026, MIG-967; eram as
  // conversas do Chatwoot). Falhar aqui não derruba a ficha.
  const conversations = await atendimentosDoCadastro(ctx, { companyId: id }).catch((err) => {
    console.error("[empresas:ficha] atendimentos", err);
    return [];
  });
  const conversasAbertas = conversations.filter((c) => c.situacao !== "ENCERRADO").length;

  // A aba Contatos (Notion 07/12/2026, ponto 27, MEL-1204): os contatos da
  // empresa, que todo usuário vê, e os Colaboradores no DP só para quem é do DP
  // ou tem permissão no setor (regra do Kauan). Para os outros a ficha nem lê
  // as pessoas. Na empresa do escritório o quadro é a equipe (MEL-1141), com o
  // mesmo recorte da tela dos Colaboradores.
  const [contatos, colaboradores, leituraDaIE] = await Promise.all([
    contatosDaEmpresa(ctx.tenantId, company.id),
    veColaboradoresNaFicha(ctx).then((ve) => (ve ? colaboradoresNaFicha(ctx, company.id, new Date()) : null)),
    // A inscrição estadual no arquivo da Receita do PR (16/12/2026, MEL-1371).
    leituraDaFicha(ctx.tenantId, company.id),
  ]);
  const podeCriarContato = !ctx.subscriptionReadOnly && canAct(ctx.role);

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
        logoUrl={company.logoUrl}
        canEdit={canEdit}
        canRemoveLogo={podeExcluir(ctx)}
        canRequestHandoff={canRequestHandoff}
        podeExcluir={podeExcluir(ctx)}
        regime={company.taxRegime}
        anoDeAbertura={company.kind === "PESSOA_JURIDICA" && company.foundationDate ? company.foundationDate.getUTCFullYear() : null}
        setores={company.services
          .filter((s) => s.status === "ACTIVE")
          .map((s) => ({ label: sectorMaps.labels[s.sectorCode] ?? s.sectorCode, color: sectorMaps.colors[s.sectorCode] ?? "var(--c41-fg-muted)" }))}
        empresaDoEscritorio={{
          marcada: company.isOfficeCompany,
          // A troca é do administrador (MEL-1141); mora no "⋯" desde 07/12/2026.
          marcar: isFullWrite(ctx.role) && !ctx.subscriptionReadOnly ? marcarEmpresaDoEscritorio.bind(null, company.id) : undefined,
        }}
      />

      <CompanyDetailTabs
        portal={
          portal ? (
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
              telasHref={telasDoPortalHref}
            />
          ) : undefined
        }
        overview={
          // Duas colunas (Notion 07/12/2026, ponto 26, opção A, MEL-1203): à
          // esquerda o que muda (o Resumo de IA em destaque e a Receita
          // Federal); à direita os serviços e o cadastro. Desde 09/12/2026
          // (MEL-1283, escolha 1.3) os Serviços contratados vêm em cima — é o
          // que a equipe procura (quem atende a empresa) e não é mais
          // empurrado quando um bloco do cadastro abre. Um componente por
          // bloco: inverter a ordem é trocar as duas linhas.
          // `items-start`: a coluna mais curta não estica (DESIGN-SYSTEM-CONVERSA).
          <div className="grid items-start gap-4 xl:grid-cols-5">
          <div className="min-w-0 space-y-4 xl:col-span-3">
            <AiCompanySummary action={gerarResumoEmpresa.bind(null, company.id)} />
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
          </div>
          <div className="min-w-0 space-y-4 xl:col-span-2">
            <ServicesSection
              companyId={company.id}
              services={company.services.map((s) => ({
                id: s.id,
                sectorCode: s.sectorCode,
                status: s.status,
                responsaveis: s.responsaveis.map((r) => ({ id: r.user.id, nome: r.user.name, foto: r.user.photoUrl })),
              }))}
              sectorLabels={sectorMaps.labels}
              sectorColors={sectorMaps.colors}
              manageableSectors={manageableSectors}
              usersBySector={usersBySector}
              addAction={adicionarServico}
              marcarAction={marcarResponsavelDoServico}
            />
            <CompanyOverviewSection company={company} leituraDaIE={leituraDaIE} />
          </div>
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
        people={
          <CompanyPeopleSection
            companyId={company.id}
            contatos={contatos}
            colaboradores={colaboradores}
            novoContato={
              podeCriarContato ? (
                <NovoContato
                  action={criarContato}
                  empresas={[{ id: company.id, nome: nomeExibicao(company), documento: company.cnpj ? formatCnpj(company.cnpj) : null }]}
                  empresaInicial={company.id}
                  botao={{ variant: "secondary", size: "xs" }}
                />
              ) : undefined
            }
          />
        }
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
          // O resumo no topo (Notion 07/12/2026, ponto 28, opção A): quantas
          // conversas e quantas ainda abertas, na linha de título do cartão.
          <ListaComTitulo
            titulo="Conversas"
            contagem={conversations.length}
            rotuloDaContagem={conversations.length === 1 ? "1 atendimento" : `${conversations.length} atendimentos`}
            acao={conversasAbertas > 0 ? <Selo tom="marca">{conversasAbertas === 1 ? "1 em aberto" : `${conversasAbertas} em aberto`}</Selo> : undefined}
          >
            <div className="px-3 py-1">
              <AtendimentosDoCadastro atendimentos={conversations} />
            </div>
          </ListaComTitulo>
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
