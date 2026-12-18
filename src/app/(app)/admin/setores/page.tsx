import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, FlaskConical, LayoutGrid, PanelLeft, Pencil, Plus, SlidersHorizontal, Users } from "lucide-react";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { StatusDot } from "@/components/shared/StatusDot";
import { SimboloDoSetor } from "@/components/shared/SimboloDoSetor";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { CartaoDaPessoa } from "@/components/shared/CartaoDaPessoa";
import { ToggleModuleButton } from "@/components/admin/ToggleModuleButton";
import { MoverModuloPara } from "@/components/admin/MoverModuloPara";
import { TambemEmSetores } from "@/components/admin/TambemEmSetores";
import { TelasDoMenuGeral, type TelaDaConfiguracao } from "@/components/admin/TelasDoMenuGeral";
import { JanelaDeCadastro } from "@/components/shared/JanelaDeCadastro";
import { SetorForm } from "@/components/admin/SetorForm";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { getAllSectors } from "@/lib/sectors";
import { getTenantModuleStates, lerSetoresLigados, lerSetoresQueVeemSalario } from "@/lib/modules";
import { TELAS_COM_SALARIO } from "@/lib/dp2/salarioRestrito";
import { MODULOS_DO_MENU_GERAL, MODULOS_NAS_SOLICITACOES, MODULOS_FORA_DO_MENU, MODULOS_SEM_CONFIGURACAO, getModuleRoute } from "@/lib/module-catalog";
import { RegrasDoSetor } from "@/components/admin/RegrasDoSetor";
import { lerTrocas, trocasDoSetor } from "@/lib/setores/regrasDoSetor";
import { alternarEmpresaPorVez, definirEmpresasDoRh, definirTrocaDoSetor, marcarEmpresaDoEscritorio, voltarTrocasAoPadrao } from "./regras-actions";
import { lerEmpresasDoRh } from "@/lib/setores/empresasDoRh";
import { empresasDaRegraDoRh } from "@/lib/setores/empresasDoRhServidor";
import { MODULOS_SPED, menuDoFiscal } from "@/lib/fiscal/menu-sped";
import { menuDoContabil } from "@/lib/contabil/menu";
import { telasDoMenuDoSetor } from "@/lib/telasDoMenuDoSetor";
import { lerOrdemDoMenuDoSetor } from "@/lib/menuDoSetorDb";
import { itensDoGeralNoOlho } from "@/lib/organizarMenu";
import { OrganizarMenu } from "@/components/admin/OrganizarMenu";
import { LinhaDoSetor } from "@/components/admin/LinhaDoSetor";
import { salvarOrdemDoMenu, restaurarOrdemDoMenu } from "./ordem-do-menu-actions";
import { lerOcultasDoGeral } from "@/lib/menuGeralDb";
import { TELAS_DO_GERAL, TELAS_QUE_DESCEM_AO_SETOR, desceAoSetorPorPadrao, lerPreferenciasDoMenuGeral, lugarDaTela, podeConfigurarMenuGeral, telasNoSetor, telasOcultasDoGeralDoSetor, type TelaDoGeral } from "@/lib/menuGeral";
import { atualizarSetor, criarSetor } from "./actions";
import { setoresDoFoco } from "@/lib/empresas/foco";
import { alternarModulo, alternarSalarioDoSetor, ligarModuloAoSetor, transferirModulo } from "./modulos-actions";
import { definirLugarDaTelaDoGeral, restaurarMenuGeral } from "./menu-geral-actions";
import { AgendaDoSetorForm } from "@/components/agenda/AgendaDoSetorForm";
import { agendaDosSetores, fontesDoEscritorio } from "@/lib/agendaDoSetorServidor";
import { agendaDosSetoresNaTela } from "@/lib/agendaDoSetor";
import { restaurarAgendaDoSetor, salvarAgendaDoSetor, salvarExpedienteDoEscritorio } from "../../agenda/preferencias-actions";
import { ExpedienteForm } from "@/components/agenda/ExpedienteForm";
import { EXPEDIENTE_PADRAO } from "@/lib/agendaExpediente";
import { carregarExpedienteDoEscritorio } from "@/lib/agendaExpedienteDb";
import { AjudaDoCampo } from "@/components/ui/CampoForm";
import { Selo } from "@/components/ui/Selo";
import { Badge } from "@/components/ui/Badge";
import { ManutencaoDaTela } from "@/components/admin/ManutencaoDaTela";
import { lerTelasEmManutencao, type TelaEmManutencao } from "@/lib/manutencao/leitura";
import { diaDoTesteAte, modoQueVale, quandoNoAviso } from "@/lib/manutencao/regras";
import { aindaSoNaTech } from "@/lib/telasEscondidas";
import { toSaoPauloDateTimeLocal } from "@/lib/agenda";
import { colocarEmManutencao, tirarDaManutencao } from "./manutencao-actions";

