import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight, Video, ExternalLink } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import type { TomDoSelo } from "@/components/ui/Selo";
import { QuickCreateMenu } from "@/components/shared/QuickCreateMenu";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { InicioEditavel, type LayoutDoInicio } from "@/components/home/InicioEditavel";
import { ListaQueExpande } from "@/components/home/ListaQueExpande";
import {
  FichaDePendencia,
  LINHAS_DO_BLOCO,
  TabelaDasTransferencias,
  TabelaDoMeuDia,
  VerTodas,
  type LinhaDaTransferenciaNaTela,
  type LinhaDoMeuDiaNaTela,
} from "@/components/home/TabelasDoInicio";
import { CartoesDoTopo } from "@/components/home/CartoesDoTopo";
import { FaixaDeCartoesCarregando } from "@/components/home/FaixaDeCartoes";
import { HorizontalBarChart, TrendChart } from "@/components/shared/Charts";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canAct, canWrite, isFullWrite, isFullAccess, scopedSectors } from "@/lib/auth/context";
import { agendaDosSetores } from "@/lib/agendaDoSetorServidor";
import { usaReunioes } from "@/lib/agendaDoSetor";
import { scopedPipelineWhere, scopedHandoffWhere } from "@/lib/auth/scope";
import { quemVeAsTransferencias, recortesVisiveis, setoresDaCaixa, whereDoRecorte } from "@/lib/handoffAbas";
import {
  assuntoDaTransferencia,
  HANDOFF_STATUS_LABEL,
  HANDOFF_STATUS_TOM,
  SITUACOES_COM_O_SETOR,
} from "@/lib/handoffs";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { NIVEL_DAS_TRANSFERENCIAS } from "@/lib/prioridade";
import { getSectorsWithEnabledModules } from "@/lib/modules";
import { enderecoDaTarefa, enderecoDe } from "@/lib/enderecoCurto";
import { formatCalendarDate, formatInstantDate, formatInstantTime } from "@/lib/format";
import { BLOCOS_DE_REUNIAO, HOME_WIDGETS, parseHomeWidgets, visibleWidgets, widgetsDisponiveis, type HomeWidgetKey } from "@/lib/homeWidgets";
import { acessoDosPaineis } from "@/lib/home/acessoDosPaineis";
import { precarregarHistoricoDaHome } from "@/lib/home/historico";
import { atividadesPorDia, contarTarefasDaHome } from "@/lib/home/tarefasDaHome";
import { meuDiaDaHome } from "@/lib/home/meuDiaDaHomeServidor";
import { diaDoPrazo, faixaDoPrazo } from "@/lib/home/meuDiaDaHome";
import {
  PainelCarregando,
  PainelDeCertificados,
  PainelDeContas,
  PainelDePendencias,
  PainelDeProcessos,
  PainelDeRecrutamento,
  PainelDeSemanas,
  PainelDeTarefas,
  PainelDoDP,
} from "@/components/home/Paineis";
import { CartaoDoDia } from "@/components/home/CartaoDoDia";
import { FraseDaAgenda, FraseDaAgendaCarregando } from "@/components/home/FraseDaAgenda";
import { FimDaAbertura } from "@/components/home/AberturaDoDia";
import { entradaDoDia } from "@/lib/home/entradaDoDiaServidor";
import { salvarWidgetsHome, restaurarWidgetsHome } from "./actions";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

const ACTIVITY_LABEL: Record<string, string> = {
  NOTE: "adicionou uma nota em",
  STATUS_CHANGE: "moveu",
  DOCUMENT: "anexou um documento em",
  HANDOFF: "registrou uma transferência em",
  MENTION: "mencionou você em",
};

const PROVIDER_LABEL: Record<string, string> = { GOOGLE: "Google Meet", MICROSOFT: "MS Teams" };

function nowDate(): Date {
  return new Date();
}

function daysFromNow(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
}

