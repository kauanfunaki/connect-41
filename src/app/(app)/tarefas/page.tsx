import { Fragment } from "react";
import {
  AlarmClock,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Loader,
  PauseCircle,
  Sparkles,
  Users,
  Video,
} from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { MeuDiaEditavel, type BlocoDoMeuDia, type FonteDoMeuDia } from "@/components/tarefas/MeuDiaEditavel";
import { modelosDisponiveis } from "@/lib/meuDia/modelos";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { PageContainer } from "@/components/shared/PageContainer";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Contador } from "@/components/ui/Contador";
import { ConfigurarTarefasButton, type AlvoDoMeuDia } from "@/components/tarefas/ConfigurarTarefasButton";
import {
  blocosDaPessoa,
  blocosDisponiveis,
  blocosDisponiveisNoSetor,
  blocosDoSetor,
  fixosDaPessoa,
  podeConfigurarAPessoa,
  setoresQueConfigura,
  type ModulosDoMeuDia,
  type QuemTemOMeuDia,
} from "@/lib/meuDia/configuracao";
import { meuDiaDasPessoas } from "@/lib/meuDia/configuracaoServidor";
import { dadosDosBlocosDeAcao, ehBlocoDeAcao, type ChaveDeAcao, type DadosDoBlocoDeAcao } from "@/lib/meuDia/blocosServidor";
import { BlocoDeAcao, ICONE_DO_BLOCO } from "@/components/tarefas/BlocoDeAcao";
import { LinhaDoDia } from "@/components/tarefas/LinhaDoDia";
import { SecaoDoDia } from "@/components/tarefas/SecaoDoDia";
import { ID_DA_LISTA_DO_TIME, MatrizDoTime } from "@/components/tarefas/MatrizDoTime";
import { PrazoItem } from "@/components/agenda/PrazoItem";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullWrite, scopedSectors } from "@/lib/auth/context";
import { getSectorMaps, getActiveSectors } from "@/lib/sectors";
import { blocosNasColunas, fixosGravados, ordemGravada, padraoDoSetor, TASK_WIDGETS, type TaskWidgetKey } from "@/lib/taskWidgets";
import { agendaDosSetores, agendaResolvida } from "@/lib/agendaDoSetorServidor";
import { AGENDA_DO_SETOR_PADRAO } from "@/lib/agendaDoSetor";
import { chaveDoItem, comTitulos, itensDaGestao, type ItemClassificado } from "@/lib/gestao/itens";
import { recorteDaGestao, type ItemDeTrabalho } from "@/lib/gestao/regras";
import { nomesEFotosDasPessoas } from "@/lib/gestao/telas";
import {
  andando,
  CHAVE_DA_ORIGEM,
  celulaMaisUrgente,
  ehSituacaoDoTime,
  itensDaCelula,
  matrizDoTime,
  paraComecar,
  pedeAgora,
  resumirDia,
  SITUACOES_DO_TIME,
} from "@/lib/meuDia";
import { prazosDoPeriodo } from "@/lib/prazosDaAgenda";
import { addDaysToKey, saoPauloParts, weekdayLabel } from "@/lib/agenda";
import { formatCalendarDate, formatInstantDate, formatInstantTime, formatarNumero } from "@/lib/format";
import { salvarWidgetsSetor, restaurarWidgetsSetor, salvarMeuDiaDaPessoa, restaurarMeuDiaDaPessoa, arrumarMeuDia, restaurarMeuDia } from "./actions";
import { canActOnSector } from "@/lib/auth/papeis";
import { getTenantModuleStates, isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { AVISO_EM_DIAS } from "@/lib/societario/licencas";
import { fimDoDia, type ItemDePrazo } from "@/lib/societario/prazos";
import { itensDePrazo } from "@/lib/societario/painel-data";
import { ListaDePrazos } from "@/components/societario/ListaDePrazos";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

/**
 * O que a Minha área do Societário mostrava além dos processos (fila única,
 * lote 7, 28/10/2026): exigências, taxas e licenças dos processos da pessoa.
 * Os processos já vêm na lista do Meu dia, pela Gestão. Só para quem age no
 * Societário, com a Minha área ligada.
 */
async function doSocietario(ctx: Awaited<ReturnType<typeof getAuthContext>>, hojeKey: string): Promise<ItemDePrazo[] | null> {
  if (!ctx.tenantId || !ctx.userId) return null;
  const modulo = "societario_minha_area";
  if (!(await isModuleEnabled(ctx.tenantId, modulo))) return null;
  if (!canActOnSector(ctx, (await setoresDoModulo(ctx.tenantId, modulo)) ?? "societario")) return null;
  const itens = await itensDePrazo(ctx.tenantId, {
    responsavelId: ctx.userId,
    incluirSemData: true,
    licencasAte: fimDoDia(addDaysToKey(hojeKey, AVISO_EM_DIAS)),
  });
  return itens.filter((i) => i.tipo !== "processo");
}

export const dynamic = "force-dynamic";

/** Quantos itens cada bloco mostra antes do "+N". */
const POR_BLOCO = 8;
/**
 * Teto da lista de uma célula do Meu time (02/12/2026): a linha "Time" pode
 * ter centenas na fila, e cada item mostrado pede o título. O resto, na Gestão.
 */
const POR_CELULA = 30;

// Meu dia (30/09) — a antiga tela de Tarefas, virada na primeira tela do
// expediente. Pedido do Kauan: ao começar o dia, a pessoa abre aqui para ver o
// que precisa fazer; é a Gestão (que mede tudo o que está rodando) em escala
// de uma pessoa, e o coordenador troca para o time.
//
// Os itens são os mesmos da Gestão — processo, card, pendência e
// transferência —, com a mesma régua de parado e de prazo (`classificar`).
// "Meu" é onde a pessoa responde; "Meu time" são os setores que ela coordena.
//
// O que entra é configurável (SectorTaskView e UserTaskView, ver
// src/lib/meuDia/configuracao.ts): desde 10/11/2026 (pedido do Kauan) cada
// origem das listas e cada bloco ao lado desliga, e o setor que não usa
// reuniões nasce sem "Próximas reuniões". Bloco desligado nem é buscado.
//
// 02/12/2026 (FUN-948): o catálogo por setor — os blocos de ação do BPO e do
// Fiscal (src/lib/meuDia/blocosServidor.ts), entre "Pede você agora" e as
// listas do resto —, o cadeado do padrão do setor e os modelos por função. O
// Início mostra o número; aqui fica a lista com a ação.
type ItemDoDia = ItemClassificado<ItemDeTrabalho>;

/**
 * Um bloco do Meu dia: título, contagem e os itens. `lista` são só os que
 * aparecem (até POR_BLOCO, já com título); `total` é o tamanho do bloco.
 */
function Bloco({
  chave,
  titulo,
  icone,
  lista,
  total,
  vazio,
  setores,
  sempreAberto = false,
  focado = false,
}: {
  /** Qual bloco é — a chave do "Ver todas" e da lembrança de aberto. */
  chave: BlocoDoDia;
  titulo: string;
  icone: React.ReactNode;
  lista: ItemDoDia[];
  total: number;
  vazio: string;
  setores: Record<string, { rotulo: string; cor: string }>;
  /** "Pede você agora" não recolhe (02/12/2026). */
  sempreAberto?: boolean;
  /** Aberto pelo "Ver todas": a lista inteira, sem recolher. */
  focado?: boolean;
}) {
  const resto = total - lista.length;
  // Só no Meu dia desde 02/12/2026: o Meu time trocou as listas pela matriz.
  return (
    <SecaoDoDia
      chave={chave}
      titulo={titulo}
      icone={icone}
      // No `Contador` (15/10/2026): era o número solto.
      resumo={<Contador valor={total} teto={Number.MAX_SAFE_INTEGER} />}
      recolhivel={!sempreAberto && !focado && total > 0}
    >
      {total === 0 ? (
        <p className="px-4 py-5 text-body text-fg-muted">{vazio}</p>
      ) : (
        <ul className="divide-y divide-border">
          {lista.map((x) => (
            <LinhaDoDia
              key={`${x.item.origem}-${x.item.id}`}
              item={x.item}
              c={x.c}
              setor={setores[x.item.setor] ?? { rotulo: x.item.setor, cor: "#586577" }}
            />
          ))}
        </ul>
      )}
      {/* Os destinos são botões (15/10/2026), e não links no meio da frase.
          "Ver todas" abre o próprio Meu dia só com este bloco, a lista inteira
          (02/12/2026, decisões 5 e 61): o Quadro de tarefas não junta os
          quadros nem as outras origens do Meu dia. */}
      {(resto > 0 || focado) && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-t border-border">
          {resto > 0 && (
            <p className="mr-auto text-fs-2 text-fg-muted">
              + {resto} {resto === 1 ? "outro" : "outros"}
            </p>
          )}
          {focado ? (
            <Button href="/tarefas" variant="secondary" size="xs" className="ml-auto">
              Voltar ao Meu dia
            </Button>
          ) : (
            <Button href={`/tarefas?bloco=${chave}`} variant="secondary" size="xs">
              Ver todas
            </Button>
          )}
        </div>
      )}
    </SecaoDoDia>
  );
}

