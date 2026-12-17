"use client";

import { useOptimistic, useState, useTransition } from "react";
import { CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, Clock, Plus, Settings2, Video } from "lucide-react";
import { CreateMeetingDialog } from "./CreateMeetingDialog";
import { MiniCalendar } from "./MiniCalendar";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { TimeGrid } from "./TimeGrid";
import { MesDosPrazos } from "./MesDosPrazos";
import { ListaDosPrazos } from "./ListaDosPrazos";
import { MostrarFontes } from "./MostrarFontes";
import { ExpedienteForm } from "./ExpedienteForm";
import { Dropdown } from "@/components/ui/Dropdown";
import { Modal } from "@/components/ui/Modal";
import { Popover, ItemDoMenu } from "@/components/ui/Popover";
import { DetalheDoRegistro, JanelaDoRegistro, ProvedorDoRegistro, type AcoesDosRegistros } from "./RegistroDaAgenda";
import type { RegistroDaAgenda } from "@/lib/agendaRegistros";
import { shiftAgendaDate, agendaTitle, AGENDA_VIEWS, type AgendaView } from "@/lib/agenda";
import { descreverExpediente, expedienteCurto, slotNoDia, slotParaNovaReuniao, type Expediente, type Slot } from "@/lib/agendaExpediente";
import { alternarFonte, type OrigemDasFontes } from "@/lib/agendaDoSetor";
import type { FonteDaAgenda } from "@/lib/fontesDaAgenda";
import type { MeetingState } from "@/app/(app)/agenda/actions";
import type { ActionState } from "@/lib/actionState";
import type { CalendarDay, CompanyOption, MeetingActions, MeetingRow, UserOption } from "./types";
import type { SetoresDaAgenda } from "./PrazoItem";
import type { PrazoDaAgenda } from "@/lib/prazosDaAgendaRegras";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";

const VIEW_LABEL: Record<AgendaView, string> = { prazos: "Prazos", dia: "Dia", semana: "Semana", mes: "Mês" };

const PREV_LABEL: Record<AgendaView, string> = {
  prazos: "Período anterior",
  dia: "Dia anterior",
  semana: "Semana anterior",
  mes: "Mês anterior",
};
const NEXT_LABEL: Record<AgendaView, string> = {
  prazos: "Próximo período",
  dia: "Próximo dia",
  semana: "Próxima semana",
  mes: "Próximo mês",
};

/** As fontes de prazo da pessoa: as que ela alcança, as escondidas e o padrão para onde "Restaurar padrão" volta. */
export type FontesDaTela = {
  acessiveis: FonteDaAgenda[];
  ocultas: FonteDaAgenda[];
  origem: OrigemDasFontes;
  padrao: { ocultas: FonteDaAgenda[]; origem: OrigemDasFontes };
};

