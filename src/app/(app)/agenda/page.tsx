import { AlertTriangle, RefreshCw } from "lucide-react";
import { after } from "next/server";
import { headers } from "next/headers";
import { Button } from "@/components/ui/Button";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, podeExcluir } from "@/lib/auth/context";
import { canManageMeetings } from "@/lib/integrations/oauth";
import { getMeetingIntegrationHealth } from "@/lib/integrations/health";
import { PageContainer } from "@/components/shared/PageContainer";
import { AgendaCalendar } from "@/components/agenda/AgendaCalendar";
import { criarReuniaoAvulsa, editarReuniaoAvulsa, excluirReuniaoAvulsa } from "./actions";
import { criarRegistroDaAgenda, editarRegistroDaAgenda, excluirRegistroDaAgenda } from "./registros-actions";
import { podeRegistrar, setorPadraoDoRegistro, setoresParaRegistrar } from "@/lib/agendaRegistros";
import { restaurarAgendaDoSetor, restaurarFontesDaAgenda, salvarAgendaDoSetor, salvarFontesDaAgenda } from "./preferencias-actions";
import {
  saoPauloParts,
  addDaysToKey,
  agendaDayKeys,
  parseAgendaView,
  parseAgendaDate,
  visaoParaLembrar,
} from "@/lib/agenda";
import { ehPrefetch } from "@/lib/manutencao/regras";
import { EXPEDIENTE_PADRAO, intervaloDaBusca } from "@/lib/agendaExpediente";
import { salvarMeuExpediente } from "@/app/(app)/configuracoes/actions";
import { carregarExpedientes } from "@/lib/agendaExpedienteDb";
import { prazosDoPeriodo } from "@/lib/prazosDaAgenda";
import { agendaResolvida, agendaDosSetores, fontesDoEscritorio, gravarVisaoDaPessoa } from "@/lib/agendaDoSetorServidor";
import { agendaDosSetoresNaTela, fontesOcultasDaPessoa } from "@/lib/agendaDoSetor";
import { setoresQueConfigura } from "@/lib/meuDia/configuracao";
import { AgendaDoSetorForm } from "@/components/agenda/AgendaDoSetorForm";
import { scopedSectors } from "@/lib/auth/context";
import { getActiveSectors, getSectorMaps } from "@/lib/sectors";
import { Aviso } from "@/components/ui/Aviso";

/**
 * A Agenda dos setores que a pessoa configura (10/11/2026, pedido do Kauan):
 * se o setor usa reuniões e as fontes de prazo padrão. O coordenador não abre
 * Setores e módulos, por isso a escolha mora aqui também — até 02/12/2026
 * (Ajustes Gerais 6A) ficava em Sua conta. O administrador vê todos os
 * setores. Nulo: a pessoa não configura setor nenhum.
 */
async function configuracaoDoSetor(ctx: Awaited<ReturnType<typeof getAuthContext>>, porSetor: Awaited<ReturnType<typeof agendaDosSetores>>["porSetor"], disponivel: boolean) {
  const setores = setoresQueConfigura(ctx, await getActiveSectors(ctx.tenantId));
  if (setores.length === 0) return null;
  const fontes = await fontesDoEscritorio(ctx.tenantId);
  return {
    titulo: setores.length > 1 ? "Agenda dos setores" : "Agenda do setor",
    formulario: (
      <AgendaDoSetorForm
        setores={agendaDosSetoresNaTela(setores, porSetor)}
        fontes={fontes}
        disponivel={disponivel}
        salvar={salvarAgendaDoSetor}
        restaurar={restaurarAgendaDoSetor}
      />
    ),
  };
}

/** Os atrasados que a lista de Prazos busca para trás de hoje: um mês basta para o que ainda pede ação. */
const DIAS_DE_ATRASO = 30;

