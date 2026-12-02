import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { MessageCircle, Building2, User, Gauge, Settings, ClipboardCheck, PenLine, Timer, Mail, Phone, Headset } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { getAuthContext, isFullAccess, isFullWrite, canViewSector, podeExcluir } from "@/lib/auth/context";
import { canWriteEntity } from "@/lib/auth/policy";
import { PainelDeCadastro } from "@/components/admin/PainelDeCadastro";
import { PapeisDosAtendentes } from "@/components/admin/PapeisDosAtendentes";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { scopedChatwootConversationWhere } from "@/lib/auth/scope";
import { isChatwootConfigured } from "@/lib/chatwoot/connection";
import { chaveDoSegmento, indexarVinculosPorNome, normalizarNomeAtendente } from "@/lib/chatwoot/evaluation";
import { channelLabel, statusLabel } from "@/lib/chatwoot/labels";
import { formatInstantDate, formatarNumero } from "@/lib/format";
import { PageContainer } from "@/components/shared/PageContainer";
import { Pagination } from "@/components/shared/Pagination";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { EmptyState } from "@/components/ui/EmptyState";
import { AtendimentosAccordion, STATUS_BADGE } from "@/components/conversas/AtendimentosAccordion";
import { AcaoRapida, BarraDoPainel, CaixaDeConversas, CartaoDeConversa, ColunaDaLista, LinhasDeInfo, PainelDeConversa, PainelVazio } from "@/components/conversas/caixa/Caixa";
import { quandoCurto } from "@/lib/conversas/caixa";
import { VincularContato } from "@/components/conversas/VincularContato";
import { ConversasFilterBar } from "@/components/conversas/ConversasFilterBar";
import { AgentCard } from "@/components/avaliacaoAtendimentos/AgentCard";
import { gerarResumoAgente, excluirConversaDaAvaliacao } from "./actions";

const MODULO = "controladoria_conversas";
const PER_PAGE = 15; // contatos por página (cada um pode ter N atendimentos)

type SearchParams = {
  search?: string; status?: string; canal?: string; atendente?: string;
  de?: string; ate?: string; page?: string; id?: string; view?: string;
  /** O contato aberto no painel (id do vínculo do Chatwoot, ou "sem-contato"). */
  contato?: string;
  /** "1" abre o painel dos papéis dos atendentes, na Avaliação (02/12/2026). */
  papeis?: string;
};