type Props = {
  /** O cabeçalho da tela — desenhado aqui para o "Nova reunião" ficar nas
   *  ações dele, ao lado do título (escolha 5A, 08/10/2026). */
  titulo: string;
  /** O que vem entre o cabeçalho e a grade: a legenda dos setores e avisos. */
  antesDaGrade?: React.ReactNode;
  view: AgendaView;
  /** Data de referência da visão (dia exibido / dia dentro da semana / mês / começo dos prazos). */
  dateKey: string;
  days: CalendarDay[];
  /** Hoje em "AAAA-MM-DD" (São Paulo), o mesmo do servidor. */
  hoje: string;
  meetings: MeetingRow[];
  createAction: (prev: MeetingState, form: FormData) => Promise<MeetingState>;
  editAction: (prev: MeetingState, form: FormData) => Promise<MeetingState>;
  deleteAction?: (meetingId: string) => Promise<void>;
  hasGoogle: boolean;
  hasMicrosoft: boolean;
  allUsers: UserOption[];
  companies: CompanyOption[];
  currentUserId: string;
  /** Prazos do período — das fontes ligadas, de todos os setores que a pessoa enxerga. */
  prazos: PrazoDaAgenda[];
  setores: SetoresDaAgenda;
  /** Coordenador ou administrador: só eles criam reunião (ver canManageMeetings). */
  podeAgendar: boolean;
  /** Algum setor da pessoa usa reuniões (10/11/2026). Sem isso, nada convida a marcar reunião fora das grades de horas. */
  usaReunioes: boolean;
  fontes: FontesDaTela;
  salvarFontes: (ocultas: string[]) => Promise<ActionState>;
  restaurarFontes: () => Promise<ActionState>;
  /** Horário da grade de dia/semana — o da pessoa ou o do escritório. */
  expediente: Expediente;
  /**
   * O horário da pessoa, para mudar na própria Agenda (25/11/2026,
   * melhoria-824): o mesmo formulário de Configurações › Agenda.
   */
  horarioDaGrade?: {
    valor: Expediente;
    doEscritorio: { expediente: Expediente; seguindo: boolean };
    salvar: (prev: { error: string } | { success: true } | null, form: FormData) => Promise<{ error: string } | { success: true } | null>;
  };
  /**
   * Abre mostrando só os prazos deste setor (`?setor=`): o "Ver prazos na
   * Agenda" das Exigências (04/11/2026), que substituiu a agenda própria do
   * Societário. É estado da tela, e não da URL: trocar de semana mantém o
   * filtro, e "Ver todos os setores" o tira.
   */
  setorInicial?: string | null;
  /**
   * A Agenda do setor (se usa reuniões e as fontes padrão), para quem
   * configura algum setor: o coordenador, os dele; o administrador, todos.
   * Morava em Sua conta até 02/12/2026 (Ajustes Gerais 6A); veio para a
   * própria Agenda, num botão do cabeçalho que abre a janela.
   */
  configuracaoDoSetor?: { titulo: string; formulario: React.ReactNode } | null;
  /**
   * Os registros da Agenda (04/12/2026, FUN-1039): o "+ Novo" do cabeçalho
   * cria registro (e reunião, para quem marca reunião). Sem isto, só reunião.
   */
  registros?: AcoesDosRegistros;
};

export function agendaHref(view: AgendaView, dateKey: string): string {
  return `/agenda?view=${view}&date=${dateKey}`;
}