/**
 * Setores e módulos numa tela só (escolha 4A dos Ajustes de 15/10, 20/10/2026).
 * Eram duas: Setores, uma lista com nome, código e Editar; e Módulos, com
 * blocos por setor e um seletor cinza do setor em cada módulo. Agora a lista
 * de setores fica à esquerda, e o setor escolhido mostra à direita os módulos
 * que ele opera (com "Mover para…" e o interruptor), as telas do menu Geral e
 * as pessoas. Criar e editar o setor abrem no painel ao lado (2B).
 *
 * O setor escolhido mora no endereço (`?setor=<código>`); sem ele, o primeiro
 * ativo. Setor não se exclui (o código está ligado a quadros, usuários e
 * transferências): desativa-se na edição.
 *
 * Abas no setor (07/12/2026, escolha A do tema 12, MEL-1210): eram seis blocos
 * empilhados (Módulos, Regras, Ordem no menu, Telas do menu Geral, Agenda e
 * Meu dia, Pessoas), uns empurrando os outros, e a página sobrava em branco no
 * fim. As pessoas subiram para o cabeçalho do setor (avatares ao lado do nome
 * e do "Editar setor"), e o resto virou abas por endereço (`&aba=`): Módulos,
 * Menu, Regras e Agenda e Meu dia. Só a aba aberta é montada.
 */
const ABAS = ["modulos", "menu", "regras", "agenda"] as const;
type Aba = (typeof ABAS)[number];
/** Quantos avatares o cabeçalho do setor mostra antes do "+N". */
const AVATARES_NO_CABECALHO = 5;