// Visão de auditoria: agrupada por contato, com os atendimentos (janelas de
// 24h do Chatwoot) colapsados por data — pensada pra busca de atendimentos
// antigos, não pra operação de chat em tempo real (isso continua no Chatwoot).
// A Avaliação de Atendimentos (nota gerada por IA) vive aqui dentro como uma
// segunda visão (?view=avaliacao) em vez de item de menu próprio — as duas
// telas falam do mesmo dado (atendimentos do Chatwoot), só com lentes diferentes.
export default async function ConversasPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const ctx = await getAuthContext();
  // Módulo do setor Controladoria desde 30/09 (era do menu geral): vê quem é
  // do setor que opera o módulo, como em qualquer outra tela de setor.
  const setores = (await setoresDoModulo(ctx.tenantId, MODULO)) ?? ["controladoria"];
  if (!canViewSector(ctx, setores) || !(await isModuleEnabled(ctx.tenantId, MODULO))) notFound();

  const configured = await isChatwootConfigured(ctx.tenantId);
  if (!configured) {
    // Com o título da tela mesmo sem o Chatwoot (P04, 15/10/2026): abria só
    // com o vazio, sem dizer em que tela a pessoa estava.
    return (
      <PageContainer>
        <PageHeader title="Conversas" />
        <EmptyState
          icon={<MessageCircle />}
          title="Chatwoot não conectado"
          // Sem o "Ir para Integrações" (02/12/2026, MEL-945): o bloco do
          // Chatwoot saiu da tela de Integrações, e o menu já esconde Conversas
          // de quem não tem a conexão — aqui só chega quem tem o endereço.
          description="Este escritório não tem conexão com o Chatwoot, então não há histórico de conversas para mostrar."
        />
      </PageContainer>
    );
  }

  const view = params.view === "avaliacao" ? "avaliacao" : "lista";
  // Os papéis dos atendentes (Recepção e Automação) moravam no bloco do
  // Chatwoot em Integrações, que saiu em 02/12/2026 (MEL-945): vieram para cá,
  // num painel ao lado da Avaliação, que é quem usa os papéis. Mesmo público de
  // antes: quem administra o escritório.
  const podeVerPapeis = isFullWrite(ctx.role);
  const papeisAbertos = view === "avaliacao" && podeVerPapeis && params.papeis === "1";

  return (
    // Na lista, a caixa de conversas ocupa o resto da janela e a página não
    // rola (14/10/2026); a Avaliação é uma página comprida, que rola normal.
    <PageContainer className={view === "lista" ? "h-full flex flex-col" : ""}>
      {/* Cabeçalho padrão (30/09): o PageHeader estava aninhado com o subtítulo
          escrito à parte, e "Gerenciar atendentes" era um Link estilizado. */}
      <PageHeader
        title="Conversas"
        action={
          view === "avaliacao" &&
          podeVerPapeis && (
            // Quem cada um é na equipe continua em Usuários (3A, 20/10).
            <Button href="/conversas?view=avaliacao&papeis=1" variant="secondary">
              <Settings size={14} /> Papéis dos atendentes
            </Button>
          )
        }
      />

      {papeisAbertos && (
        <PainelDeCadastro titulo="Papéis dos atendentes" voltarPara="/conversas?view=avaliacao" largo>
          <p className="text-fs-2 text-fg-muted">
            “Recepção” é quem recebe o atendimento antes de passar para o setor; “Automação” é a conta que a integração usa para as mensagens automáticas. Vale para as próximas avaliações.
          </p>
          <PapeisDosAtendentes tenantId={ctx.tenantId} canEdit={canWriteEntity(ctx)} />
        </PainelDeCadastro>
      )}

      {/* As duas visões são abas — trocam a tela. Eram abas escritas à mão; agora
          são as `AbasDeLink` do resto do Connect. */}
      <AbasDeLink
        ativa={view}
        abas={[
          { chave: "lista", rotulo: "Atendimentos", href: "/conversas", icone: <MessageCircle /> },
          { chave: "avaliacao", rotulo: "Avaliação", href: "/conversas?view=avaliacao", icone: <Gauge /> },
        ]}
      />

      {view === "avaliacao" ? <AvaliacaoView ctx={ctx} /> : <ListaAtendimentosView ctx={ctx} params={params} />}
    </PageContainer>
  );
}

type Ctx = Awaited<ReturnType<typeof getAuthContext>>;