/** Os blocos de lista do Meu dia, pela ordem da tela. "Feitos na semana" veio com a galeria (07/12/2026). */
const BLOCOS_DO_DIA = ["agora", "andamento", "fila", "feitos-semana"] as const;
type BlocoDoDia = (typeof BLOCOS_DO_DIA)[number];
const ehBlocoDoDia = (v: string | undefined): v is BlocoDoDia => BLOCOS_DO_DIA.some((b) => b === v);
/** As três listas viraram blocos do catálogo do Meu dia, com a mesma chave (02/12/2026). */
const VAZIO_DO_BLOCO: Record<BlocoDoDia, string> = {
  agora: "Nada atrasado nem parado. Bom trabalho.",
  andamento: "Nada em andamento sem alerta.",
  fila: "Nada na sua fila.",
  "feitos-semana": "Nada concluído nos últimos 7 dias.",
};
/** Os blocos da coluna da direita que o Meu time e o "Ver todas" também mostram (não consultam os de ação). */
const AO_LADO_SEMPRE: readonly TaskWidgetKey[] = ["reunioes", "societario", "prazos-semana"];
const SEMANA_MS = 7 * 24 * 60 * 60 * 1000;

export default async function MeuDiaPage({ searchParams }: { searchParams: Promise<{ visao?: string; bloco?: string; pessoa?: string; situacao?: string }> }) {
  const ctx = await getAuthContext();
  const params = await searchParams;
  const prisma = getPrisma();
  const agora = new Date();
  const hojeKey = saoPauloParts(agora).dateKey;

  const recorte = recorteDaGestao(ctx);
  const podeVerTime = recorte !== null;
  const visaoTime = params.visao === "time" && podeVerTime;
  // O "Ver todas" de um bloco (02/12/2026): só ele, com a lista inteira. Só
  // no Meu dia — o Meu time não tem mais as listas.
  const focado: BlocoDoDia | null = !visaoTime && ehBlocoDoDia(params.bloco) ? params.bloco : null;
  // Com setor ativo, as duas visões ficam nele (quando é um setor que a pessoa coordena).
  const setoresDaVisao: "todos" | string[] = visaoTime
    ? recorte === "todos"
      ? ctx.activeSector
        ? [ctx.activeSector]
        : "todos"
      : ctx.activeSector && recorte!.includes(ctx.activeSector)
        ? [ctx.activeSector]
        : recorte!
    : ctx.activeSector
      ? [ctx.activeSector]
      : "todos";

  const [{ labels, colors }, taskViews, { porSetor: agendaPorSetor }, estadosDosModulos] = await Promise.all([
    getSectorMaps(ctx.tenantId),
    prisma.sectorTaskView.findMany({ where: { tenantId: ctx.tenantId }, select: { sectorCode: true, widgets: true } }),
    agendaDosSetores(ctx.tenantId),
    getTenantModuleStates(ctx.tenantId),
  ]);
  // O padrão do código depende de o setor usar reuniões (10/11/2026).
  const usaDoSetor = (code: string) => (agendaPorSetor[code] ?? AGENDA_DO_SETOR_PADRAO).usaReunioes;
  const padraoDoSetorCode = (code: string) => padraoDoSetor(usaDoSetor(code));
  const configBySector: Record<string, TaskWidgetKey[]> = {};
  // O cadeado de cada setor (02/12/2026): o que o padrão fixou para todos.
  const fixosBySector: Record<string, TaskWidgetKey[]> = {};
  for (const v of taskViews) {
    configBySector[v.sectorCode] = blocosDoSetor(v.widgets, usaDoSetor(v.sectorCode));
    fixosBySector[v.sectorCode] = fixosGravados(v.widgets);
  }
  // Cada bloco só existe para quem alcança o setor e o módulo dele (02/12/2026).
  const modulos: ModulosDoMeuDia = new Map(estadosDosModulos.map((e) => [e.code, { ligado: e.enabled, setores: e.sectorCodes }]));
  /** O Meu dia de uma pessoa: os blocos dela, com os fixos dos setores dela e só o que ela alcança. */
  const doMeuDia = (propria: string | undefined, quem: QuemTemOMeuDia) => {
    const disponiveis = blocosDisponiveis(quem, modulos);
    const fixos = fixosDaPessoa(quem.sectors, fixosBySector).filter((k) => disponiveis.includes(k));
    const blocos = blocosDaPessoa(propria, [...quem.sectors], configBySector, padraoDoSetorCode, { fixos, disponiveis });
    return { blocos, fixos, disponiveis };
  };

  // Quem configura o Meu dia de quem (28/10/2026): cada um o seu, o
  // coordenador o da equipe e, desde 10/11/2026, o padrão dos setores dele;
  // Admin e Super Admin o de qualquer um e o padrão de cada setor. A
  // configuração da pessoa vale mais que a do setor.
  const daEquipe =
    isFullWrite(ctx.role) || ctx.role === "SECTOR_ADMIN"
      ? (
          await prisma.user.findMany({
            where: { tenantId: ctx.tenantId, active: true, id: { not: ctx.userId } },
            orderBy: { name: "asc" },
            select: { id: true, name: true, role: true, sectors: { select: { sectorCode: true } } },
          })
        )
          .map((u) => ({ id: u.id, nome: u.name, role: u.role, sectors: u.sectors.map((x) => x.sectorCode) }))
          .filter((u) => podeConfigurarAPessoa(ctx, u))
      : [];
  const proprios = await meuDiaDasPessoas(ctx.tenantId, [ctx.userId, ...daEquipe.map((u) => u.id)].filter(Boolean));
  const meu = doMeuDia(proprios.get(ctx.userId), {
    role: ctx.role,
    sectors: scopedSectors(ctx) ?? ctx.sectors,
    subscriptionReadOnly: ctx.subscriptionReadOnly,
  });
  const visiveis = new Set(meu.blocos);
  const mostraReunioes = visiveis.has("reunioes");
  const mostraPrazos = visiveis.has("prazos-semana");
  // O "Padrão do setor" do Configurar: o admin, todos; o coordenador, os dele.
  const configuraSetor = !!ctx.userId && (isFullWrite(ctx.role) || ctx.role === "SECTOR_ADMIN");
  const setoresDoPadrao = configuraSetor ? setoresQueConfigura(ctx, await getActiveSectors(ctx.tenantId)) : [];

  // O próprio Meu dia se arruma na tela, no "Personalizar" (07/12/2026, Notion
  // 07/12, MEL-1185); o "Configurar" fica para o da equipe e o padrão do setor.
  const alvosDoMeuDia: AlvoDoMeuDia[] = ctx.userId
    ? [
        ...daEquipe.map((u): AlvoDoMeuDia => ({
          tipo: "pessoa",
          id: u.id,
          rotulo: u.nome,
          eu: false,
          proprio: proprios.has(u.id),
          ...doMeuDia(proprios.get(u.id), { role: u.role, sectors: u.sectors }),
        })),
        ...setoresDoPadrao.map((s): AlvoDoMeuDia => ({
          tipo: "setor",
          code: s.code,
          rotulo: s.label,
          blocos: configBySector[s.code] ?? padraoDoSetorCode(s.code),
          disponiveis: blocosDisponiveisNoSetor(s.code, modulos),
          fixos: fixosBySector[s.code] ?? [],
        })),
      ]
    : [];

  const [todos, reunioes, prazos, deAcao] = await Promise.all([
    itensDaGestao(ctx.tenantId, setoresDaVisao, agora, visaoTime ? {} : { responsavel: ctx.userId }),
    mostraReunioes && ctx.userId
      ? prisma.meeting.findMany({
          where: {
            tenantId: ctx.tenantId,
            endAt: { gte: agora },
            OR: [{ createdByUserId: ctx.userId }, { attendees: { some: { userId: ctx.userId } } }],
          },
          orderBy: { startAt: "asc" },
          take: 4,
          select: { id: true, title: true, startAt: true, meetingUrl: true },
        })
      : Promise.resolve([]),
    // As fontes ligadas na Agenda da pessoa valem aqui também (10/11/2026):
    // quem desligou as férias lá não as quer no Meu dia.
    mostraPrazos
      ? agendaResolvida(ctx).then((a) => prazosDoPeriodo(ctx, hojeKey, addDaysToKey(hojeKey, 6), { fontes: a.ligadas, hoje: hojeKey }))
      : Promise.resolve([]),
    // Os blocos de ação ligados — só eles consultam (02/12/2026). Não no Meu
    // time nem com um bloco aberto pelo "Ver todas".
    visaoTime || focado
      ? Promise.resolve({} as Partial<Record<ChaveDeAcao, DadosDoBlocoDeAcao | null>>)
      : dadosDosBlocosDeAcao(ctx, [...visiveis], hojeKey),
  ]);
  const societario = visaoTime || !visiveis.has("societario") ? null : await doSocietario(ctx, hojeKey);

  const itens = todos.filter((x) => visiveis.has(CHAVE_DA_ORIGEM[x.item.origem]));
  const resumo = resumirDia(itens, agora);
  const agoraLista = pedeAgora(itens);
  const andandoLista = andando(itens);
  const filaLista = paraComecar(itens);
  // Os concluídos nos últimos 7 dias, o mais recente primeiro (a galeria, 07/12/2026).
  const feitosLista = itens
    .filter((x) => x.c.coluna === "CONCLUIDO" && x.item.concluidoEm && agora.getTime() - x.item.concluidoEm.getTime() <= SEMANA_MS)
    .sort((a, b) => b.item.concluidoEm!.getTime() - a.item.concluidoEm!.getTime());
  // Título só dos que os blocos mostram (melhoria-662); o resto entra na conta.
  // O bloco aberto pelo "Ver todas" mostra a lista inteira.
  const listas: Record<BlocoDoDia, typeof itens> = { agora: agoraLista, andamento: andandoLista, fila: filaLista, "feitos-semana": feitosLista };
  // A lista desligada não pede título (02/12/2026); a aberta pelo "Ver todas" aparece mesmo desligada.
  const mostraLista = (b: BlocoDoDia) => visiveis.has(b) || focado === b;
  const visiveisDe = (b: BlocoDoDia) =>
    visaoTime || !mostraLista(b) ? [] : focado === b ? listas[b] : focado ? [] : listas[b].slice(0, POR_BLOCO);

  // Meu time (02/12/2026, melhoria-947): a matriz pessoa × situação sobre os
  // mesmos itens, sem consulta nova. A célula vem da URL (dá para voltar e
  // compartilhar); sem ela, abre a mais urgente — a primeira situação com
  // item (Atrasados, depois Parados…), na pessoa que tem mais nela.
  const pessoasDoTime = visaoTime
    ? await nomesEFotosDasPessoas(ctx.tenantId, itens.flatMap((x) => x.item.responsaveis))
    : new Map<string, { name: string; photoUrl: string | null }>();
  const nomeDe = new Map([...pessoasDoTime].map(([id, p]) => [id, p.name]));
  const nomeDaLinha = (chave: string) => (chave === "time" ? "Time" : chave === "sem" ? "Sem responsável" : (nomeDe.get(chave) ?? "—"));
  const fotoDaLinha = (chave: string) => pessoasDoTime.get(chave)?.photoUrl ?? null;
  const matriz = visaoTime ? matrizDoTime(itens, agora, nomeDaLinha) : null;
  const linhasDaMatriz = matriz ? [matriz.time, ...matriz.pessoas, ...(matriz.semResponsavel ? [matriz.semResponsavel] : [])] : [];
  const celula =
    matriz && ehSituacaoDoTime(params.situacao) && linhasDaMatriz.some((l) => l.chave === params.pessoa)
      ? { pessoa: params.pessoa!, situacao: params.situacao }
      : matriz
        ? celulaMaisUrgente(linhasDaMatriz.slice(1))
        : null;
  const daCelula = celula ? itensDaCelula(itens, celula.pessoa, celula.situacao) : [];

  const titulados = new Map(
    (await comTitulos(ctx.tenantId, [...BLOCOS_DO_DIA.flatMap(visiveisDe), ...daCelula.slice(0, POR_CELULA)])).map(
      (x) => [chaveDoItem(x.item.origem, x.item.id), x] as const
    )
  );
  const comTitulo = (x: (typeof itens)[number]) => titulados.get(chaveDoItem(x.item.origem, x.item.id))!;
  const naTela = (b: BlocoDoDia) => ({ lista: visiveisDe(b).map(comTitulo), total: listas[b].length });

  const setorDe = (code: string) => ({ rotulo: labels[code] ?? code, cor: colors[code] ?? "#586577" });
  const setores = Object.fromEntries(Object.keys(labels).map((code) => [code, setorDe(code)]));

  const quantosPedem = agoraLista.length;
  const dataDeHoje = formatInstantDate(agora, { weekday: "long", day: "numeric", month: "long" });
  const subtitulo = visaoTime
    ? `${dataDeHoje} · ${quantosPedem ? `${quantosPedem} ${quantosPedem === 1 ? "atividade pede" : "atividades pedem"} o time agora` : "nada pede o time agora"}`
    : `${dataDeHoje} · ${quantosPedem ? `${quantosPedem} ${quantosPedem === 1 ? "atividade pede" : "atividades pedem"} você agora` : "nada atrasado nem parado"}`;

  const prazosPorDia = new Map<string, typeof prazos>();
  for (const p of prazos) prazosPorDia.set(p.dia, [...(prazosPorDia.get(p.dia) ?? []), p]);
  const diasComPrazo = Array.from(prazosPorDia.keys()).sort();

  const contexto = { setores };

  // ─── Os blocos, um nó por chave (07/12/2026, MEL-1185) ───────────────────
  // Montados no servidor, só os ligados; o modo de edição arruma a ordem e o
  // que aparece. Bloco ligado sem nada para mostrar fica `null` (o modo de
  // edição diz "Sem nada para mostrar agora").
  const nos: Partial<Record<TaskWidgetKey, React.ReactNode>> = {};
  for (const w of TASK_WIDGETS) {
    if (w.grupo !== "bloco" || !(visiveis.has(w.key) || focado === w.key)) continue;
    if (ehBlocoDoDia(w.key)) {
      const b = w.key;
      nos[b] = (
        <Bloco
          key={b}
          {...contexto}
          chave={b}
          sempreAberto={b === "agora"}
          focado={focado === b}
          titulo={w.label}
          icone={ICONE_DO_BLOCO[w.icone!]}
          {...naTela(b)}
          vazio={VAZIO_DO_BLOCO[b]}
        />
      );
    } else if (ehBlocoDeAcao(w.key)) {
      if (!visaoTime && !focado) nos[w.key] = <BlocoDeAcao key={w.key} chave={w.key} titulo={w.label} icone={ICONE_DO_BLOCO[w.icone!]} dados={deAcao[w.key] ?? null} />;
    }
  }
  if (mostraReunioes) {
    nos.reunioes = (
      <SecaoDoDia
        chave="reunioes"
        titulo="Próximas reuniões"
        icone={<Video />}
        resumo={<Contador valor={reunioes.length} teto={Number.MAX_SAFE_INTEGER} />}
        recolhivel={reunioes.length > 0}
      >
        {reunioes.length === 0 ? (
          <VazioDeSecao className="px-4">Nenhuma reunião marcada.</VazioDeSecao>
        ) : (
          <ul className="divide-y divide-border">
            {reunioes.map((m) => {
              const hoje = saoPauloParts(m.startAt).dateKey === hojeKey;
              return (
                <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-fs-3 font-medium text-fg">{m.title}</p>
                    <p className="text-fs-2 text-fg-muted tnum">
                      {hoje ? "Hoje" : formatInstantDate(m.startAt, { weekday: "short", day: "2-digit", month: "2-digit" })},{" "}
                      {formatInstantTime(m.startAt, { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                  <Button href={m.meetingUrl} target="_blank" rel="noopener noreferrer" variant={hoje ? "primary" : "secondary"} size="xs">
                    Entrar
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </SecaoDoDia>
    );
  }
  if (visiveis.has("societario")) {
    nos.societario =
      societario && societario.length > 0 ? (
        <section id="societario" className="bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] overflow-hidden scroll-mt-20">
          <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border">
            <h2 className="flex items-center gap-2 text-card-title font-semibold text-fg">
              <CalendarDays size={16} className="text-fg-muted" /> No Societário, com você
            </h2>
            <Button href="/exigencias" variant="secondary" size="xs">
              Abrir prazos
            </Button>
          </header>
          <div className="px-4 py-2">
            <ListaDePrazos itens={societario} hoje={agora} />
          </div>
        </section>
      ) : null;
  }
  if (mostraPrazos) {
    nos["prazos-semana"] = (
      // Sem o "Abrir agenda" (02/12/2026): repetia o botão "Agenda" do topo.
      <SecaoDoDia
        chave="prazos"
        titulo="Prazos da semana"
        icone={<CalendarDays />}
        resumo={<Contador valor={prazos.length} teto={Number.MAX_SAFE_INTEGER} />}
        recolhivel={diasComPrazo.length > 0}
      >
        {diasComPrazo.length === 0 ? (
          <p className="px-4 py-5 text-body text-fg-muted">
            <Sparkles size={14} className="inline -mt-0.5 mr-1 text-fg-muted" />
            Nenhum prazo nos seus setores nos próximos 7 dias.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {diasComPrazo.map((dia) => (
              <li key={dia} className="px-4 py-2.5">
                <p className="mb-1.5 c41-rotulo">
                  {dia === hojeKey
                    ? "Hoje"
                    : dia === addDaysToKey(hojeKey, 1)
                      ? "Amanhã"
                      : `${weekdayLabel(dia)}, ${formatCalendarDate(new Date(`${dia}T12:00:00Z`), { day: "2-digit", month: "2-digit" })}`}
                </p>
                <div className="space-y-1">
                  {prazosPorDia.get(dia)!.slice(0, 5).map((p) => (
                    <PrazoItem key={p.chave} prazo={p} setores={setores} />
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SecaoDoDia>
    );
  }

  // As colunas na ordem que a pessoa arrumou (o que ela não arrumou, no fim, na do catálogo).
  const gravadoDaPessoa = ctx.userId ? proprios.get(ctx.userId) : undefined;
  const colunas = blocosNasColunas(meu.blocos, ordemGravada(gravadoDaPessoa));

  const acoes = (
    <>
      {podeVerTime && (
        <SegmentedControl
          label="Visão"
          active={visaoTime ? "time" : "meu"}
          items={[
            { key: "meu", label: "Meu dia", href: "/tarefas" },
            { key: "time", label: "Meu time", href: "/tarefas?visao=time" },
          ]}
        />
      )}
      {alvosDoMeuDia.length > 0 && (
        <ConfigurarTarefasButton
          alvos={alvosDoMeuDia}
          salvarPessoa={salvarMeuDiaDaPessoa}
          restaurarPessoa={restaurarMeuDiaDaPessoa}
          salvarSetor={salvarWidgetsSetor}
          restaurarSetor={restaurarWidgetsSetor}
        />
      )}
      {/* A Agenda saiu do menu por padrão (25/11/2026, melhoria-843):
          o caminho fixo para ela passa a ser este botão — o único da tela
          desde 02/12/2026, quando saiu o "Abrir agenda" dos Prazos. O
          "Todas as tarefas" saiu no mesmo dia: quem quer o quadro entra
          pelo Quadro de tarefas, e o "Ver todas" de cada bloco abre a
          lista inteira aqui mesmo (decisões 2 e 5 dos Ajustes Gerais). */}
      <Button href="/agenda" variant="secondary" size="sm">
        <CalendarDays size={14} /> Agenda
      </Button>
    </>
  );

  const subtituloNaTela = <span className="first-letter:uppercase inline-block">{subtitulo}</span>;

  // Sem o cartão azul (15/10/2026): o primeiro número é de situação
  // (atrasados), não o total — com zero, ele virava o número principal.
  const totais = (
    <FaixaDeTotais
      destaque={false}
      itens={[
        {
          rotulo: "Atrasados",
          valor: formatarNumero(resumo.atrasados, 0),
          icone: <AlarmClock />,
          tom: resumo.atrasados > 0 ? "text-danger" : undefined,
          detalhe: "prazo já passou",
        },
        {
          rotulo: "Vencem em breve",
          valor: formatarNumero(resumo.vencendo, 0),
          icone: <CalendarClock />,
          tom: resumo.vencendo > 0 ? "text-warning-fg" : undefined,
          detalhe: "nos próximos dias",
        },
        {
          rotulo: "Parados",
          valor: formatarNumero(resumo.parados, 0),
          icone: <PauseCircle />,
          tom: resumo.parados > 0 ? "text-warning-fg" : undefined,
          detalhe: "sem movimento ou esperando",
        },
        { rotulo: "Em andamento", valor: formatarNumero(resumo.andamento, 0), icone: <Loader />, detalhe: "alguém está fazendo" },
        {
          rotulo: "Feitos na semana",
          valor: formatarNumero(resumo.concluidosNaSemana, 0),
          icone: <CheckCircle2 />,
          tom: resumo.concluidosNaSemana > 0 ? "text-success-fg" : undefined,
          detalhe: "últimos 7 dias",
        },
      ]}
    />
  );

  // O Meu dia, com o "Personalizar" (07/12/2026, Notion 07/12, ponto 5 · A,
  // MEL-1185): o mesmo modo de edição do Início, com a galeria de blocos.
  if (!visaoTime && !focado) {
    const daPessoa = TASK_WIDGETS.filter((w) => meu.disponiveis.includes(w.key));
    const blocosDaGaleria: BlocoDoMeuDia[] = daPessoa
      .filter((w) => w.grupo === "bloco")
      .map((w) => ({ key: w.key, rotulo: w.label, descricao: w.description, coluna: w.slot, fixo: meu.fixos.includes(w.key), comFontes: !!w.comFontes }));
    const fontes: FonteDoMeuDia[] = daPessoa.filter((w) => w.grupo === "origem").map((w) => ({ key: w.key, rotulo: w.label, descricao: w.description }));
    return (
      <PageContainer>
        <MeuDiaEditavel
          // Remonta quando o gravado muda (Concluir, Restaurar, o Configurar de outra aba).
          key={`${gravadoDaPessoa ?? "padrao"}|${meu.blocos.join(",")}`}
          titulo="Meu dia"
          subtitulo={subtituloNaTela}
          acoes={acoes}
          topo={totais}
          colunas={colunas}
          fontesLigadas={meu.blocos.filter((k) => fontes.some((f) => f.key === k))}
          blocos={blocosDaGaleria}
          fontes={fontes}
          nos={nos}
          modelos={modelosDisponiveis(meu.disponiveis)}
          salvar={arrumarMeuDia}
          restaurar={restaurarMeuDia}
        />
      </PageContainer>
    );
  }

  // O Meu time e o "Ver todas" de um bloco: sem a arrumação.
  return (
    <PageContainer>
      <PageHeader title={visaoTime ? "Meu time" : "Meu dia"} subtitle={subtituloNaTela} action={<div className="flex flex-wrap items-center gap-2">{acoes}</div>} />

      {/* No Meu time, a matriz no lugar da faixa e das três listas (02/12/2026,
          melhoria-947): a linha "Time" dela já traz os totais. */}
      {matriz && (
        <MatrizDoTime
          time={matriz.time}
          pessoas={matriz.pessoas}
          semResponsavel={matriz.semResponsavel}
          nomeDe={nomeDaLinha}
          fotoDe={fotoDaLinha}
          selecionada={celula}
        />
      )}

      {!visaoTime && totais}

      <div className="grid grid-cols-1 lg:grid-cols-[var(--c41-colunas-do-dia)] gap-4 items-start">
        <div className="flex flex-col gap-4 min-w-0">
          {celula && (
            <SecaoDoDia
              chave="time-celula"
              id={ID_DA_LISTA_DO_TIME}
              titulo={`${nomeDaLinha(celula.pessoa)} · ${SITUACOES_DO_TIME.find((x) => x.chave === celula.situacao)!.rotulo}`}
              icone={<Users />}
              resumo={<Contador valor={daCelula.length} teto={Number.MAX_SAFE_INTEGER} />}
              recolhivel={false}
            >
              {daCelula.length === 0 ? (
                <VazioDeSecao className="px-4">Nada nesta situação agora.</VazioDeSecao>
              ) : (
                <ul className="divide-y divide-border">
                  {daCelula.slice(0, POR_CELULA).map((x) => {
                    const t = comTitulo(x);
                    return (
                      <LinhaDoDia
                        key={`${x.item.origem}-${x.item.id}`}
                        item={t.item}
                        c={t.c}
                        setor={setores[x.item.setor] ?? { rotulo: x.item.setor, cor: "#586577" }}
                        responsaveis={x.item.responsaveis.map((id) => nomeDe.get(id) ?? "—")}
                      />
                    );
                  })}
                </ul>
              )}
              <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-t border-border">
                {daCelula.length > POR_CELULA && (
                  <p className="mr-auto text-fs-2 text-fg-muted">
                    + {daCelula.length - POR_CELULA} {daCelula.length - POR_CELULA === 1 ? "outro" : "outros"}
                  </p>
                )}
                <Button href="/gestao" variant="secondary" size="xs" className="ml-auto">
                  Ver na Gestão
                </Button>
              </div>
            </SecaoDoDia>
          )}
          {/* O "Ver todas": só o bloco aberto, com a lista inteira. */}
          {focado && nos[focado]}
        </div>

        {/* A coluna da direita acompanha a rolagem no computador (05/12/2026,
            BUG-1076): a da esquerda desce muito mais, e as reuniões e os prazos
            ficavam lá no alto, com a direita em branco o resto da página. */}
        <div className="flex flex-col gap-4 min-w-0 lg:sticky lg:top-6">
          {colunas.side
            .filter((k) => AO_LADO_SEMPRE.includes(k))
            .map((k) => (
              <Fragment key={k}>{nos[k]}</Fragment>
            ))}
        </div>
      </div>
    </PageContainer>
  );
}