// Tempo relativo curto pro feed de atividade — evita timestamp cru com segundos.
function formatRelativeTime(date: Date): string {
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "agora";
  if (diffMin < 60) return `há ${diffMin}min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `há ${diffH}h`;
  const diffD = Math.floor(diffH / 24);
  if (diffD === 1) return "ontem";
  if (diffD < 7) return `há ${diffD}d`;
  return formatInstantDate(date, { day: "2-digit", month: "short" });
}

// O selo do prazo pelo dia (02/12/2026): as mesmas faixas que as fichas do
// cabeçalho contam (`faixaDoPrazo`).
function seloDoPrazo(prazo: Date | null, agora: Date): { rotulo: string; tom: TomDoSelo } | null {
  const faixa = faixaDoPrazo(prazo, agora);
  if (!prazo || !faixa) return null;
  if (faixa === "atrasada") return { rotulo: "Atrasada", tom: "perigo" };
  if (faixa === "hoje") return { rotulo: "Hoje", tom: "atencao" };
  if (faixa === "amanha") return { rotulo: "Amanhã", tom: "neutro" };
  return { rotulo: formatCalendarDate(new Date(`${diaDoPrazo(prazo)}T12:00:00Z`), { day: "2-digit", month: "short" }), tom: "neutro" };
}

function formatMeetingWhen(d: Date, todayStart: Date, todayEnd: Date): string {
  const time = formatInstantTime(d, { hour: "2-digit", minute: "2-digit" });
  if (d >= todayStart && d <= todayEnd) return `Hoje, ${time}`;
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);
  const tomorrowEnd = new Date(todayEnd);
  tomorrowEnd.setDate(tomorrowEnd.getDate() + 1);
  if (d >= tomorrowStart && d <= tomorrowEnd) return `Amanhã, ${time}`;
  return `${formatInstantDate(d, { weekday: "short", day: "2-digit", month: "2-digit" })}, ${time}`;
}

export default async function HomePage() {
  const ctx = await getAuthContext();
  const canCreateCompany = canWrite(ctx.role);
  // A mesma régua do "Novo contato" de Contatos (era "Nova pessoa" até 07/12/2026).
  const canCreateContact = !ctx.subscriptionReadOnly && canAct(ctx.role);
  const canCreateTransfer = isFullWrite(ctx.role) || (ctx.role === "SECTOR_ADMIN" && ctx.sectors.length > 0);
  const showWorkspaceOverview = isFullAccess(ctx.role) || ctx.role === "SECTOR_ADMIN";

  const prisma = getPrisma();
  const now = nowDate();
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(now);
  todayEnd.setHours(23, 59, 59, 999);
  const fourteenDaysAgo = daysFromNow(-14);

  // O painel "Transferências para o seu setor" é o recorte "Para o meu setor"
  // da lista, com o mesmo filtro (10/11/2026, pedido do Kauan) — e o cartão
  // "Transferências para o meu setor" do topo conta o mesmo (`cartoesServidor`).
  // Sem caixa de setor (quem não é de setor nenhum), fica vazio.
  const quemVe = quemVeAsTransferencias(ctx);
  const incomingHandoffWhere = recortesVisiveis(quemVe).includes("setor")
    ? { AND: [scopedHandoffWhere(ctx), whereDoRecorte("setor", quemVe)] }
    : null;

  // Leitura tolerante a falha de propósito: a Home é a primeira tela depois
  // do login e a tabela `user_preferences` só passa a existir depois do
  // `prisma db push`. Sem o catch, esquecer o push derrubaria a Home do time
  // inteiro por causa de uma preferência cosmética — assim ela só volta ao
  // layout padrão e o erro fica no log do servidor.
  const preferenciaP = ctx.userId
    ? prisma.userPreference
        .findUnique({ where: { userId: ctx.userId }, select: { homeWidgets: true } })
        .catch((err: unknown) => {
          console.error("[HomePage] preferência de widgets indisponível", err);
          return null;
        })
    : Promise.resolve(null);

  // Os blocos escolhidos dependem de os setores da pessoa usarem reuniões
  // (melhoria-597, 11/11/2026): quem não usa não vê "Próxima reunião" nem
  // "Agenda" até ligar pelo Personalizar, e aí a consulta das reuniões nem roda.
  const blocosP = Promise.all([preferenciaP, agendaDosSetores(ctx.tenantId)]).then(([preferencia, { porSetor }]) =>
    parseHomeWidgets(preferencia?.homeWidgets, usaReunioes(scopedSectors(ctx) ?? ctx.sectors, porSetor))
  );
  const reunioesP = blocosP.then((blocos) =>
    ctx.userId && blocos.some((k) => BLOCOS_DE_REUNIAO.includes(k))
      ? prisma.meeting.findMany({
          where: {
            tenantId: ctx.tenantId,
            startAt: { gte: now },
            OR: [{ createdByUserId: ctx.userId }, { attendees: { some: { userId: ctx.userId } } }],
          },
          orderBy: { startAt: "asc" },
          take: 4,
        })
      : []
  );

  // Os números dos cartões do topo (empresas ativas, solicitações atrasadas,
  // transferências…) saíram daqui em 10/11/2026: cada cartão conta o seu, e só
  // os quatro que a pessoa tem no topo (`components/home/CartoesDoTopo`).
  // As atividades em aberto e o histórico de 14 dias são contados no banco
  // (13/11/2026, melhoria-662): vinham todas as linhas para contar em JS.
  // Desde 02/12/2026 (MEL-946) o "Meu dia" é o da tela Meu dia, só da pessoa,
  // e as transferências vêm com o total (o bloco mostra cinco e o "Ver todas").
  const [
    me,
    tarefas,
    meuDia,
    recentActivitiesRaw,
    atividadesNoDia,
    upcomingMeetings,
    incomingHandoffsRaw,
    incomingHandoffsTotal,
    selectedWidgets,
    entrada,
  ] = await Promise.all([
    ctx.userId ? prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } }) : Promise.resolve(null),
    contarTarefasDaHome(ctx, todayStart, todayEnd),
    meuDiaDaHome(ctx, now, LINHAS_DO_BLOCO),
    prisma.activity.findMany({
      where: { tenantId: ctx.tenantId, pipelineItem: { pipeline: scopedPipelineWhere(ctx) } },
      orderBy: { createdAt: "desc" },
      take: 12,
      include: {
        user: { select: { id: true, name: true, photoUrl: true } },
        pipelineItem: {
          select: { id: true, number: true, pipelineId: true, entityId: true, entityType: true, pipeline: { select: { sectorCode: true } } },
        },
      },
    }),
    atividadesPorDia(ctx, fourteenDaysAgo),
    reunioesP,
    incomingHandoffWhere
      ? prisma.handoff.findMany({
          where: incomingHandoffWhere,
          orderBy: { createdAt: "desc" },
          take: LINHAS_DO_BLOCO,
          select: {
            id: true,
            number: true,
            subject: true,
            priority: true,
            fromSector: true,
            createdAt: true,
            sectors: { select: { sectorCode: true, status: true, createdAt: true }, orderBy: { createdAt: "asc" } },
          },
        })
      : Promise.resolve([]),
    incomingHandoffWhere ? prisma.handoff.count({ where: incomingHandoffWhere }) : Promise.resolve(0),
    blocosP,
    // A entrada do dia (04/12/2026, FUN-1066): o cartão do dia e o fim da abertura.
    entradaDoDia(),
  ]);

  // Os números do escopo (cartões do topo, painel de tarefas, "Seus setores").
  // As fichas do cabeçalho contam só o que é da pessoa (`meuDia`, decisão 63).
  const vencidosCount = tarefas.porFaixa.atrasada;
  const hojeCount = tarefas.porFaixa.hoje;
  // As atrasadas por setor, da mesma contagem: os cartões "Tarefas atrasadas"
  // do Fiscal e do Contábil (10/11/2026) não contam de novo no banco.
  const atrasadasPorSetor: Record<string, number> = {};
  for (const [setor, s] of tarefas.porSetor) if (s.atrasadas > 0) atrasadasPorSetor[setor] = s.atrasadas;

  // Nomes das entidades referenciadas (Company ou Person) da atividade recente.
  // O "Meu dia" traz o título pronto, e a transferência mostra o assunto (02/12/2026).
  const companyIds = new Set<string>();
  const personIds = new Set<string>();
  for (const a of recentActivitiesRaw) {
    if (a.pipelineItem.entityId) (a.pipelineItem.entityType === "COMPANY" ? companyIds : personIds).add(a.pipelineItem.entityId);
  }
  const [companiesNamed, peopleNamed] = await Promise.all([
    companyIds.size > 0
      ? prisma.company.findMany({ where: { id: { in: Array.from(companyIds) } }, select: { id: true, name: true } })
      : Promise.resolve([]),
    personIds.size > 0
      ? prisma.person.findMany({ where: { id: { in: Array.from(personIds) } }, select: { id: true, name: true } })
      : Promise.resolve([]),
  ]);
  const entityNames: Record<string, string> = {};
  companiesNamed.forEach((c) => (entityNames[c.id] = c.name));
  peopleNamed.forEach((p) => (entityNames[p.id] = p.name));

  // Feed de atividade agrupado — eventos consecutivos do mesmo autor/entidade
  // viram uma linha só ("fez N alterações"), em vez de N linhas idênticas.
  type ActivityGroup = {
    id: string;
    userName: string;
    userPhotoUrl: string | null;
    entityId: string | null;
    pipelineId: string;
    pipelineSectorCode: string;
    pipelineItemId: string;
    pipelineItemNumber: number;
    label: string;
    count: number;
    /** Quantos eventos do grupo caem nos 14 dias do gráfico — para o "+N". */
    noPeriodo: number;
    createdAt: Date;
  };
  const activityGroups: ActivityGroup[] = [];
  for (const a of recentActivitiesRaw) {
    const last = activityGroups[activityGroups.length - 1];
    const noPeriodo = a.createdAt >= fourteenDaysAgo ? 1 : 0;
    if (last && last.userName === a.user.name && last.entityId === a.pipelineItem.entityId) {
      last.count += 1;
      last.noPeriodo += noPeriodo;
    } else {
      // Cinco grupos inteiros (02/12/2026): o sexto nem começa.
      if (activityGroups.length >= LINHAS_DO_BLOCO) break;
      activityGroups.push({
        id: a.id,
        userName: a.user.name,
        userPhotoUrl: a.user.photoUrl,
        entityId: a.pipelineItem.entityId,
        pipelineId: a.pipelineItem.pipelineId,
        pipelineSectorCode: a.pipelineItem.pipeline.sectorCode,
        pipelineItemId: a.pipelineItem.id,
        pipelineItemNumber: a.pipelineItem.number,
        label: ACTIVITY_LABEL[a.type] ?? "atualizou",
        count: 1,
        noPeriodo,
        createdAt: a.createdAt,
      });
    }
  }
  // Não há tela de atividade para um "Ver todas": o "+N" diz quantas mais
  // houve nos 14 dias, da mesma contagem do gráfico de movimentações.
  let atividadesNoPeriodo = 0;
  for (const n of atividadesNoDia.values()) atividadesNoPeriodo += n;
  const outrasAtividades = Math.max(0, atividadesNoPeriodo - activityGroups.reduce((s, g) => s + g.noPeriodo, 0));

  // Widget "seus setores" — só setores com módulo habilitado; métrica agora é
  // volume de trabalho (abertos/vencidos), não "N módulos disponíveis".
  const [{ labels: sectorLabels, colors: sectorColors, options: sectorOptions }, sectorsWithModules, paineis] = await Promise.all([
    getSectorMaps(ctx.tenantId),
    getSectorsWithEnabledModules(ctx.tenantId),
    acessoDosPaineis(ctx),
  ]);
  // Com setor ativo, o widget mostra só ele — a Home do BPO não lista onze
  // setores dos quais dez não são dele.
  const visibleSectorCodes = (
    ctx.activeSector
      ? [ctx.activeSector]
      : isFullWrite(ctx.role) || ctx.role === "READONLY"
        ? Array.from(sectorsWithModules)
        : ctx.sectors
  ).filter((code) => sectorsWithModules.has(code));
  const sectorWidgets = visibleSectorCodes.map((code) => ({
    code,
    label: sectorLabel(sectorLabels, code),
    color: sectorColors[code] ?? "#586577",
    openCount: tarefas.porSetor.get(code)?.abertas ?? 0,
    overdueCount: tarefas.porSetor.get(code)?.atrasadas ?? 0,
  }));

  // Kanban por estágio + movimentações — únicos gráficos mantidos (visão do
  // workspace, só admin/coordenador); cortados os que tinham pouco sinal
  // (donut de 1 categoria, paleta arco-íris fora dos tokens).
  // Agrupa por (kanban, estágio) e mostra só os 5 maiores. Antes agrupava só
  // pelo NOME do estágio: "A Fazer" de dez quadros virava uma barra só (número
  // sem dono, impossível de agir em cima), e workspaces com muitos estágios
  // distintos viravam uma parede de barras. O nome do kanban vira sublabel pra
  // a barra dizer de onde veio.
  const STAGE_CHART_LIMIT = 5;
  const stageChartAll = tarefas.colunas;
  const stageChartData = stageChartAll.slice(0, STAGE_CHART_LIMIT);
  const stageChartHiddenCount = stageChartAll.length - stageChartData.length;

  const dayBuckets = new Map<string, number>();
  for (let i = 13; i >= 0; i--) {
    const d = daysFromNow(-i);
    const key = formatInstantDate(d, { day: "2-digit", month: "2-digit" });
    dayBuckets.set(key, 0);
  }
  for (const [key, n] of atividadesNoDia) if (dayBuckets.has(key)) dayBuckets.set(key, n);
  const trendData = Array.from(dayBuckets.entries()).map(([label, value]) => ({ label, value }));

  // A data em destaque acima do "Olá" (02/12/2026): "Quarta-feira · 2 de dezembro".
  const today = `${formatInstantDate(now, { weekday: "long" })} · ${formatInstantDate(now, { day: "numeric", month: "long" })}`;
  const firstName = me?.name?.trim().split(/\s+/)[0] ?? "";
  // As pendências da pessoa (decisão 63): os prazos dela e as transferências
  // para o setor, contadas inteiras — a soma é a das fichas.
  const fichas = [
    { tipo: "atrasadas" as const, valor: meuDia.atrasadas, href: "/tarefas?bloco=agora" },
    { tipo: "hoje" as const, valor: meuDia.hoje, href: "/tarefas?bloco=agora" },
    { tipo: "transferencias" as const, valor: incomingHandoffsTotal, href: "/transferencias?recorte=setor" },
  ].filter((f) => f.valor > 0);
  const pendingForMe = fichas.reduce((s, f) => s + f.valor, 0);

  // As linhas das duas tabelinhas (escolha B do tema A, 02/12/2026).
  const setorDaLinha = (code: string) => ({ rotulo: sectorLabel(sectorLabels, code), cor: sectorColors[code] ?? "#586577" });
  const linhasDoMeuDia: LinhaDoMeuDiaNaTela[] = meuDia.linhas.map(({ item, etapa }) => ({
    chave: `${item.origem}-${item.id}`,
    href: item.href,
    titulo: item.titulo,
    setor: setorDaLinha(item.setor),
    etapa,
    prazo: seloDoPrazo(item.prazo, now),
  }));
  // A situação é a da parte do seu setor; com dois setores seus, a que está com vocês.
  const caixa = setoresDaCaixa(quemVe);
  const linhasDasTransferencias: LinhaDaTransferenciaNaTela[] = incomingHandoffsRaw.map((h) => {
    const minhas = h.sectors.filter((s) => caixa === null || caixa.includes(s.sectorCode));
    const parte = minhas.find((s) => SITUACOES_COM_O_SETOR.includes(s.status)) ?? minhas[0] ?? h.sectors[0];
    const status = parte?.status ?? "NEW";
    return {
      id: h.id,
      href: enderecoDe("transferencia", h),
      assunto: assuntoDaTransferencia(h),
      prioridade: h.priority === "HIGH" || h.priority === "URGENT" ? NIVEL_DAS_TRANSFERENCIAS[h.priority] : null,
      de: sectorLabel(sectorLabels, h.fromSector),
      para: h.sectors.map((s) => sectorLabel(sectorLabels, s.sectorCode)),
      situacao: { rotulo: HANDOFF_STATUS_LABEL[status], tom: HANDOFF_STATUS_TOM[status] },
      chegou: formatRelativeTime(parte?.createdAt ?? h.createdAt),
    };
  });
  const nextMeeting = upcomingMeetings[0] && upcomingMeetings[0].startAt <= todayEnd ? upcomingMeetings[0] : null;

  const restrictedOpts = { showRestricted: showWorkspaceOverview, paineisDoSetor: new Set(paineis.keys()) };
  const disponiveis = widgetsDisponiveis(restrictedOpts);
  const topWidgets = visibleWidgets("top", selectedWidgets, restrictedOpts);
  const painelWidgets = visibleWidgets("paineis", selectedWidgets, restrictedOpts);
  const mainWidgets = visibleWidgets("main", selectedWidgets, restrictedOpts);
  const sideWidgets = visibleWidgets("side", selectedWidgets, restrictedOpts);
  const escopoDasTarefas = ctx.activeSector ? sectorLabel(sectorLabels, ctx.activeSector) : "Seus setores";
  // O histórico dos números (selo e linha, 06/10) começa a ser lido já, em
  // paralelo às consultas dos painéis — uma leitura só para eles e para os
  // cartões do topo, que sempre estão na tela (10/11/2026).
  precarregarHistoricoDaHome(ctx);

  // Os quatro cartões coringa do topo (10/11/2026, pedido do Kauan): no lugar
  // da faixa "Destaques" e dos "Indicadores". Ficam fora do "Personalizar" —
  // cada um se troca pelo lápis dele — e entram por último, sem atrasar a tela.
  const cartoesDoTopo = (
    <Suspense fallback={<FaixaDeCartoesCarregando />}>
      <CartoesDoTopo
        ctx={ctx}
        previos={{ tarefas: { atrasadas: vencidosCount, hoje: hojeCount, atrasadasPorSetor } }}
        setores={sectorOptions.map((s) => ({ code: s.value, label: s.label }))}
        setorAtivoRotulo={ctx.activeSector ? sectorLabel(sectorLabels, ctx.activeSector) : null}
      />
    </Suspense>
  );

  // Painéis de setor (30/09): cada um com a própria consulta, dentro de um
  // Suspense — a Home aparece sem esperar o mais lento, e o painel entra
  // quando o dado chega. Sem acesso, o painel nem é montado.
  function painelDoSetor(
    chave: HomeWidgetKey,
    Componente: (p: Parameters<typeof PainelDeContas>[0]) => Promise<React.ReactNode>
  ): React.ReactNode {
    const acesso = paineis.get(chave);
    if (!acesso) return null;
    const setor = { rotulo: sectorLabel(sectorLabels, acesso.setor), cor: sectorColors[acesso.setor] ?? "#586577" };
    return (
      <Suspense fallback={<PainelCarregando />}>
        <Componente ctx={ctx} acesso={acesso} setor={setor} />
      </Suspense>
    );
  }

  // Cada bloco da Home vira uma entrada deste mapa; o que entra na tela e em
  // que ordem é decidido logo abaixo por visibleWidgets(), a partir do que o
  // usuário escolheu em "Personalizar". Bloco sem dado (ex.: nenhuma reunião
  // hoje) continua sendo null como antes — a preferência só decide se ele
  // *pode* aparecer, não força um card vazio.
  const widgetNodes: Record<HomeWidgetKey, React.ReactNode> = {
    // Em Suspense desde 06/10: o painel lê o histórico do número (selo e linha).
    "painel-tarefas": (
      <Suspense fallback={<PainelCarregando />}>
        <PainelDeTarefas
          ctx={ctx}
          contagem={tarefas.porFaixa}
          total={tarefas.total}
          atribuidas={tarefas.atribuidas}
          escopo={escopoDasTarefas}
        />
      </Suspense>
    ),
    "painel-contas": painelDoSetor("painel-contas", PainelDeContas),
    "painel-semanas": painelDoSetor("painel-semanas", PainelDeSemanas),
    "painel-pendencias": painelDoSetor("painel-pendencias", PainelDePendencias),
    "painel-processos": painelDoSetor("painel-processos", PainelDeProcessos),
    "painel-dp": painelDoSetor("painel-dp", PainelDoDP),
    "painel-recrutamento": painelDoSetor("painel-recrutamento", PainelDeRecrutamento),
    "painel-certificados": painelDoSetor("painel-certificados", PainelDeCertificados),

    "proxima-reuniao": nextMeeting && (
      // Sem o `mb-4` (09/12/2026, BUG-1285): o respiro é da faixa do topo, no InicioEditavel.
      <div className="flex items-center justify-between gap-3 bg-brand-subtle border border-brand/20 rounded-lg px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Video size={16} className="text-brand flex-shrink-0" />
          <p className="text-body text-fg truncate">
            <span className="font-medium">{nextMeeting.title}</span>
            <span className="text-fg-muted">
              {" · "}
              {formatMeetingWhen(nextMeeting.startAt, todayStart, todayEnd)}
              {" · "}
              {PROVIDER_LABEL[nextMeeting.provider] ?? nextMeeting.provider}
            </span>
          </p>
        </div>
        {/* `nativo`: a sala é endereço de fora do app (Meet/Teams). */}
        <Button href={nextMeeting.meetingUrl} nativo target="_blank" rel="noopener noreferrer" size="sm" className="flex-shrink-0">
          Entrar <ExternalLink size={12} />
        </Button>
      </div>
    ),

    "meu-dia": (
      <div className="bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] p-5">
        <h2 className="text-section font-semibold text-fg mb-3.5">Meu dia</h2>
        {/* Tabelinha (02/12/2026, escolha B do tema A): os itens da tela Meu dia
            em que você responde, cinco e o "Ver todas" com o total. */}
        {linhasDoMeuDia.length === 0 ? (
          <VazioDeSecao>Nada em aberto com você.</VazioDeSecao>
        ) : (
          <TabelaDoMeuDia linhas={linhasDoMeuDia} />
        )}
        {meuDia.total > linhasDoMeuDia.length && <VerTodas href="/tarefas" total={meuDia.total} />}
      </div>
    ),

    transferencias: (
      <div className="bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] p-5">
        {/* O recorte "Para o meu setor" (10/11/2026) em tabelinha (02/12/2026), com
            a situação da parte do seu setor e o "Ver todas" com o total. */}
        <h2 className="text-section font-semibold text-fg mb-3.5">Transferências para o seu setor</h2>
        {linhasDasTransferencias.length === 0 ? (
          <VazioDeSecao>Nenhuma transferência aguardando o seu setor.</VazioDeSecao>
        ) : (
          <TabelaDasTransferencias linhas={linhasDasTransferencias} />
        )}
        {incomingHandoffsTotal > linhasDasTransferencias.length && (
          <VerTodas href="/transferencias?recorte=setor" total={incomingHandoffsTotal} />
        )}
      </div>
    ),

    workspace: (
      <div className="bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] p-5">
        <h2 className="text-section font-semibold text-fg mb-3.5">Visão do workspace</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <p className="c41-rotulo mb-2.5">
              Top {STAGE_CHART_LIMIT} · tarefas por estágio
            </p>
            <HorizontalBarChart data={stageChartData} emptyLabel="Nenhuma atividade em aberto no Quadro de tarefas dos seus setores." />
            {stageChartHiddenCount > 0 && (
              <p className="text-fs-1 text-fg-muted mt-2.5">
                + {stageChartHiddenCount} outro{stageChartHiddenCount !== 1 ? "s" : ""} estágio
                {stageChartHiddenCount !== 1 ? "s" : ""} com menos tarefas
              </p>
            )}
          </div>
          <div>
            <p className="c41-rotulo mb-2.5">Movimentações (14 dias)</p>
            <TrendChart data={trendData} />
          </div>
        </div>
      </div>
    ),

    agenda: (
      <div className="bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] p-5">
        <h2 className="text-section font-semibold text-fg mb-3.5">Agenda</h2>
        {upcomingMeetings.length === 0 ? (
          <VazioDeSecao>Nenhuma reunião agendada.</VazioDeSecao>
        ) : (
          <div className="space-y-2.5">
            {upcomingMeetings.map((m) => (
              <a
                key={m.id}
                href={m.meetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 group"
              >
                <span className="text-body text-fg group-hover:text-brand transition-colors truncate min-w-0">
                  {m.title}
                </span>
                <span className="text-helper text-fg-muted tnum flex-shrink-0">
                  {formatMeetingWhen(m.startAt, todayStart, todayEnd)}
                </span>
              </a>
            ))}
          </div>
        )}
      </div>
    ),

    atividade: (
      <div className="bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] p-5">
        <h2 className="text-section font-semibold text-fg mb-3.5">Atividade</h2>
        {activityGroups.length === 0 ? (
          <VazioDeSecao>Nenhuma atividade registrada ainda.</VazioDeSecao>
        ) : (
          <div className="space-y-3">
            {activityGroups.map((g) => (
              <Link key={g.id} href={enderecoDaTarefa(g.pipelineId, { id: g.pipelineItemId, number: g.pipelineItemNumber })} className="flex items-start gap-2.5 group">
                <AvatarImage src={g.userPhotoUrl} name={g.userName} size={24} bordered={false} fontSize={11} className="mt-0.5" />
                <div className="min-w-0">
                  <p className="text-body text-fg-secondary leading-snug">
                    <span className="font-medium text-fg group-hover:text-brand transition-colors">{g.userName}</span>{" "}
                    {g.count > 1 ? (
                      `fez ${g.count} alterações em `
                    ) : (
                      `${g.label} `
                    )}
                    <span className="font-medium">{(g.entityId ? entityNames[g.entityId] : null) ?? "(atividade)"}</span>
                  </p>
                  <p className="text-helper text-fg-muted">{formatRelativeTime(g.createdAt)}</p>
                </div>
              </Link>
            ))}
          </div>
        )}
        {outrasAtividades > 0 && (
          <p className="mt-3 border-t border-border pt-3 text-fs-2 text-fg-muted">
            + {outrasAtividades} nos últimos 14 dias
          </p>
        )}
      </div>
    ),

    setores: sectorWidgets.length > 0 && (
      <div className="bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] p-5">
        <h2 className="text-section font-semibold text-fg mb-3.5">
          {sectorWidgets.length > 1 ? "Seus setores" : "Seu setor"}
        </h2>
        {/* Cinco e o resto no "Ver todos" (02/12/2026): não há lista de setores para onde levar. */}
        <ListaQueExpande
          limite={LINHAS_DO_BLOCO}
          className="flex flex-col gap-2"
          itens={sectorWidgets.map((s) => (
            // O cartão-atalho do app (`Card href`): borda azul, sobe 2px.
            <Card
              key={s.code}
              href={`/setor/${s.code}`}
              className="group flex items-center justify-between gap-2 px-3.5 py-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: s.color }} />
                <div className="min-w-0">
                  <p className="text-fs-3 font-medium text-fg truncate">{s.label}</p>
                  <p className="text-fs-1 text-fg-muted">
                    {s.openCount} aberto{s.openCount !== 1 ? "s" : ""}
                    {s.overdueCount > 0 && <span className="text-danger"> · {s.overdueCount} atrasado{s.overdueCount !== 1 ? "s" : ""}</span>}
                  </p>
                </div>
              </div>
              <ChevronRight size={15} className="text-fg-muted flex-shrink-0 group-hover:text-fg transition-colors" />
            </Card>
          ))}
        />
      </div>
    ),
  };

  // Os visíveis de cada faixa vão prontos para o Início, que liga a edição
  // na própria tela (escolha 11A dos Ajustes de 15/10, 20/10/2026). Só os
  // visíveis são montados: o escondido nem consulta o banco.
  const layout: LayoutDoInicio = {
    top: topWidgets,
    paineis: painelWidgets,
    main: mainWidgets,
    side: sideWidgets,
  };
  const nos = Object.fromEntries(
    Object.values(layout)
      .flat()
      .map((key) => [key, widgetNodes[key] || null])
  ) as Partial<Record<HomeWidgetKey, React.ReactNode>>;

  // O cartão do dia (04/12/2026, FUN-1066), abaixo do "Olá"; o "x" o esconde
  // até amanhã. A linha da agenda chega em Suspense, sem atrasar o Início.
  const cartaoDoDia = entrada && !entrada.cartaoOculto && (
    <CartaoDoDia
      hoje={entrada.hoje}
      marca={entrada.abertura.marca}
      folhinha={entrada.folhinha}
      ocasiao={entrada.abertura.ocasiao}
      curiosidade={entrada.curiosidade}
      agenda={
        <Suspense fallback={<FraseDaAgendaCarregando ctx={ctx} fechamento={entrada.fechamento} />}>
          <FraseDaAgenda ctx={ctx} hoje={entrada.hoje} fechamento={entrada.fechamento} />
        </Suspense>
      }
    />
  );

  return (
    <>
      <PageContainer>
        <InicioEditavel
          key={JSON.stringify(layout)}
          titulo={firstName ? `Olá, ${firstName}` : "Início"}
          // As pendências em fichas clicáveis (02/12/2026, escolha A do tema B);
          // sem nenhuma, uma frase curta.
          subtitulo={pendingForMe > 0 ? null : "Nada pendente com você agora."}
          fichas={
            pendingForMe > 0 && (
              <>
                <span className="sr-only">
                  {pendingForMe} {pendingForMe === 1 ? "pendência precisa" : "pendências precisam"} de você:
                </span>
                {fichas.map((f) => (
                  <FichaDePendencia key={f.tipo} {...f} />
                ))}
              </>
            )
          }
          data={today}
          criar={
            <QuickCreateMenu
              canCreateCompany={canCreateCompany}
              canCreateContact={canCreateContact}
              canCreateTransfer={canCreateTransfer}
            />
          }
          cartaoDoDia={cartaoDoDia}
          cartoes={cartoesDoTopo}
          layout={layout}
          nos={nos}
          disponiveis={HOME_WIDGETS.filter((w) => disponiveis.includes(w.key)).map((w) => ({ key: w.key, rotulo: w.label, faixa: w.slot }))}
          salvar={salvarWidgetsHome}
          restaurar={restaurarWidgetsHome}
        />
      </PageContainer>
      {/* Fora do PageContainer: a animação de entrada dos blocos dele (transform)
          prenderia a camada fixa da abertura dentro do bloco. */}
      {entrada && <FimDaAbertura abertura={entrada.abertura} />}
    </>
  );
}