async function ListaAtendimentosView({ ctx, params }: { ctx: Ctx; params: SearchParams }) {
  const { search, status, canal, atendente, de, ate, page, id, contato } = params;
  const prisma = getPrisma();

  // "Abrir conversa em Conversas" (vindo da Avaliação) manda ?id=X — busca
  // dedicada e independente dos filtros/paginação da lista abaixo, porque o
  // atendimento em questão podia estar em outra página ou ser filtrado pelos
  // parâmetros atuais, fazendo o link cair de volta na lista genérica sem
  // nunca abrir a conversa pedida.
  const focusedConversation = id
    ? await prisma.chatwootConversation.findFirst({
        where: { id, ...scopedChatwootConversationWhere(ctx) },
        include: { contactLink: { include: { person: { select: { id: true, name: true } }, company: { select: { id: true, name: true } } } } },
      })
    : null;

  // Filtro de período sobre a data do atendimento (lastActivityAt). `ate` é
  // inclusivo — soma 1 dia e usa lt.
  const deDate = de ? new Date(`${de}T00:00:00`) : null;
  const ateDate = ate ? new Date(new Date(`${ate}T00:00:00`).getTime() + 24 * 60 * 60 * 1000) : null;

  // Agrupado por LABEL (não pelo valor cru) — "Channel::Api" e "unknown" caem
  // os dois em "WhatsApp" (ver labels.ts), e sem agrupar apareciam dois
  // botões "WhatsApp" repetidos na barra de filtros.
  const rawChannels = await prisma.chatwootConversation.findMany({
    where: scopedChatwootConversationWhere(ctx),
    distinct: ["channel"],
    select: { channel: true },
    take: 20,
  });
  const channelGroups = new Map<string, string[]>();
  for (const { channel } of rawChannels) {
    const label = channelLabel(channel);
    channelGroups.set(label, [...(channelGroups.get(label) ?? []), channel]);
  }
  const channelLabels = [...channelGroups.keys()];

  const convWhere = {
    ...scopedChatwootConversationWhere(ctx),
    ...(status ? { status } : {}),
    ...(canal && channelGroups.has(canal) ? { channel: { in: channelGroups.get(canal)! } } : {}),
    ...(atendente ? { assigneeLabel: atendente } : {}),
    ...(deDate || ateDate
      ? { lastActivityAt: { ...(deDate ? { gte: deDate } : {}), ...(ateDate ? { lt: ateDate } : {}) } }
      : {}),
    ...(search
      ? {
          OR: [
            { lastMessagePreview: { contains: search } },
            { contactLink: { chatwootName: { contains: search } } },
            { contactLink: { chatwootEmail: { contains: search } } },
            { contactLink: { chatwootPhoneE164: { contains: search } } },
            { contactLink: { person: { name: { contains: search } } } },
            { contactLink: { company: { name: { contains: search } } } },
          ],
        }
      : {}),
  };

  const linkWhere = { tenantId: ctx.tenantId, conversations: { some: convWhere } };

  async function loadConversasData() {
    return Promise.all([
      prisma.chatwootContactLink.findMany({
        where: linkWhere,
        orderBy: { updatedAt: "desc" },
        skip: (Math.max(1, parseInt(page ?? "1")) - 1) * PER_PAGE,
        take: PER_PAGE,
        include: {
          person: { select: { id: true, name: true } },
          company: { select: { id: true, name: true } },
          conversations: { where: convWhere, orderBy: { lastActivityAt: "desc" } },
        },
      }),
      prisma.chatwootContactLink.count({ where: linkWhere }),
      // Conversas sem contato identificado no Chatwoot — agrupadas num card próprio.
      prisma.chatwootConversation.findMany({ where: { ...convWhere, contactLinkId: null }, orderBy: { lastActivityAt: "desc" }, take: 50 }),
      prisma.chatwootConversation.findMany({
        where: { ...scopedChatwootConversationWhere(ctx), assigneeLabel: { not: null } },
        distinct: ["assigneeLabel"],
        select: { assigneeLabel: true },
        orderBy: { assigneeLabel: "asc" },
        take: 50,
      }),
    ]);
  }

  // Defensivo: se a migration mais recente ainda não foi aplicada em produção
  // (coluna nova referenciada pelo schema, mas ausente no banco) ou o Chatwoot
  // estiver instável, essa consulta falha — melhor mostrar um estado de erro
  // específico desta página do que derrubar tudo no error boundary genérico.
  let links: Awaited<ReturnType<typeof loadConversasData>>[0] = [];
  let totalContacts = 0;
  let orphanConversations: Awaited<ReturnType<typeof loadConversasData>>[2] = [];
  let assignees: Awaited<ReturnType<typeof loadConversasData>>[3] = [];
  let loadError = false;

  try {
    [links, totalContacts, orphanConversations, assignees] = await loadConversasData();
  } catch (err) {
    console.error("[conversas:page] falha ao consultar atendimentos — migration pendente ou Chatwoot indisponível?", err);
    loadError = true;
  }

  const pageNum = Math.max(1, parseInt(page ?? "1"));
  const totalPages = Math.ceil(totalContacts / PER_PAGE);
  // Vincular e desvincular contato: só o administrador. Era `isFullAccess`, que
  // deixava o Somente leitura mexer no vínculo (13/10/2026).
  const canManageLinks = podeExcluir(ctx);

  if (loadError) {
    return (
      <EmptyState
        icon={<MessageCircle />}
        title="Não foi possível carregar as conversas"
        description="Tente novamente em alguns instantes. Se persistir, confirme com o administrador se a última atualização do Connect foi aplicada por completo."
      />
    );
  }

  function buildUrl(extra: Record<string, string | undefined>) {
    const q = new URLSearchParams();
    const merged = { search, status, canal, atendente, de, ate, page, contato, id, ...extra };
    for (const [k, v] of Object.entries(merged)) if (v) q.set(k, v);
    return `/conversas?${q.toString()}`;
  }

  const toResumo = (c: (typeof orphanConversations)[number]) => ({
    id: c.id,
    dateLabel: c.lastActivityAt ? formatInstantDate(c.lastActivityAt) : "Sem data",
    channelLabel: channelLabel(c.channel),
    statusLabel: statusLabel(c.status),
    status: c.status,
    assigneeLabel: c.assigneeLabel,
    messageCount: c.messageCount,
  });

  // ── A caixa de conversas (09/10/2026) ──────────────────────────────────────
  // Cada contato é um cartão; o escolhido (`?contato=`) abre no painel com os
  // atendimentos. "Abrir conversa em Conversas" (?id=) abre o contato daquele
  // atendimento com ele expandido — mesmo fora da página ou dos filtros.
  const agora = new Date();
  const SEM_CONTATO = "sem-contato";
  const nomeDoContato = (l: { person: { name: string } | null; company: { name: string } | null; chatwootName: string | null; chatwootEmail: string | null; chatwootPhoneE164: string | null }) =>
    l.person?.name ?? l.company?.name ?? l.chatwootName ?? l.chatwootEmail ?? l.chatwootPhoneE164 ?? "Contato sem identificação";
  const escolhido = contato ?? (focusedConversation ? (focusedConversation.contactLinkId ?? SEM_CONTATO) : null);

  const contatoAberto =
    escolhido && escolhido !== SEM_CONTATO
      ? (links.find((l) => l.id === escolhido) ??
        (await prisma.chatwootContactLink.findFirst({
          where: { id: escolhido, tenantId: ctx.tenantId },
          include: {
            person: { select: { id: true, name: true } },
            company: { select: { id: true, name: true } },
            conversations: { where: scopedChatwootConversationWhere(ctx), orderBy: { lastActivityAt: "desc" } },
          },
        })))
      : null;
  const orfasAbertas =
    escolhido === SEM_CONTATO
      ? focusedConversation && !focusedConversation.contactLinkId && !orphanConversations.some((c) => c.id === focusedConversation.id)
        ? [focusedConversation, ...orphanConversations]
        : orphanConversations
      : [];

  // ↑↓ andam pelos cartões da página, com "sem contato" no fim.
  const ordem = [...links.map((l) => l.id), ...(orphanConversations.length > 0 ? [SEM_CONTATO] : [])];
  const posicao = escolhido ? ordem.indexOf(escolhido) : -1;
  const hrefDoContato = (c: string | null) => (c ? buildUrl({ contato: c, id: undefined }) : null);

  const cartoes = (
    <>
      {links.map((link) => {
        const ultima = link.conversations[0];
        const nome = nomeDoContato(link);
        return (
          <CartaoDeConversa
            key={link.id}
            href={buildUrl({ contato: link.id, id: undefined })}
            nome={nome}
            nomeDasIniciais={link.person?.name ?? link.company?.name ?? link.chatwootName ?? null}
            selo={ultima ? { tom: STATUS_BADGE[ultima.status] ?? "neutro", texto: statusLabel(ultima.status) } : null}
            quando={quandoCurto(ultima?.lastActivityAt ?? null, agora)}
            contexto={[
              ultima ? channelLabel(ultima.channel) : null,
              ultima?.assigneeLabel ?? null,
              `${link.conversations.length} atendimento${link.conversations.length !== 1 ? "s" : ""}`,
            ]
              .filter(Boolean)
              .join(" · ")}
            previa={ultima?.lastMessagePreview ?? null}
            selecionada={escolhido === link.id}
          />
        );
      })}
      {orphanConversations.length > 0 && (
        <CartaoDeConversa
          href={buildUrl({ contato: SEM_CONTATO, id: undefined })}
          nome="Sem contato identificado"
          nomeDasIniciais={null}
          quando={quandoCurto(orphanConversations[0]?.lastActivityAt ?? null, agora)}
          contexto={`${orphanConversations.length} atendimento${orphanConversations.length !== 1 ? "s" : ""} sem contato no Chatwoot`}
          selecionada={escolhido === SEM_CONTATO}
        />
      )}
    </>
  );

  const barra = (data: Date | null | undefined) => (
    <BarraDoPainel
      fecharHref={buildUrl({ contato: undefined, id: undefined })}
      anteriorHref={posicao > 0 ? hrefDoContato(ordem[posicao - 1]!) : null}
      proximaHref={posicao >= 0 && posicao < ordem.length - 1 ? hrefDoContato(ordem[posicao + 1]!) : null}
      data={data ? `Último atendimento: ${formatInstantDate(data)}` : null}
    />
  );

  let painel: React.ReactNode;
  if (contatoAberto) {
    const nome = nomeDoContato(contatoAberto);
    const linkedLabel = contatoAberto.person?.name ?? contatoAberto.company?.name ?? null;
    const linkedHref = contatoAberto.person ? `/pessoas/${contatoAberto.person.id}` : contatoAberto.company ? `/empresas/${contatoAberto.company.id}` : null;
    const ultima = contatoAberto.conversations[0];
    const canais = [...new Set(contatoAberto.conversations.map((c) => channelLabel(c.channel)))];
    painel = (
      <PainelDeConversa
        barra={barra(ultima?.lastActivityAt)}
        etiquetas={[
          ...canais.map((c) => <span key={c}>{c}</span>),
          linkedLabel ? <span key="v">Vinculado a {linkedLabel}</span> : <span key="v" className="text-fg-muted">Sem vínculo no Connect</span>,
        ]}
        titulo={nome}
        acoes={
          <>
            {linkedHref && (
              <AcaoRapida icone={contatoAberto.person ? <User /> : <Building2 />} href={linkedHref}>
                Abrir {contatoAberto.person ? "pessoa" : "empresa"}
              </AcaoRapida>
            )}
            <span className="pl-2">
              <VincularContato contactLinkId={contatoAberto.id} linkedLabel={linkedLabel} canManage={canManageLinks} />
            </span>
          </>
        }
        infos={
          <LinhasDeInfo
            itens={[
              { icone: <Mail />, rotulo: "E-mail", valor: contatoAberto.chatwootEmail ?? <span className="text-fg-muted">—</span>, copiar: contatoAberto.chatwootEmail },
              {
                icone: <Phone />,
                rotulo: "Telefone",
                valor: contatoAberto.chatwootPhoneE164 ? <span className="tabular-nums">{contatoAberto.chatwootPhoneE164}</span> : <span className="text-fg-muted">—</span>,
                copiar: contatoAberto.chatwootPhoneE164,
              },
              { icone: <MessageCircle />, rotulo: "Atendimentos", valor: <span className="tabular-nums">{contatoAberto.conversations.length}</span> },
              { icone: <Headset />, rotulo: "Último atendente", valor: ultima?.assigneeLabel ?? <span className="text-fg-muted">sem atendente</span> },
            ]}
          />
        }
      >
        <div className="px-5 sm:px-6 py-4">
          <h3 className="text-card-title font-semibold text-fg mb-2">Atendimentos</h3>
          {contatoAberto.conversations.length === 0 ? (
            <p className="text-ui text-fg-muted">Nenhum atendimento ao seu alcance.</p>
          ) : (
            <AtendimentosAccordion atendimentos={contatoAberto.conversations.map(toResumo)} defaultOpenId={id} />
          )}
        </div>
      </PainelDeConversa>
    );
  } else if (escolhido === SEM_CONTATO && orfasAbertas.length > 0) {
    painel = (
      <PainelDeConversa
        barra={barra(orfasAbertas[0]?.lastActivityAt)}
        titulo="Sem contato identificado"
        subtitulo="Atendimentos que chegaram do Chatwoot sem contato. Somente leitura."
      >
        <div className="px-5 sm:px-6 py-4">
          <AtendimentosAccordion atendimentos={orfasAbertas.map(toResumo)} defaultOpenId={id} />
        </div>
      </PainelDeConversa>
    );
  } else {
    painel = (
      <PainelVazio
        icone={<MessageCircle />}
        titulo={id ? "Atendimento não encontrado" : "Escolha um contato"}
        texto={
          id
            ? "O atendimento não existe mais ou está fora do seu escopo."
            : "Os atendimentos de cada contato aparecem aqui, com as mensagens. Use ↑↓ no painel para passar de um contato para outro."
        }
      />
    );
  }

  const totalAtendimentos = links.reduce((sum, l) => sum + l.conversations.length, 0) + orphanConversations.length;

  return (
    <>
      {/* Filtros: busca + botão "Filtros" (período, atendente, status e canal). */}
      <ConversasFilterBar
        search={search ?? ""}
        status={status ?? ""}
        atendente={atendente ?? ""}
        de={de ?? ""}
        ate={ate ?? ""}
        canal={canal && channelGroups.has(canal) ? canal : ""}
        assignees={assignees.map((a) => a.assigneeLabel!)}
        canais={channelLabels.length > 1 ? channelLabels : []}
      />

      <CaixaDeConversas
        aberta={!!(contatoAberto || (escolhido === SEM_CONTATO && orfasAbertas.length > 0))}
        lista={
          <ColunaDaLista
            topo={
              <p className="text-micro text-fg-muted">
                {totalContacts} contato{totalContacts !== 1 ? "s" : ""} · {totalAtendimentos} atendimento{totalAtendimentos !== 1 ? "s" : ""} nesta página
              </p>
            }
            rodape={
              <Pagination
                page={pageNum}
                totalPages={totalPages}
                buildHref={(p) => buildUrl({ page: String(p), contato: undefined, id: undefined })}
                total={totalContacts}
                rotulo={totalContacts === 1 ? "contato" : "contatos"}
              />
            }
          >
            {links.length === 0 && orphanConversations.length === 0 ? (
              <EmptyState
                icon={<MessageCircle />}
                title="Nenhum atendimento encontrado"
                description="Tente ajustar a busca ou os filtros, ou aguarde a próxima sincronização."
              />
            ) : (
              cartoes
            )}
          </ColunaDaLista>
        }
        painel={painel}
      />
    </>
  );
}