export default async function SetoresPage({
  searchParams,
}: {
  searchParams: Promise<{ setor?: string; novo?: string; editar?: string; aba?: string }>;
}) {
  const ctx = await getAuthContext();
  if (!isFullWrite(ctx.role)) notFound();
  const { setor: setorPedido, novo, editar, aba: abaPedida } = await searchParams;
  const aba: Aba = (ABAS as readonly string[]).includes(abaPedida ?? "") ? (abaPedida as Aba) : "modulos";
  /** O endereço de um setor, na aba aberta (trocar de setor não volta para Módulos). */
  const enderecoDo = (code: string, a: Aba = aba) => `/admin/setores?setor=${encodeURIComponent(code)}${a === "modulos" ? "" : `&aba=${a}`}`;

  const prisma = getPrisma();
  const [sectors, ocultasDoGeral, modulos, pessoasPorSetor, setoresLigados, agendas, fontesDaAgenda, manutencao, expediente, empresasDoRh] = await Promise.all([
    getAllSectors(ctx.tenantId),
    lerOcultasDoGeral(ctx.tenantId),
    getTenantModuleStates(ctx.tenantId),
    prisma.userSector.groupBy({
      by: ["sectorCode"],
      where: { user: { tenantId: ctx.tenantId, active: true } },
      _count: { _all: true },
    }),
    lerSetoresLigados(ctx.tenantId),
    // A Agenda de cada setor (10/11/2026): reuniões e fontes de prazo.
    agendaDosSetores(ctx.tenantId),
    fontesDoEscritorio(ctx.tenantId),
    // As telas em manutenção (13/11/2026).
    lerTelasEmManutencao(ctx.tenantId),
    // O horário da grade da Agenda do escritório (02/12/2026, veio da tela Empresa).
    carregarExpedienteDoEscritorio(ctx.tenantId),
    // As empresas do escritório e as que dá para marcar (06/12/2026, MEL-1142).
    empresasDaRegraDoRh(ctx.tenantId),
  ]);
  const quantasPessoas = new Map(pessoasPorSetor.map((p) => [p.sectorCode, p._count._all]));
  const emEdicao = editar ? sectors.find((s) => s.id === editar) : undefined;
  const escolhido =
    sectors.find((s) => s.code === setorPedido) ?? emEdicao ?? sectors.find((s) => s.active) ?? sectors[0];
  const aqui = escolhido ? enderecoDo(escolhido.code) : "/admin/setores";

  // Os do setor e, depois, os que ele usa por "Também em…" (21/10/2026) — estes
  // continuam sendo configurados no setor dono. Sem os que não têm mais tela
  // (as Conversas da Controladoria, 04/12/2026, MEL-1060).
  const modulosDo = (code: string) => [
    ...modulos.filter((m) => m.sectorCode === code && !MODULOS_SEM_CONFIGURACAO.has(m.code)),
    ...modulos.filter((m) => m.sectorCode !== code && m.sectorCodes.includes(code) && !MODULOS_SEM_CONFIGURACAO.has(m.code)),
  ];
  const ativos = sectors.filter((s) => s.active);
  // O "Ver salário" do "Também em…" das telas com salário do DP (08/12/2026,
  // decisão do Kauan): os setores que veem, por tela.
  const veemSalario = new Map(
    await Promise.all([...TELAS_COM_SALARIO].map(async (c) => [c, [...(await lerSetoresQueVeemSalario(ctx.tenantId, c))]] as const))
  );
  const rotuloDo = (code: string) => sectors.find((s) => s.code === code)?.label ?? code;

  const pessoas = escolhido
    ? await prisma.user.findMany({
        where: { tenantId: ctx.tenantId, active: true, sectors: { some: { sectorCode: escolhido.code } } },
        orderBy: { name: "asc" },
        select: { id: true, name: true, photoUrl: true },
      })
    : [];

  // O menu Geral do setor (14/10/2026): o que está escondido e, nas telas que
  // dependem de módulo, se o módulo está ligado no escritório.
  const ligados = new Set(modulos.filter((m) => m.enabled).map((m) => m.code));
  // Com os padrões (a Agenda nasce escondida, melhoria-843): a mesma conta do menu.
  const ocultas = new Set(escolhido ? telasOcultasDoGeralDoSetor(escolhido.code, ocultasDoGeral.porSetor, ocultasDoGeral.visiveisPorSetor) : []);
  // Onde cada tela aparece (04/12/2026, MEL-1062): Geral, o setor ou Fora. Os
  // Chamados descem por padrão no setor que os atende — a regra de antes, agora à vista.
  const preferenciasDoSetor = (escolhido && ocultasDoGeral.preferenciasPorSetor[escolhido.code]) || lerPreferenciasDoMenuGeral(null);
  const setoresDono = {
    chamados: modulos.find((m) => m.code === "helpdesk")?.sectorCodes ?? [],
    atendimento: modulos.find((m) => m.code === "atendimento")?.sectorCodes ?? [],
  };
  const desceSozinha = (tela: TelaDoGeral) => !!escolhido && desceAoSetorPorPadrao(tela, escolhido.code, setoresDono);
  const telasDoGeral: TelaDaConfiguracao[] = TELAS_DO_GERAL.map((t) => ({
    chave: t.chave,
    rotulo: t.rotulo,
    descricao: t.descricao,
    visivel: !ocultas.has(t.chave),
    lugar: lugarDaTela(t.chave, preferenciasDoSetor, desceSozinha(t.chave)),
    podeDescer: TELAS_QUE_DESCEM_AO_SETOR.includes(t.chave),
    // Um selo curto, e o porquê na dica (02/12/2026, melhoria-944): era uma frase a mais na linha.
    selo:
      t.modulo && !ligados.has(t.modulo)
        ? { texto: "Módulo desligado", dica: "Desligado neste escritório: a tela não aparece para ninguém." }
        : t.soDentroDoSetor
          ? { texto: "Só no setor", dica: "Aparece quando o setor está escolhido no alto da tela." }
          : null,
  }));

  // As regras do setor (04/12/2026, MEL-1063): as trocas de tela do Geral, com
  // as do Connect enquanto ninguém muda. Valem só com o módulo ligado no setor.
  const ligadoNoSetor = (code: string) => !!escolhido && modulos.some((m) => m.code === code && m.enabled && m.sectorCodes.includes(escolhido.code));
  const trocasGravadas = lerTrocas(escolhido?.screenSwaps);
  const trocas = escolhido ? trocasDoSetor(escolhido.code, trocasGravadas, ligadoNoSetor) : [];
  const rotuloDoModulo = (code: string) => modulos.find((m) => m.code === code)?.label ?? code;

  // Organizar menu (05/11/2026): as telas do menu do setor, pela mesma regra do
  // layout (`telasDoMenuDoSetor`), sem as do SPED, que ficam num item só, no
  // alto, e sem as que abrem no lugar de uma do Geral (o Controle interno no
  // Quadro de tarefas da Tech, 09/11/2026; regra do setor desde 04/12/2026).
  const helpdesk = modulos.find((m) => m.code === "helpdesk");
  // As do Geral que descem para este setor entram no organizador, como no menu (MEL-1062).
  const descidas = telasNoSetor(preferenciasDoSetor, desceSozinha).filter((t) => !ocultas.has(t));
  const chamadosDescem = !!helpdesk?.enabled && descidas.includes("chamados");
  // O Documentos fiscais vai para dentro do grupo Dados do menu do Fiscal
  // (MIG-1056): sai daqui também, pela mesma regra do AppShell.
  const absorvidosDoFiscal = escolhido ? menuDoFiscal(modulos.filter((m) => m.enabled && m.sectorCodes.includes(escolhido.code))).absorvidos : [];
  // E os do Contábil (18/12/2026, MEL-1466): o Core, o SPED Contábil e a Revisão ficam nos grupos por rotina.
  const absorvidosDoContabil = escolhido
    ? menuDoContabil(escolhido.code, modulos.filter((m) => m.enabled && m.sectorCodes.includes(escolhido.code)).map((m) => ({ code: m.code, label: m.label, href: getModuleRoute(m.code) }))).absorvidos
    : [];
  const telasDoMenu = escolhido
    ? telasDoMenuDoSetor(modulos, escolhido.code, {
        chamadosNoSetor: chamadosDescem,
        solicitacoesLigadas: modulos.some((m) => m.code === "portal_solicitacoes" && m.enabled),
        semMenu: MODULOS_FORA_DO_MENU,
        geralNoSetor: new Set(descidas.flatMap((t) => TELAS_DO_GERAL.find((d) => d.chave === t)?.modulo ?? [])),
      }).filter((t) => !MODULOS_SPED.has(t.code) && !absorvidosDoFiscal.includes(t.code) && !absorvidosDoContabil.includes(t.code) && !trocas.some((x) => x.modulo === t.code))
    : [];
  const ordemDoMenu = escolhido && ctx.role === "SUPER_ADMIN" ? await lerOrdemDoMenuDoSetor(ctx.tenantId, escolhido.code) : null;
  // O Geral do setor para o olho do "Ordem no menu" (02/12/2026, melhoria-944):
  // a regra do layout e do AppShell — módulo ligado e, nos que são de um setor
  // só, o setor dele.
  const doSetorLigado = (code: string) =>
    !!escolhido && modulos.some((m) => m.code === code && m.enabled && (m.sectorCode === escolhido.code || m.sectorCodes.includes(escolhido.code)));
  const geralDoMenu = escolhido
    ? itensDoGeralNoOlho({
        ligado: (code) => ligados.has(code),
        quadros: (() => {
          const troca = trocas.find((t) => t.tela === "espacos");
          return troca && doSetorLigado(troca.modulo) ? rotuloDoModulo(troca.modulo) : "Quadro de tarefas";
        })(),
        chamadosNoGeral: !!helpdesk?.enabled && !chamadosDescem,
      })
    : [];

  const doEscolhido = escolhido ? modulosDo(escolhido.code) : [];
  const ligadosDoEscolhido = doEscolhido.filter((m) => m.enabled).length;

  // Telas em manutenção (13/11/2026): no alto, todas as do escritório, para a
  // Tech achar sem procurar setor por setor; na linha do módulo, o selo e os
  // botões. Só as ligadas — desligada, a tela já não abre para ninguém. As em
  // teste (04/12/2026, FUN-1038) entram enquanto o teste vale: passado o "Em
  // teste até", a tela volta ao normal sozinha.
  const agora = new Date();
  const valendo = manutencao.telas.filter((t) => modoQueVale(t, agora) !== null);
  const emManutencao = new Map(valendo.map((t) => [t.moduleCode, t]));
  const manutencaoAgora = valendo.flatMap((t) => {
    const modulo = modulos.find((m) => m.code === t.moduleCode && m.enabled);
    return modulo ? [{ modulo, aviso: t }] : [];
  });
  const gravada = (t: TelaEmManutencao | undefined) =>
    t ? { modo: t.modo, motivo: t.motivo, previsao: t.previsao ? toSaoPauloDateTimeLocal(t.previsao) : "" } : null;
  const resumoDaManutencao = (t: TelaEmManutencao) =>
    t.modo === "teste"
      ? `Em teste desde ${quandoNoAviso(t.desde, agora)}, por ${t.porNome}${t.previsao ? ` · até ${diaDoTesteAte(t.previsao, agora)}` : ""}`
      : `Desde ${quandoNoAviso(t.desde, agora)}, por ${t.porNome}${t.previsao ? ` · volta ${quandoNoAviso(t.previsao, agora)}` : ""}`;
  // O selo da tela: "Em manutenção" (atenção) ou "Em teste" (o roxo de teste,
  // com o frasco do menu) e, com data, o "até 15/12" ao lado.
  const seloDaManutencao = (t: TelaEmManutencao) =>
    t.modo === "teste" ? (
      <>
        <Selo tom="teste" className="gap-1">
          <FlaskConical aria-hidden className="size-3" />
          Em teste
        </Selo>
        {t.previsao && <span className="text-fs-1 font-normal text-fg-muted">até {diaDoTesteAte(t.previsao, agora)}</span>}
      </>
    ) : (
      <Selo tom="atencao">Em manutenção</Selo>
    );

  return (
    <PageContainer>
      <PageHeader
        title="Setores e módulos"
        action={
          <Button href={`${aqui}${escolhido ? "&" : "?"}novo=1`} scroll={false}>
            <Plus size={14} /> Novo setor
          </Button>
        }
      />

      {manutencaoAgora.length > 0 && (
        <Card as="section" aria-labelledby="telas-em-manutencao" className="mb-6 overflow-hidden border-warning/30">
          <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4 pb-3">
            <h2 id="telas-em-manutencao" className="text-card-title font-semibold text-fg">
              Telas em manutenção
            </h2>
          </div>
          <div className="divide-y divide-border border-t border-border">
            {manutencaoAgora.map(({ modulo, aviso }) => (
              <div key={modulo.code} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-fs-3 font-medium text-fg">
                    <span>
                      {modulo.label} <span className="font-normal text-fg-muted">· {rotuloDo(modulo.sectorCode)}</span>
                    </span>
                    {aviso.modo === "teste" && seloDaManutencao(aviso)}
                  </p>
                  <p className="text-fs-1 text-fg-muted">{resumoDaManutencao(aviso)}</p>
                  {aviso.motivo && <p className="mt-0.5 text-fs-1 text-fg-secondary break-words">{aviso.motivo}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <ManutencaoDaTela
                    nome={modulo.label}
                    gravada={gravada(aviso)}
                    disponivel={manutencao.disponivel}
                    colocar={colocarEmManutencao.bind(null, modulo.code)}
                    liberar={tirarDaManutencao.bind(null, modulo.code)}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* A lista de setores fica no lugar (04/12/2026, BUG-1043): era `sticky`
          e, ao abrir "Ordem no menu" ou as outras seções, a página passava a
          rolar e a lista descia junto — o Kauan via a lista "expandir". */}
      <div className="grid grid-cols-1 lg:grid-cols-[17rem_minmax(0,1fr)] gap-6 items-start">
        <Card as="section" aria-label="Setores" className="overflow-hidden">
          <nav className="divide-y divide-border">
            {sectors.map((s) => (
              <LinhaDoSetor
                key={s.id}
                href={enderecoDo(s.code)}
                nome={s.label}
                codigo={s.code}
                icone={s.icon}
                cor={s.color}
                ativo={s.active}
                atual={s.id === escolhido?.id}
                modulosLigados={modulosDo(s.code).filter((m) => m.enabled).length}
                pessoas={quantasPessoas.get(s.code) ?? 0}
              />
            ))}
          </nav>
        </Card>

        {escolhido && (
          <div className="min-w-0 space-y-4">
            <Card className="flex flex-wrap items-center gap-x-4 gap-y-3 p-5">
              <SimboloDoSetor setor={escolhido} cor={escolhido.color} tamanho="lg" />
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-section font-semibold text-fg leading-tight">{escolhido.label}</h2>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-fs-2 text-fg-muted">
                  <StatusDot
                    color={escolhido.active ? "var(--c41-success)" : "var(--c41-fg-muted)"}
                    label={escolhido.active ? "Ativo" : "Inativo"}
                  />
                  <span>
                    {ligadosDoEscolhido} {ligadosDoEscolhido === 1 ? "módulo ligado" : "módulos ligados"} · {pessoas.length}{" "}
                    {pessoas.length === 1 ? "pessoa" : "pessoas"}
                  </span>
                </p>
              </div>
              {/* As pessoas no cabeçalho (tema 12A): eram um bloco no pé da página.
                  Desde 08/12/2026 (FUN-1193), cada foto abre o cartão de perfil
                  da pessoa, e o círculo do fim ("+N", ou o ícone de pessoas)
                  leva a Usuários, onde se muda quem é do setor. */}
              {pessoas.length > 0 && (
                <div className="flex shrink-0 items-center -space-x-1.5">
                  {pessoas.slice(0, AVATARES_NO_CABECALHO).map((p) => (
                    <CartaoDaPessoa key={p.id} usuarioId={p.id} nome={p.name} className="relative rounded-full hover:z-10 focus-visible:z-10">
                      <AvatarImage src={p.photoUrl} name={p.name} size={28} />
                    </CartaoDaPessoa>
                  ))}
                  <Link
                    href="/admin/usuarios"
                    data-dica={pessoas.map((p) => p.name).join(", ")}
                    className="relative inline-flex size-7 items-center justify-center rounded-full border-2 border-surface bg-surface-2 text-micro font-semibold tabular-nums text-fg-secondary hover:bg-surface-hover focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  >
                    <span className="sr-only">
                      Pessoas de {escolhido.label}: {pessoas.map((p) => p.name).join(", ")}. Abrir Usuários
                    </span>
                    <span aria-hidden>
                      {pessoas.length > AVATARES_NO_CABECALHO ? `+${pessoas.length - AVATARES_NO_CABECALHO}` : <Users size={13} />}
                    </span>
                  </Link>
                </div>
              )}
              <Button href={`${aqui}&editar=${escolhido.id}`} scroll={false} variant="secondary" size="sm">
                <Pencil size={13} /> Editar setor
              </Button>
            </Card>

            <AbasDeLink
              aria-label={`Configuração de ${escolhido.label}`}
              ativa={aba}
              className="mb-0"
              abas={[
                {
                  chave: "modulos",
                  rotulo: "Módulos",
                  href: enderecoDo(escolhido.code, "modulos"),
                  icone: <LayoutGrid />,
                  contagem: ligadosDoEscolhido,
                  dica: "Módulos ligados no setor",
                },
                { chave: "menu", rotulo: "Menu", href: enderecoDo(escolhido.code, "menu"), icone: <PanelLeft /> },
                { chave: "regras", rotulo: "Regras", href: enderecoDo(escolhido.code, "regras"), icone: <SlidersHorizontal /> },
                { chave: "agenda", rotulo: "Agenda e Meu dia", href: enderecoDo(escolhido.code, "agenda"), icone: <CalendarDays /> },
              ]}
            />

            {aba === "modulos" && (
            <Card as="section" aria-labelledby="modulos-do-setor" className="overflow-hidden">
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-4 pb-3">
                <h2 id="modulos-do-setor" className="text-card-title font-semibold text-fg">
                  Módulos
                </h2>
                <p className="text-fs-2 text-fg-muted">
                  {doEscolhido.length === 0 ? "nenhum" : `${ligadosDoEscolhido} de ${doEscolhido.length} ligados`}
                </p>
              </div>
              {doEscolhido.length === 0 ? (
                <div className="border-t border-border">
                  <EmptyState
                    icon={<LayoutGrid />}
                    title="Nenhum módulo neste setor"
                    description="Use “Mover” ou “Compartilhar” no setor que opera o módulo."
                  />
                </div>
              ) : (
                <div className="divide-y divide-border border-t border-border">
                  {doEscolhido.map((m) => (
                    <div key={m.code} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3">
                      {/* Uma linha só (02/12/2026, melhoria-944): a descrição do catálogo,
                          repetida em toda linha, foi para a dica do nome; a origem e a
                          manutenção viraram selos, com o detalhe na dica. O "Também em"
                          saiu: o botão "Compartilhado com N" já diz. */}
                      <div className="min-w-0 flex-1 basis-64">
                        <p className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-fs-3 font-medium ${m.enabled ? "text-fg" : "text-fg-muted"}`}>
                          <span data-dica={m.description}>{m.label}</span>
                          {m.enabled && emManutencao.has(m.code) && (
                            <span data-dica={resumoDaManutencao(emManutencao.get(m.code)!)} className="inline-flex items-center gap-1.5">
                              {seloDaManutencao(emManutencao.get(m.code)!)}
                            </span>
                          )}
                          {m.sectorCode !== escolhido?.code ? (
                            <span data-dica={`Compartilhado por ${rotuloDo(m.sectorCode)}: liga, desliga e move lá`}>
                              <Badge variant="neutral">De {rotuloDo(m.sectorCode)}</Badge>
                            </span>
                          ) : (
                            m.sectorCode !== m.catalogSectorCode && (
                              <span data-dica={`Movido de ${rotuloDo(m.catalogSectorCode)}`}>
                                <Badge variant="neutral">Veio de {rotuloDo(m.catalogSectorCode)}</Badge>
                              </span>
                            )
                          )}
                          {/* A tela nova ainda só na Tech (09/12/2026, FUN-1169): ninguém
                              de fora da Tech a vê até ela ser ligada a outro setor. */}
                          {aindaSoNaTech(m.code, m.sectorCodes) && (
                            <span
                              data-dica={`Tela nova, escondida de quem não é da Tech. Para liberar, use “Compartilhar” ou “Mover para…”${m.setorDeDestino ? ` com ${rotuloDo(m.setorDeDestino)}` : ""}.`}
                            >
                              <Selo tom="marca">Só na Tech</Selo>
                            </span>
                          )}
                        </p>
                      </div>
                      {/* Quebra no celular (pente fino de 05/12/2026, BUG-1078): com
                          Compartilhar e Mover, a fileira passava da borda do cartão
                          e o rótulo do interruptor saía cortado ("Ina"). */}
                      <div className="flex max-w-full flex-wrap items-center gap-2">
                        {/* As telas do menu Geral (Solicitações, Arquivos, Chamados) já são de todos. */}
                        {!m.fixedSector && !MODULOS_DO_MENU_GERAL.has(m.code) && !MODULOS_NAS_SOLICITACOES.has(m.code) && (
                          <TambemEmSetores
                            nome={m.label}
                            setores={ativos
                              .filter((s) => s.code !== m.sectorCode)
                              .map((s) => ({ value: s.code, label: s.label, cor: s.color, ligado: m.sectorCodes.includes(s.code) }))}
                            disponivel={setoresLigados.disponivel}
                            action={ligarModuloAoSetor.bind(null, m.code)}
                            salario={
                              TELAS_COM_SALARIO.has(m.code)
                                ? { veem: veemSalario.get(m.code) ?? [], action: alternarSalarioDoSetor.bind(null, m.code) }
                                : undefined
                            }
                          />
                        )}
                        {m.sectorCode === escolhido?.code && !m.fixedSector && (
                          <MoverModuloPara
                            nome={m.label}
                            destinos={ativos
                              .filter((s) => s.code !== m.sectorCode)
                              .map((s) => ({ value: s.code, label: s.label, cor: s.color }))}
                            action={transferirModulo.bind(null, m.code)}
                          />
                        )}
                        {/* Manutenção em toda linha, sempre no mesmo lugar, junto do
                            interruptor (02/12/2026, melhoria-944): toda tela tem, e vale
                            para o escritório todo — também no setor que só usa o módulo.
                            Desligada, fica apagada. */}
                        <ManutencaoDaTela
                          nome={m.label}
                          gravada={m.enabled ? gravada(emManutencao.get(m.code)) : null}
                          disponivel={manutencao.disponivel}
                          desligada={!m.enabled}
                          colocar={colocarEmManutencao.bind(null, m.code)}
                          liberar={tirarDaManutencao.bind(null, m.code)}
                        />
                        {m.sectorCode === escolhido?.code ? (
                          <ToggleModuleButton action={alternarModulo.bind(null, m.code, !m.enabled)} enabled={m.enabled} nome={m.label} />
                        ) : (
                          // A largura do interruptor (w-24): a chave fica na mesma coluna das outras linhas.
                          <span aria-hidden className="w-24" />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            )}

            {/* Regras (04/12/2026, MEL-1063): na aba desde 07/12 (tema 12A),
                em linhas curtas com ícone. Chave por setor, para começar do
                zero a cada setor. */}
            {aba === "regras" && (
              <RegrasDoSetor
                key={`regras-${escolhido.code}`}
                setor={escolhido.label}
                trocas={trocas.map((t) => ({ ...t, rotuloDoModulo: rotuloDoModulo(t.modulo) }))}
                modulos={modulos
                  .filter((m) => m.enabled && m.sectorCodes.includes(escolhido.code) && !MODULOS_DO_MENU_GERAL.has(m.code) && !MODULOS_SPED.has(m.code))
                  .map((m) => ({ code: m.code, label: m.label }))}
                personalizado={Object.keys(trocasGravadas).length > 0}
                focoDisponivel={setoresDoFoco().has(escolhido.code)}
                focoLigado={escolhido.companyFocus !== false}
                podeEditar={podeConfigurarMenuGeral(ctx)}
                definirTroca={definirTrocaDoSetor.bind(null, escolhido.id)}
                voltarAoPadrao={voltarTrocasAoPadrao.bind(null, escolhido.id)}
                alternarFoco={alternarEmpresaPorVez.bind(null, escolhido.id)}
                empresasDoRh={lerEmpresasDoRh(escolhido.hrCompanies)}
                empresasDoEscritorio={empresasDoRh.doEscritorio}
                empresasParaMarcar={empresasDoRh.paraMarcar}
                definirEmpresasDoRh={definirEmpresasDoRh.bind(null, escolhido.id)}
                marcarEmpresa={marcarEmpresaDoEscritorio}
              />
            )}

            {/* A aba Menu (tema 12A): a "Ordem no menu" é o seletor único do
                ponto 4 (só o Super Admin ordena; é o único lugar desde
                02/12/2026, melhoria-944) e, embaixo, onde cada tela do Geral
                aparece. As chaves levam o nome do bloco e o setor (04/12/2026,
                bug-1023): trocar de setor começa do zero. */}
            {aba === "menu" && (
              <>
                {ordemDoMenu && (
                  <OrganizarMenu
                    key={`menu-${escolhido.code}`}
                    setor={escolhido.label}
                    codigoDoSetor={escolhido.code}
                    telas={telasDoMenu}
                    geral={geralDoMenu}
                    ordemInicial={ordemDoMenu.ordem}
                    personalizada={ordemDoMenu.personalizada}
                    disponivel={ordemDoMenu.disponivel}
                    salvar={salvarOrdemDoMenu.bind(null, escolhido.id)}
                    restaurar={restaurarOrdemDoMenu.bind(null, escolhido.id)}
                  />
                )}
                <TelasDoMenuGeral
                  key={`geral-${escolhido.code}`}
                  setor={escolhido.label}
                  telas={telasDoGeral}
                  personalizado={
                    preferenciasDoSetor.ocultas.length + preferenciasDoSetor.visiveis.length + preferenciasDoSetor.noSetor.length + preferenciasDoSetor.noGeral.length > 0
                  }
                  disponivel={ocultasDoGeral.disponivel}
                  podeEditar={podeConfigurarMenuGeral(ctx)}
                  definirLugar={definirLugarDaTelaDoGeral.bind(null, escolhido.id)}
                  restaurar={restaurarMenuGeral.bind(null, escolhido.id)}
                />
              </>
            )}

            {/* Agenda e Meu dia em duas colunas (tema 12A): à esquerda, a
                Agenda do setor (10/11/2026, o mesmo formulário do coordenador;
                o que ela decide está no artigo de ajuda, melhoria-707); à
                direita, o Horário da Agenda, que vale para todo o escritório
                (02/12/2026, MEL-944, veio da tela Empresa). O `id` é o destino
                do item do menu das configurações (`?aba=agenda#horario-da-agenda`).
                `items-start`: uma coluna não estica a outra. */}
            {aba === "agenda" && (
              <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
                <Card as="section" aria-labelledby="agenda-do-setor" className="space-y-4 p-5">
                  <h2 id="agenda-do-setor" className="text-card-title font-semibold text-fg">
                    Agenda de {escolhido.label}
                  </h2>
                  <AgendaDoSetorForm
                    key={escolhido.code}
                    setores={agendaDosSetoresNaTela([escolhido], agendas.porSetor)}
                    fontes={fontesDaAgenda}
                    disponivel={agendas.disponivel}
                    salvar={salvarAgendaDoSetor}
                    restaurar={restaurarAgendaDoSetor}
                  />
                </Card>
                <Card as="section" id="horario-da-agenda" aria-labelledby="horario-da-agenda-titulo" className="scroll-mt-6 space-y-4 p-5">
                  <h2 id="horario-da-agenda-titulo" className="flex items-center gap-1.5 text-card-title font-semibold text-fg">
                    Horário da Agenda · todo o escritório
                    <AjudaDoCampo
                      rotulo="Horário da Agenda"
                      texto="As horas que a grade de dia e de semana da Agenda mostra, em todos os setores. Cada pessoa pode trocar pelo seu em Sua conta."
                    />
                  </h2>
                  <ExpedienteForm action={salvarExpedienteDoEscritorio} valor={expediente ?? EXPEDIENTE_PADRAO} />
                </Card>
              </div>
            )}
          </div>
        )}
      </div>

      {novo === "1" && (
        <JanelaDeCadastro titulo="Novo setor" voltarPara={aqui}>
          <SetorForm action={criarSetor} cancelHref={aqui} />
        </JanelaDeCadastro>
      )}
      {emEdicao && (
        <JanelaDeCadastro titulo="Editar setor" voltarPara={aqui}>
          <SetorForm
            key={emEdicao.id}
            action={atualizarSetor}
            cancelHref={aqui}
            defaultValues={{
              id: emEdicao.id,
              code: emEdicao.code,
              label: emEdicao.label,
              color: emEdicao.color,
              icon: emEdicao.icon,
              active: emEdicao.active,
              order: emEdicao.order,
            }}
          />
        </JanelaDeCadastro>
      )}
    </PageContainer>
  );
}