// Agenda interativa em quatro visões (prazos, dia, semana e mês) — Prazos desde
// 10/11/2026, para o setor que não faz reunião (ver src/lib/agendaDoSetor.ts).
//
// 30/09: deixou de ser só de reuniões (e só de coordenadores). O Kauan pediu
// para ver se ela servia aos outros setores; serve — agora ela mostra os
// prazos de cada setor que a pessoa enxerga (`prazosDoPeriodo`), e reunião
// continua sendo criada só por coordenador e administrador. Visão e data de
// referência vivem na URL (?view=&date=), então link direto, voltar/avançar do
// navegador e o "+N mais" da visão mensal funcionam sem estado de cliente.
// Reunião pode ser criada direto por aqui (clique num horário/dia vazio ou
// botão "Nova reunião"), sem passar por um item de Kanban primeiro:
// Meeting.pipelineItemId já é opcional no schema.
export default async function AgendaPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; date?: string; setor?: string }>;
}) {
  const { view: viewRaw, date: dateRaw, setor: setorRaw } = await searchParams;
  const ctx = await getAuthContext();
  const podeAgendar = canManageMeetings(ctx);
  // O registro da Agenda (04/12/2026, FUN-1039): quem age no Connect registra.
  const registra = podeRegistrar(ctx);

  // A Agenda da pessoa (10/11/2026, pedido do Kauan): sem "?view=", abre na
  // última visão que ela escolheu; sem escolha, em Prazos para o setor que não
  // usa reuniões e em Semana para o que usa. As fontes ligadas decidem o que
  // se busca. Regras em src/lib/agendaDoSetor.ts.
  const [agenda, { porSetor, disponivel }] = await Promise.all([agendaResolvida(ctx), agendaDosSetores(ctx.tenantId)]);
  const view = parseAgendaView(viewRaw, agenda.visaoInicial);
  // A visão escolhida dentro da Agenda vira a da próxima vez (04/12/2026,
  // BUG-1035): gravada aqui, depois da resposta, e não mais por uma ação
  // disparada no clique, que podia falhar sem aviso. Prefetch não é abrir.
  const lembrar = visaoParaLembrar({ view: viewRaw, date: dateRaw, setor: setorRaw }, agenda.visaoInicial);
  if (lembrar && !ehPrefetch(await headers())) after(() => gravarVisaoDaPessoa(ctx.tenantId, ctx.userId, lembrar));
  const dateKey = parseAgendaDate(dateRaw);
  const days = agendaDayKeys(view, dateKey);
  const todayKey = saoPauloParts(new Date()).dateKey;
  const de = days[0];
  const ate = days[days.length - 1];
  // Na lista de Prazos que passa por hoje, os atrasados dos últimos 30 dias
  // vêm junto, para o grupo "Atrasados" no alto.
  const buscaDe =
    view === "prazos" && de <= todayKey && todayKey <= ate ? [de, addDaysToKey(todayKey, -DIAS_DE_ATRASO)].sort()[0] : de;
  // Expediente (05/10): o horário da grade de dia/semana. Vem antes da busca
  // porque, passando da meia-noite, a coluna do último dia entra no seguinte.
  const { efetivo: expediente, escritorio: expedienteDoEscritorio, pessoa: expedienteDaPessoa } = await carregarExpedientes(ctx.tenantId, ctx.userId);
  const doEscritorio = expedienteDoEscritorio ?? EXPEDIENTE_PADRAO;
  const busca = intervaloDaBusca(expediente, de, ate);

  const prisma = getPrisma();
  const [meetingsRaw, oauthAccounts, allUsers, companies, prazos, { labels, colors, options: setoresAtivos }] = await Promise.all([
    // A lista de Prazos não mostra reunião: nem busca.
    view === "prazos"
      ? Promise.resolve([])
      : prisma.meeting.findMany({
          where: {
            tenantId: ctx.tenantId,
            startAt: { gte: busca.inicio, lt: busca.fim },
            OR: [{ createdByUserId: ctx.userId }, { attendees: { some: { userId: ctx.userId } } }],
          },
          orderBy: { startAt: "asc" },
          include: {
            attendees: { include: { user: { select: { id: true, name: true } } } },
            company: { select: { id: true, name: true, externalId: true } },
          },
        }),
    // Conta conectada, pessoas e empresas só servem para criar reunião.
    podeAgendar
      ? prisma.oAuthAccount.findMany({ where: { tenantId: ctx.tenantId, userId: ctx.userId }, select: { provider: true } })
      : Promise.resolve([]),
    podeAgendar
      ? prisma.user.findMany({
          where: { tenantId: ctx.tenantId, active: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
    // A empresa também vai no registro da Agenda (FUN-1039).
    podeAgendar || registra
      ? prisma.company.findMany({
          where: { tenantId: ctx.tenantId, status: "ACTIVE" },
          orderBy: { name: "asc" },
          select: { id: true, name: true, logoUrl: true, cnpj: true, parentCompanyId: true },
        })
      : Promise.resolve([]),
    prazosDoPeriodo(ctx, buscaDe, ate, { fontes: agenda.ligadas, hoje: todayKey }),
    getSectorMaps(ctx.tenantId),
  ]);
  const setoresDoRegistro = registra ? setoresParaRegistrar(ctx, setoresAtivos.map((o) => o.value)) : [];
  // Para onde "Restaurar padrão" volta: o padrão dos setores, sem a escolha da pessoa.
  const padraoDasFontes = fontesOcultasDaPessoa(null, scopedSectors(ctx) ?? ctx.sectors, porSetor);
  const setores = Object.fromEntries(Object.keys(labels).map((code) => [code, { rotulo: labels[code], cor: colors[code] ?? "#586577" }]));
  // A legenda só com os setores que têm prazo à vista.
  const setoresComPrazo = Array.from(new Set(prazos.map((p) => p.setor))).filter((code) => setores[code]);

  const hasGoogle = oauthAccounts.some((a) => a.provider === "GOOGLE");
  const hasMicrosoft = oauthAccounts.some((a) => a.provider === "MICROSOFT");

  // Aviso de conta vencida: sem isto o usuário só descobria ao tentar criar a
  // reunião e receber o erro. Só custa rede quando o token já está vencendo.
  const [googleHealth, microsoftHealth] = await Promise.all([
    hasGoogle ? getMeetingIntegrationHealth(ctx.tenantId, ctx.userId, "GOOGLE") : Promise.resolve("NOT_CONNECTED" as const),
    hasMicrosoft
      ? getMeetingIntegrationHealth(ctx.tenantId, ctx.userId, "MICROSOFT")
      : Promise.resolve("NOT_CONNECTED" as const),
  ]);
  const contasVencidas = [
    googleHealth === "NEEDS_RECONNECT" ? "Google" : null,
    microsoftHealth === "NEEDS_RECONNECT" ? "Microsoft" : null,
  ].filter((v): v is string => v !== null);

  const meetings = meetingsRaw.map((m) => ({
    id: m.id,
    provider: m.provider,
    title: m.title,
    meetingUrl: m.meetingUrl,
    startAt: m.startAt.toISOString(),
    endAt: m.endAt.toISOString(),
    attendees: m.attendees.map((a) => ({ id: a.user.id, name: a.user.name })),
    company: m.company ? { id: m.company.id, name: m.company.name, externalId: m.company.externalId } : null,
    clientName: m.clientName,
    createdByUserId: m.createdByUserId,
    avulsa: m.pipelineItemId === null && m.candidaturaId === null,
  }));

  const calendarDays = days.map((key) => ({ dateKey: key, isToday: key === todayKey }));

  return (
    // A Agenda é uma tela de relance: o calendário se ajusta à altura que sobra
    // em vez de a página rolar. Mesmo arranjo de /kanban/[id] e /manuais.
    //
    // O cabeçalho é desenhado pelo AgendaCalendar (08/10/2026, escolha 5A): o
    // "Nova reunião" mora nas ações do cabeçalho, como o botão de criar das
    // outras telas, e abre a janela que vive no estado do calendário. A legenda
    // e o aviso de conta vencida entram logo abaixo dele, por `antesDaGrade`.
    <PageContainer className="h-full flex flex-col">
      <AgendaCalendar
        titulo="Agenda"
        antesDaGrade={
          <>
            {/* A cor por setor é a das grades de horas; em Prazos e Mês a cor é
                a da fonte, e os botões das fontes fazem de legenda. */}
            {(view === "dia" || view === "semana") && setoresComPrazo.length > 0 && (
              <ul className="mb-3 -mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-fs-2 text-fg-secondary" aria-label="Setores dos prazos">
                {setoresComPrazo.map((code) => (
                  <li key={code} className="inline-flex items-center gap-1.5">
                    <span className="size-2.5 rounded-[3px]" style={{ background: setores[code].cor }} aria-hidden />
                    {setores[code].rotulo}
                  </li>
                ))}
              </ul>
            )}

            {contasVencidas.length > 0 && (
              // "Reconectar agora" era link sublinhado no fim da frase (30/09): é a
              // ação do aviso, então é botão, à direita dele.
              <Aviso className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
                <AlertTriangle size={14} className="flex-shrink-0" />
                <p className="flex-1 min-w-[16rem]">
                  Sua conta {contasVencidas.join(" e ")} expirou — reuniões novas não vão gerar link até
                  você reconectar.
                </p>
                <Button href="/admin/integracoes?integracao=reunioes" variant="danger" size="xs">
                  <RefreshCw size={11} /> Reconectar agora
                </Button>
              </Aviso>
            )}
          </>
        }
        view={view}
        dateKey={dateKey}
        days={calendarDays}
        hoje={todayKey}
        meetings={meetings}
        createAction={criarReuniaoAvulsa}
        editAction={editarReuniaoAvulsa}
        deleteAction={podeExcluir(ctx) ? excluirReuniaoAvulsa : undefined}
        hasGoogle={hasGoogle}
        hasMicrosoft={hasMicrosoft}
        allUsers={allUsers}
        companies={companies}
        currentUserId={ctx.userId}
        prazos={prazos}
        setores={setores}
        podeAgendar={podeAgendar}
        usaReunioes={agenda.usaReunioes}
        fontes={{
          acessiveis: agenda.acessiveis,
          ocultas: agenda.fontes.ocultas,
          origem: agenda.fontes.origem,
          padrao: padraoDasFontes,
        }}
        salvarFontes={salvarFontesDaAgenda}
        restaurarFontes={restaurarFontesDaAgenda}
        expediente={expediente}
        horarioDaGrade={{ valor: expedienteDaPessoa ?? doEscritorio, doEscritorio: { expediente: doEscritorio, seguindo: expedienteDaPessoa === null }, salvar: salvarMeuExpediente }}
        setorInicial={setorRaw && setores[setorRaw] ? setorRaw : null}
        configuracaoDoSetor={await configuracaoDoSetor(ctx, porSetor, disponivel)}
        registros={{
          podeRegistrar: registra,
          setores: setoresDoRegistro.map((code) => ({ code, rotulo: labels[code] ?? code })),
          setorPadrao: setorPadraoDoRegistro(setoresDoRegistro, ctx.activeSector),
          criar: criarRegistroDaAgenda,
          editar: editarRegistroDaAgenda,
          excluir: excluirRegistroDaAgenda,
        }}
      />
    </PageContainer>
  );
}