// Painel agregado de Avaliação de Atendimentos (nota 0-100 = Escrita 0-50 +
// SLA 0-50, ver src/lib/chatwoot/evaluation.ts) — mesma RBAC da lista: qualquer
// usuário do tenant visualiza, só isFullAccess gera resumo/gerencia vínculo.
// Migrado de /avaliacao-atendimentos pra dentro de /conversas (mesma base de
// dados, visões diferentes — não fazia sentido como item de menu à parte).
async function AvaliacaoView({ ctx }: { ctx: Ctx }) {
  const prisma = getPrisma();
  const canManage = isFullAccess(ctx.role);
  // Tirar atendimento da avaliação é mais restrito que administrar o tenant:
  // muda a nota de outra pessoa, então é só SUPER_ADMIN.
  const podeExcluir = ctx.role === "SUPER_ADMIN";

  async function loadData() {
    return Promise.all([
      prisma.conversationEvaluation.findMany({
        // Conversa excluída não deveria ter avaliação (o motor apaga ao
        // excluir), mas o filtro fica aqui como segunda linha: se uma sobrar
        // por qualquer caminho, ela não entra na média de ninguém.
        where: { tenantId: ctx.tenantId, conversation: { excludedFromEvaluation: false } },
        orderBy: { evaluatedAt: "desc" },
        // Dobrado desde a separação em segmentos: um atendimento rende até duas
        // linhas, e manter 500 cobriria metade das conversas de antes.
        take: 1000,
        select: {
          id: true,
          segment: true,
          handlerLabel: true,
          score: true,
          writingScore: true,
          slaScore: true,
          reasoning: true,
          evaluatedAt: true,
          conversation: { select: { id: true } },
        },
      }),
      prisma.chatwootAgentLink.findMany({
        where: { tenantId: ctx.tenantId },
        include: { linkedUser: { select: { name: true, email: true, photoUrl: true } } },
      }),
      prisma.agentEvaluationSummary.findMany({ where: { tenantId: ctx.tenantId } }),
      // Atendimento que a recepção resolveu sozinha: tem triagem e nenhuma
      // tratativa. Contado por consulta, e não sobre a página carregada, porque
      // o par pode cair fora do `take` e o número passaria a mentir.
      prisma.conversationEvaluation.count({
        where: {
          tenantId: ctx.tenantId,
          segment: "TRIAGEM",
          conversation: { excludedFromEvaluation: false, evaluations: { none: { segment: "TRATATIVA" } } },
        },
      }),
    ]);
  }

  let evaluations: Awaited<ReturnType<typeof loadData>>[0] = [];
  let agentLinks: Awaited<ReturnType<typeof loadData>>[1] = [];
  let summaries: Awaited<ReturnType<typeof loadData>>[2] = [];
  let resolvidosNaTriagem = 0;
  let loadError = false;
  try {
    [evaluations, agentLinks, summaries, resolvidosNaTriagem] = await loadData();
  } catch (err) {
    console.error("[conversas:avaliacao] falha ao consultar avaliações — migration pendente?", err);
    loadError = true;
  }

  if (loadError) {
    return (
      <EmptyState
        icon={<Gauge />}
        title="Não foi possível carregar as avaliações"
        description="Tente novamente em alguns instantes. Se persistir, confirme com o administrador se a última atualização do Connect foi aplicada por completo."
      />
    );
  }

  // Por NOME, não por id do agente: o card precisa do vínculo de quem escreveu,
  // e o que se tem de quem escreveu é o nome guardado em `handlerLabel`.
  // Indexar por `assigneeId` era o que fazia todo card exibir a recepção.
  const vinculosPorNome = indexarVinculosPorNome(agentLinks);
  const linkPorNome = new Map(
    agentLinks.flatMap((l) => {
      const n = normalizarNomeAtendente(l.chatwootAgentName);
      return n ? ([[n, l]] as const) : [];
    })
  );
  const summaryByGroupKey = new Map(summaries.map((s) => [s.groupKey, s]));

  type AgentGroup = {
    key: string;
    label: string;
    handlerLabel: string | null;
    scoreSum: number;
    writingSum: number;
    slaSum: number;
    count: number;
    evaluations: typeof evaluations;
  };

  function agrupar(doSegmento: "TRIAGEM" | "TRATATIVA"): AgentGroup[] {
    const groups = new Map<string, AgentGroup>();
    for (const ev of evaluations) {
      if (ev.segment !== doSegmento) continue;
      const key = chaveDoSegmento(doSegmento, ev.handlerLabel, vinculosPorNome);
      const existing = groups.get(key);
      if (existing) {
        existing.scoreSum += ev.score;
        existing.writingSum += ev.writingScore;
        existing.slaSum += ev.slaScore;
        existing.count += 1;
        existing.evaluations.push(ev);
      } else {
        groups.set(key, {
          key,
          label: ev.handlerLabel ?? "Sem atendente",
          handlerLabel: ev.handlerLabel,
          scoreSum: ev.score,
          writingSum: ev.writingScore,
          slaSum: ev.slaScore,
          count: 1,
          evaluations: [ev],
        });
      }
    }
    return [...groups.values()].sort((a, b) => b.scoreSum / b.count - a.scoreSum / a.count);
  }

  const secoes = [
    {
      tipo: "TRATATIVA" as const,
      titulo: "Tratativa",
      descricao: null,
      grupos: agrupar("TRATATIVA"),
    },
    {
      tipo: "TRIAGEM" as const,
      titulo: "Triagem",
      // Só o número fica na tela (17/11/2026, melhoria-707); o que é cada seção está no artigo de ajuda.
      descricao:
        resolvidosNaTriagem > 0
          ? `${resolvidosNaTriagem} ${resolvidosNaTriagem === 1 ? "atendimento foi resolvido" : "atendimentos foram resolvidos"} sem sair da triagem.`
          : null,
      grupos: agrupar("TRIAGEM"),
    },
  ].filter((s) => s.grupos.length > 0);

  if (secoes.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<Gauge />}
          title="Nenhuma avaliação ainda"
          description="As avaliações são geradas automaticamente quando um atendimento é resolvido no Chatwoot. Aguarde a próxima rodada da rotina de avaliação."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-10">
      {secoes.map((secao) => {
        const total = secao.grupos.reduce((s, g) => s + g.count, 0);
        const soma = (campo: "scoreSum" | "writingSum" | "slaSum") =>
          secao.grupos.reduce((s, g) => s + g[campo], 0);

        return (
          <section key={secao.tipo}>
            <h2 className={`text-section font-semibold text-fg ${secao.descricao ? "" : "mb-4"}`.trim()}>{secao.titulo}</h2>
            {secao.descricao && <p className="text-helper text-fg-muted mt-0.5 mb-4">{secao.descricao}</p>}

            {/* Eram quatro células coladas numa grade de 1px (até 30/09): viraram
                os cartões de total do resto do Connect. */}
            <FaixaDeTotais
              itens={[
                { rotulo: "Atendimentos avaliados", valor: formatarNumero(total, 0), icone: <ClipboardCheck /> },
                { rotulo: "Nota média", valor: formatarNumero(Math.round(soma("scoreSum") / total), 0), icone: <Gauge /> },
                { rotulo: "Escrita média", valor: `${Math.round(soma("writingSum") / total)}/50`, icone: <PenLine /> },
                { rotulo: "SLA médio", valor: `${Math.round(soma("slaSum") / total)}/50`, icone: <Timer /> },
              ]}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {secao.grupos.map((group) => {
                const agentLink = linkPorNome.get(normalizarNomeAtendente(group.handlerLabel) ?? "");
                const linkedUser = agentLink?.linkedUser ?? null;
                const summaryRow = summaryByGroupKey.get(group.key);

                return (
                  <AgentCard
                    key={group.key}
                    groupKey={group.key}
                    label={linkedUser?.name ?? group.label}
                    linkedUserLabel={linkedUser ? `${linkedUser.name} (${linkedUser.email})` : null}
                    avatarUrl={linkedUser?.photoUrl ?? null}
                    avgScore={group.scoreSum / group.count}
                    avgWriting={group.writingSum / group.count}
                    avgSla={group.slaSum / group.count}
                    count={group.count}
                    evaluations={group.evaluations.map((ev) => ({
                      id: ev.id,
                      conversationLocalId: ev.conversation.id,
                      score: ev.score,
                      writingScore: ev.writingScore,
                      slaScore: ev.slaScore,
                      reasoning: ev.reasoning,
                      evaluatedAtLabel: formatInstantDate(ev.evaluatedAt),
                    }))}
                    summary={
                      summaryRow
                        ? {
                            text: summaryRow.summary,
                            generatedAtLabel: formatInstantDate(summaryRow.generatedAt),
                            evaluationCount: summaryRow.evaluationCount,
                            examples: summaryRow.exampleConversationIds as { conversationId: string; note: string }[],
                          }
                        : null
                    }
                    canGenerateSummary={canManage}
                    generateSummaryAction={gerarResumoAgente}
                    excludeConversationAction={podeExcluir ? excluirConversaDaAvaliacao : null}
                  />
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