// Casca da Agenda: cabeçalho (título, navegação, seletor de visão) + a visão
// ativa. Dia e semana usam a mesma grade de horas (TimeGrid); Mês e Prazos
// (10/11/2026, desenhos B e A aprovados pelo Kauan) são a lista e o calendário
// dos prazos, com as fontes ligadas nos botões acima. A visão vive na URL, não
// em estado local, pra que voltar/avançar no navegador e links diretos
// funcionem; a última escolhida fica gravada para a Agenda abrir nela.
export function AgendaCalendar({
  titulo,
  antesDaGrade,
  view,
  dateKey,
  days,
  hoje,
  meetings,
  createAction,
  editAction,
  deleteAction,
  hasGoogle,
  hasMicrosoft,
  allUsers,
  companies,
  currentUserId,
  prazos,
  setores,
  podeAgendar,
  usaReunioes,
  fontes,
  salvarFontes,
  restaurarFontes,
  expediente,
  horarioDaGrade,
  setorInicial = null,
  configuracaoDoSetor = null,
  registros,
}: Props) {
  const [dialogSlot, setDialogSlot] = useState<Slot | null>(null);
  // O registro da Agenda (FUN-1039): a janela do novo, e a do que foi clicado.
  const [slotDoRegistro, setSlotDoRegistro] = useState<Slot | null>(null);
  const [registroAberto, setRegistroAberto] = useState<RegistroDaAgenda | null>(null);
  const [configAberta, setConfigAberta] = useState(false);
  const [setorFiltro, setSetorFiltro] = useState<string | null>(setorInicial && setores[setorInicial] ? setorInicial : null);
  const toast = useToast();

  // As fontes mudam na hora (otimista): esconder já some da tela; ligar
  // traz os prazos quando a gravação volta, porque fonte desligada nem é
  // buscada. Erro: o toast avisa e o estado volta ao do servidor sozinho.
  const [estado, aplicar] = useOptimistic({ ocultas: fontes.ocultas, origem: fontes.origem });
  const [, startTransition] = useTransition();

  function alternar(fonte: FonteDaAgenda, ligada: boolean) {
    const nova = alternarFonte(estado.ocultas, fonte, ligada);
    startTransition(async () => {
      aplicar({ ocultas: nova, origem: "pessoa" });
      const r = await salvarFontes(nova);
      if (r?.error) toast.error(r.error);
    });
  }

  function restaurar() {
    startTransition(async () => {
      aplicar(fontes.padrao);
      const r = await restaurarFontes();
      if (r?.error) toast.error(r.error);
      else toast.success("As fontes voltaram ao padrão do setor.");
    });
  }

  const fora = new Set(estado.ocultas);
  const prazosVistos = prazos.filter((p) => !fora.has(p.fonte) && (!setorFiltro || p.setor === setorFiltro));

  const actions: MeetingActions = { editAction, deleteAction, allUsers, companies, currentUserId };
  const grade = view === "dia" || view === "semana";
  // "Nova reunião" no cabeçalho: para quem marca reunião, sempre que o setor
  // usa reuniões; no setor que não usa, só nas grades de horas, onde a pessoa
  // foi de propósito (10/11/2026).
  const mostraNovaReuniao = podeAgendar && (usaReunioes || grade);

  // Botão "Nova reunião": cai na próxima hora cheia de hoje quando hoje está à
  // vista; senão, no primeiro dia exibido. Desde 05/10 a hora é puxada para o
  // expediente, que pode passar da meia-noite — a regra está em
  // slotParaNovaReuniao.
  function openDialogForNow() {
    setDialogSlot(slotParaNovaReuniao(expediente, days.map((d) => d.dateKey), new Date()));
  }

  // O "+ Novo" (04/12/2026, FUN-1039, desenho A): com reunião e registro, um
  // menu com os dois; só com registro (quem não marca reunião), abre direto a
  // janela do registro, no mesmo horário que a reunião sugeriria.
  const mostraNovoRegistro = !!registros?.podeRegistrar;
  function abrirNovoRegistro() {
    setSlotDoRegistro(slotParaNovaReuniao(expediente, days.map((d) => d.dateKey), new Date()));
  }
  const botaoNovo = mostraNovoRegistro && mostraNovaReuniao ? (
    <Popover
      aria-label="Novo"
      align="right"
      width={320}
      trigger={({ open, toggle }) => (
        <Button variant="primary" onClick={toggle} aria-expanded={open}>
          <Plus size={14} /> Novo <ChevronDown size={13} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </Button>
      )}
    >
      {({ close }) => (
        <div className="p-1">
          <ItemDoMenu
            icone={<CalendarPlus />}
            descricao="Um compromisso seu ou do setor, sem link de chamada."
            onClick={() => {
              close();
              abrirNovoRegistro();
            }}
          >
            Registro
          </ItemDoMenu>
          <ItemDoMenu
            icone={<Video />}
            descricao="Com link do Google Meet ou do Teams, para chamar pessoas."
            onClick={() => {
              close();
              openDialogForNow();
            }}
          >
            Reunião
          </ItemDoMenu>
        </div>
      )}
    </Popover>
  ) : mostraNovoRegistro ? (
    <Button variant="primary" onClick={abrirNovoRegistro}>
      <Plus size={14} /> Novo
    </Button>
  ) : mostraNovaReuniao ? (
    <Button variant="primary" onClick={openDialogForNow}>
      <Plus size={14} /> Nova reunião
    </Button>
  ) : null;

  return (
    <ProvedorDoRegistro value={registros ? setRegistroAberto : null}>
      <div className="flex-shrink-0">
        <PageHeader
          title={titulo}
          action={
            (configuracaoDoSetor || botaoNovo) && (
              <div className="flex items-center gap-2">
                {configuracaoDoSetor && (
                  <Button variant="secondary" onClick={() => setConfigAberta(true)}>
                    <Settings2 size={14} /> {configuracaoDoSetor.titulo}
                  </Button>
                )}
                {botaoNovo}
              </div>
            )
          }
        />
        {configuracaoDoSetor && (
          <Modal open={configAberta} onClose={() => setConfigAberta(false)} title={configuracaoDoSetor.titulo} maxWidth="max-w-xl">
            {configuracaoDoSetor.formulario}
          </Modal>
        )}
        {antesDaGrade}
        {setorFiltro && (
          <p className="mb-3 -mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-fs-2 text-fg-secondary">
            <span className="size-2.5 rounded-[3px]" style={{ background: setores[setorFiltro].cor }} aria-hidden />
            Só os prazos de {setores[setorFiltro].rotulo}.
            <Button variant="ghost" size="xs" onClick={() => setSetorFiltro(null)}>
              Ver todos os setores
            </Button>
          </p>
        )}
      </div>
      {/* Abaixo de 1024px o cartão cresce com a grade e quem rola é a página
          (05/12/2026, BUG-1076): preso à altura que sobrava, ele ficava com uns
          200px no celular. */}
      <div className="flex-1 min-h-0 max-lg:flex-none">
        <div className="bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] overflow-hidden h-full flex flex-col min-h-0">
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border flex-wrap flex-shrink-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-section font-semibold text-fg">{agendaTitle(view, dateKey)}</h2>
              <div className="flex items-center gap-1">
                {/* As setas são o `IconButton` com `href` (15/10/2026): eram
                    `<Link>` com a classe de botão escrita à mão. */}
                <IconButton size="sm" href={agendaHref(view, shiftAgendaDate(view, dateKey, -1))} aria-label={PREV_LABEL[view]}>
                  <ChevronLeft size={15} />
                </IconButton>
                {/* Era texto com fundo no hover (30/09): "Hoje" é ação, com borda de botão. */}
                <Button href={agendaHref(view, hoje)} variant="secondary" size="xs">
                  Hoje
                </Button>
                <IconButton size="sm" href={agendaHref(view, shiftAgendaDate(view, dateKey, 1))} aria-label={NEXT_LABEL[view]}>
                  <ChevronRight size={15} />
                </IconButton>
                <MiniCalendar view={view} selectedKeys={days.map((d) => d.dateKey)} referenceKey={dateKey} />
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* As fontes (10/11/2026): com uma só, não há o que escolher. Eram
                  até oito etiquetas numa fileira acima do calendário; desde
                  17/12/2026 (MEL-1416) abrem no "Mostrar". */}
              {fontes.acessiveis.length > 1 && (
                <MostrarFontes acessiveis={fontes.acessiveis} ocultas={estado.ocultas} origem={estado.origem} onAlternar={alternar} onRestaurar={restaurar} />
              )}
              {/* O horário da grade (17/11/2026, melhoria-707): era uma frase
                  acima da agenda, com o caminho para mudar; virou chip, e o
                  caminho foi para o artigo de ajuda. Só nas grades de horas. */}
              {/* Desde 25/11/2026 (melhoria-824) o chip abre o horário ali
                  mesmo, num painel, em vez de levar a Configurações. */}
              {grade && horarioDaGrade && (
                <Dropdown
                  align="right"
                  width={420}
                  alturaMaxima="max-h-[80vh]"
                  trigger={({ open, toggle }) => (
                    <button
                      type="button"
                      onClick={toggle}
                      aria-expanded={open}
                      title={`Horário da grade: ${descreverExpediente(expediente)}. Clique para mudar.`}
                      // O nome traz o texto à vista (05/12/2026, MEL-1083, axe
                      // label-content-name-mismatch); a frase inteira fica na dica.
                      aria-label={`Horário da grade ${expedienteCurto(expediente)}, mudar`}
                      className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-fs-2 tabular-nums transition-colors ${open ? "border-brand/40 bg-brand-subtle text-fg" : "border-border text-fg-secondary hover:border-border-strong hover:text-fg"}`}
                    >
                      <Clock size={12} aria-hidden />
                      {expedienteCurto(expediente)}
                    </button>
                  )}
                >
                  <div className="space-y-3 p-1">
                    <div>
                      <p className="text-ui font-semibold text-fg">Horário da agenda</p>
                      <p className="text-helper text-fg-muted">As horas que a grade de dia e de semana mostra para você.</p>
                    </div>
                    <ExpedienteForm action={horarioDaGrade.salvar} valor={horarioDaGrade.valor} doEscritorio={horarioDaGrade.doEscritorio} />
                  </div>
                </Dropdown>
              )}
              <SegmentedControl
                label="Visão da agenda"
                active={view}
                // A última visão escolhida é a da próxima vez (10/11/2026): desde
                // 04/12/2026 (BUG-1035) quem grava é a página, ao abrir pelo link.
                items={AGENDA_VIEWS.map((v) => ({
                  key: v,
                  label: VIEW_LABEL[v],
                  // Prazos a partir de hoje quando hoje está à vista (a semana
                  // ou o mês de agora); senão, do dia de referência.
                  href: agendaHref(v, v === "prazos" && view !== "prazos" && days.some((d) => d.isToday) ? hoje : dateKey),
                }))}
              />
            </div>
          </div>

          <div className="flex-1 min-h-0">
            {view === "prazos" ? (
              <div className="h-full overflow-y-auto">
                <ListaDosPrazos
                  prazos={prazosVistos}
                  de={days[0].dateKey}
                  ate={days[days.length - 1].dateKey}
                  hoje={hoje}
                  temFonteDesligada={estado.ocultas.some((f) => fontes.acessiveis.includes(f))}
                />
              </div>
            ) : view === "mes" ? (
              <MesDosPrazos
                key={dateKey}
                days={days}
                monthKey={dateKey}
                prazos={prazosVistos}
                meetings={meetings}
                actions={actions}
                hoje={hoje}
                onNovaReuniao={podeAgendar && usaReunioes ? (day) => setDialogSlot(slotNoDia(expediente, day, new Date())) : undefined}
              />
            ) : (
              <TimeGrid
                days={days}
                meetings={meetings}
                actions={actions}
                // Quem não marca reunião registra pelo horário (FUN-1039).
                onSlotClick={podeAgendar ? setDialogSlot : mostraNovoRegistro ? setSlotDoRegistro : undefined}
                rotuloDoHorario={podeAgendar ? "Criar reunião" : "Novo registro"}
                prazos={prazosVistos}
                setores={setores}
                expediente={expediente}
              />
            )}
          </div>

          {dialogSlot && (
            <CreateMeetingDialog
              action={createAction}
              initialStart={dialogSlot.start}
              initialEnd={dialogSlot.end}
              hasGoogle={hasGoogle}
              hasMicrosoft={hasMicrosoft}
              allUsers={allUsers}
              companies={companies}
              onClose={() => setDialogSlot(null)}
            />
          )}
          {registros && slotDoRegistro && (
            <JanelaDoRegistro acoes={registros} companies={companies} slot={slotDoRegistro} onClose={() => setSlotDoRegistro(null)} />
          )}
          {registros && registroAberto && (
            registroAberto.meu && registros.podeRegistrar ? (
              <JanelaDoRegistro acoes={registros} companies={companies} registro={registroAberto} onClose={() => setRegistroAberto(null)} />
            ) : (
              <DetalheDoRegistro
                registro={registroAberto}
                rotuloDoSetor={registroAberto.sectorCode ? setores[registroAberto.sectorCode]?.rotulo : undefined}
                onClose={() => setRegistroAberto(null)}
              />
            )
          )}
        </div>
      </div>
    </ProvedorDoRegistro>
  );
}
