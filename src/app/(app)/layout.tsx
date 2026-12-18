import { cookies } from "next/headers";
import { AppShell } from "@/components/shell/AppShell";
import { COOKIE_DO_MENU_LATERAL, menuRecolhidoDoCookie } from "@/lib/menuLateral";
import { SessionKeeper } from "@/components/shell/SessionKeeper";
import { MeetingAlertOverlay } from "@/components/shell/MeetingAlertOverlay";
import { AvisoDeVersaoNova } from "@/components/shell/AvisoDeVersaoNova";
import { TutorialDaEquipe } from "@/components/tutorial/TutorialDaEquipe";
import { DicaFlutuante } from "@/components/shared/DicaFlutuante";
import { ProvedorDoCartaoDePerfil } from "@/components/shared/ProvedorDoCartaoDePerfil";
import { ToastProvider } from "@/components/ui/Toast";
import { getSectorMaps } from "@/lib/sectors";
import { ROLE_LABELS } from "@/lib/roles";
import { getAuthContext, isFullAccess, isFullWrite, canViewSector } from "@/lib/auth/context";
import { eDiretoria } from "@/lib/auth/papeis";
import { codigosDeTelasFixadas } from "@/lib/telasFixadas-data";
import { telasFixadasVisiveis } from "@/lib/telasFixadas";
import { getPrisma } from "@/lib/prisma";
import { contarNaoLidasVisiveis, tiposOcultos } from "@/lib/notificacoes/consultas";
import { getSectorsWithEnabledModules, getTenantModuleStates } from "@/lib/modules";
import { sequenciaDaPessoa } from "@/lib/academia/servidor";
import { getModuleRoute, MODULOS_DE_TODA_A_EQUIPE, MODULOS_DO_APOIO, MODULOS_FORA_DO_MENU } from "@/lib/module-catalog";
import { TELAS_DO_GERAL, desceAoSetorPorPadrao, lerPreferenciasDoMenuGeral, semTelasDoGeralOcultas, telasNoSetor } from "@/lib/menuGeral";
import { lerOcultasDoGeral, telasDoGeralDaPessoa } from "@/lib/menuGeralDb";
import { trocasDoSetor } from "@/lib/setores/regrasDoSetor";
import { lerTrocasDoSetor } from "@/lib/setores/regrasDoSetorDb";
import { baseDomain, hostSuffix, setoresDoSeletor } from "@/lib/auth/activeSector";
import { getAccessibleTenantIds } from "@/lib/auth/tenantAccess";
import { escritoriosDaTroca } from "@/lib/auth/trocaDeEscritorio";
import { ChatDeIA } from "@/components/shell/ChatDeIA";
import { agentesDoChat } from "@/lib/ia/chat/agentes";
import { modulosQueAPessoaAbre, paresDoInterrogacao } from "@/lib/ajuda/acesso";
import { configDoHelpdesk } from "@/lib/chamados/contexto";
import { contarChamadosDoMenu, temAcessoAoModulo } from "@/lib/chamados/consultas";
import { contextoDaTela } from "@/lib/atendimento/contexto";
import { contarParaMenu } from "@/lib/atendimento/consultas";
import { comAtalhosDaPlataforma, telasDoMenuDoSetor } from "@/lib/telasDoMenuDoSetor";
import { lerOrdemDoMenuDoSetor } from "@/lib/menuDoSetorDb";
import { aparenciaDoEscritorio } from "@/lib/aparencia/leitura";
import { EstiloDaAparencia, EstiloDaPaleta } from "@/components/aparencia/EstiloDaAparencia";
import { lerEmpresaEmFoco, podeUsarOFoco } from "@/lib/empresas/focoServidor";
import { estadoDoOmieDaEmpresa } from "@/lib/integracoes/omie/estadoDaLeituraServidor";
import { alcanceDoFoco, rotuloDaEmpresaNaFaixa } from "@/lib/empresas/foco";
import { FaixaDoFoco, ProvedorDoFoco } from "@/components/empresas/FaixaDoFoco";
import { contarNovasDaEquipe } from "@/lib/solicitacoes/consultas";
import { setoresDaFila } from "@/lib/solicitacoes/acesso";
import { podeAssistir } from "@/lib/robo/assistenciaServidor";
import { ChamadaDoRobo } from "@/components/robo/ChamadaDoRobo";
import { ProvedorDaManutencao } from "@/components/shell/TelasEmManutencao";
import { FaixaDaTelaEmTeste } from "@/components/shell/FaixaDaTelaEmTeste";
import { lerTelasEmManutencao } from "@/lib/manutencao/leitura";
import { modoQueVale } from "@/lib/manutencao/regras";
import { semTelasEscondidas, telasEscondidasDaPessoa } from "@/lib/telasEscondidas";
import { contarAvisosPendentes } from "@/lib/societario/avisos";
import { telasDoContabilNaBusca } from "@/lib/contabil/menu";

export default async function AppLayout({
  children,
  modal,
}: {
  children: React.ReactNode;
  modal: React.ReactNode;
}) {
  const ctx = await getAuthContext();
  const { role, sectors, tenantId } = ctx;
  const isAdmin = isFullWrite(role);
  const canManageFields = isAdmin || (role === "SECTOR_ADMIN" && sectors.length > 0);
  const canOpenAdmin = isAdmin || canManageFields;
  // As leituras que não dependem umas das outras saem juntas (05/11/2026): o
  // layout ia ao banco umas 12 vezes em fila, em toda página. O estado dos
  // módulos é lido uma vez por requisição (`cache()` em `@/lib/modules`), por
  // mais que layout, página e gates o peçam.
  const prisma = getPrisma();
  // Só o contador do sino: a lista é buscada quando o sino abre (02/10/2026) —
  // vinda daqui, ela envelhecia, porque o layout não re-renderiza ao navegar.
  // Sem as arquivadas e os tipos ocultos (05/10/2026). Falha aqui não derruba
  // o app inteiro (deploy antes da migration, por exemplo): o sino fica sem número.
  const dono = { tenantId, userId: ctx.userId };
  // A empresa em foco (BPO, uma empresa por vez — 21/10/2026): a faixa do
  // topo, nas telas que seguem o foco. Sem o cookie, nem consulta o banco;
  // erro aqui não derruba o app — a tela confere de novo (`ConferirFoco`) e a
  // trava das ações lê o foco por conta própria.
  const focoLido = lerEmpresaEmFoco(ctx).catch((err) => {
    console.error("[layout] empresa em foco", err);
    return null;
  });
  const [
    { labels: sectorLabels, colors: sectorColors, options: sectorOptions, icones: sectorIcons },
    moduleStates,
    sectorsWithModules,
    helpdeskConfig,
    codigosFixados,
    agentesDoChatDeIA,
    unreadCount,
    me,
    accessibleTenants,
    { aparencia },
    foco,
    omieDoFoco,
    podeFocar,
    manutencao,
    chamadaDoRobo,
  ] = await Promise.all([
    getSectorMaps(tenantId),
    getTenantModuleStates(tenantId),
    getSectorsWithEnabledModules(tenantId),
    configDoHelpdesk(tenantId),
    codigosDeTelasFixadas(ctx.userId, tenantId),
    // O chat de IA do canto da tela: a lista vazia (fora do piloto, nenhum
    // agente ligado, sem chave) é o que esconde o botão. Falha aqui não pode
    // derrubar o app — sem chat é o estado seguro.
    agentesDoChat(ctx).catch((err) => {
      console.error("[chat-ia] agentes do chat", err);
      return [];
    }),
    ctx.userId
      ? tiposOcultos(dono)
          .then((ocultos) => contarNaoLidasVisiveis(dono, ocultos))
          .catch((err) => {
            console.error("[layout] contador do sino", err);
            return 0;
          })
      : Promise.resolve(0),
    ctx.userId
      ? prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true, photoUrl: true, accentColor: true } })
      : Promise.resolve(null),
    // A janela de troca lista os escritórios pela MESMA regra que o token usa
    // para autorizar a troca (`escritoriosAcessiveis`, via
    // getAccessibleTenantIds): SUPER_ADMIN vê o de origem e os concedidos; os
    // demais papéis, só o atual — o nome real no cabeçalho, sem troca.
    getAccessibleTenantIds(ctx.userId, role, ctx.homeTenantId).then((acessiveis) =>
      prisma.tenant.findMany({
        where: { id: { in: escritoriosDaTroca(acessiveis, tenantId) } },
        select: { id: true, name: true, logoUrl: true },
        orderBy: { name: "asc" },
      })
    ),
    // A aparência do escritório (21/10/2026): as cores dos grupos de telas, e a
    // cor principal só se ele ligou "Usar também no Connect da equipe".
    aparenciaDoEscritorio(tenantId),
    focoLido,
    // O estado do Omie da empresa em foco (06/12/2026, MEL-1150): de quando é
    // o dado das telas do BPO, na faixa. Sem foco, nem consulta; erro aqui só
    // tira o estado da faixa.
    focoLido.then((f) =>
      f
        ? estadoDoOmieDaEmpresa(tenantId, f.companyId)
            .then((estado) => ({ estado, consultadoEm: new Date().toISOString() }))
            .catch((err) => {
            console.error("[layout] estado do Omie da empresa em foco", err);
            return null;
          })
        : null
    ),
    // Quem pode usar o foco vê a faixa, mesmo sem empresa (05/11/2026).
    podeUsarOFoco(ctx).catch((err) => {
      console.error("[layout] pode usar o foco", err);
      return false;
    }),
    // As telas em manutenção (13/11/2026): o selo no menu e a faixa de quem
    // passa. Não derruba o app — sem a tabela, nenhuma tela está em manutenção.
    lerTelasEmManutencao(tenantId),
    // A janela do captcha do robô (09/11/2026) só monta para quem passa no
    // portão da tela do robô: quem não pode resolver nem pergunta ao servidor.
    ctx.userId
      ? podeAssistir(ctx).catch((err) => {
          console.error("[layout] janela do captcha do robô", err);
          return false;
        })
      : Promise.resolve(false),
  ]);
  const visibleSectors = setoresDoSeletor({
    userSectors: sectors,
    isFullAccess: isFullAccess(role),
    visitante: tenantId !== ctx.homeTenantId,
    setoresDoEscritorio: sectorOptions.map((o) => o.value),
  })
    .filter((s) => sectorsWithModules.has(s))
    .map((s) => ({ code: s, label: sectorLabels[s] ?? s, color: sectorColors[s] ?? "#586577", icon: sectorIcons[s] ?? null }));

  // Setor ativo (subworkspace). Resolvido em getAuthContext a partir do host e
  // do cookie; aqui só se completa com label e cor do cadastro do tenant.
  //
  // Um código que não existe neste tenant cai em "Todos" — o proxy não tem como
  // conferir existência sem ir ao banco, e conferir aqui é de graça porque os
  // setores já foram carregados.
  const activeSector =
    ctx.activeSector && sectorLabels[ctx.activeSector]
      ? {
          code: ctx.activeSector,
          label: sectorLabels[ctx.activeSector]!,
          color: sectorColors[ctx.activeSector] ?? "#586577",
          icon: sectorIcons[ctx.activeSector] ?? null,
        }
      : null;

  // Pelo estado do tenant, e não pelo catálogo: um módulo transferido (o DRE no
  // Financeiro) aparece no setor que o opera, não no de origem. Uma tela ligada
  // a mais de um setor (21/10/2026) aparece no menu de cada um, com o mesmo
  // endereço; na busca e nas fixadas, uma vez só, com o nome do setor dono.
  //
  // Carregado sempre, e não só com setor ativo: o Ctrl+K busca tela de qualquer
  // setor que a pessoa enxerga, e as fixadas também atravessam setor.
  //
  // O Geral por setor (14/10/2026): as telas do Geral escondidas para o setor
  // escolhido — ou, em "Todos os setores", para todos os setores da pessoa —
  // saem do menu, do Ctrl+K e das fixadas. Pelo setor que a lateral mostra (um
  // código que não existe aqui cai em "Todos", como acima). Só visibilidade:
  // o endereço da tela continua abrindo.
  // Documentos fiscais sai do menu só onde a prévia do SPED abre (o banco
  // fiscal local): ali o caminho é o Acervo. Em produção a prévia mostra
  // "Processamento fiscal indisponível", e sem esta exceção a tela ficava sem
  // entrada nenhuma (21/10/2026).
  // Conversas (a Avaliação dos atendentes) nasce ligado, mas avalia as
  // conversas do Atendimento: sem o módulo Atendimento ligado, sai do menu, do
  // Ctrl+K e das fixadas (02/12/2026, MIG-967; antes a régua era a conexão do
  // Chatwoot, MEL-945). Só visibilidade — o módulo segue ligado.
  // A fila das solicitações do portal mora no menu Geral (ver MODULOS_DO_MENU_GERAL).
  const solicitacoesLigadas = moduleStates.some((m) => m.code === "portal_solicitacoes" && m.enabled);
  // As solicitações novas (21/10/2026): o número do item Solicitações do menu.
  // O número dos Chamados (05/11/2026): o que pede ação de quem olha — ver `contarChamadosDoMenu`.
  // O Atendimento (10/11/2026): a aba é de todos com o módulo ligado; o número
  // é o que espera alguém agir (ver `contarParaMenu`).
  const atendimentoLigado = moduleStates.some((m) => m.code === "atendimento" && m.enabled);
  // A Academia (10/11/2026): de toda a equipe, inclusive o Somente leitura. O
  // chapéu de formatura do topo só aparece com o módulo ligado.
  const academiaLigada = moduleStates.some((m) => m.code === "academia" && m.enabled);
  // As telas escondidas de quem não testa (09/12/2026, FUN-1169): a tela em
  // Bloqueio e a tela nova ainda só na Tech saem do menu, da busca, das
  // fixadas e do Geral de quem não é da Tech nem Super Admin. O endereço da
  // tela em Bloqueio continua mostrando o aviso (o proxy); o da tela nova, o
  // "não encontrada" da porta da tela. Regra em src/lib/telasEscondidas.ts.
  const agora = new Date();
  const escondidas = telasEscondidasDaPessoa({ quem: ctx, estados: moduleStates, manutencoes: manutencao.telas, agora });
  const [telasDoGeralLidas, chamadosLigados, solicitacoesNovas, chamadosNovos, atendimentoNovos, academiaSequencia] = await Promise.all([
    telasDoGeralDaPessoa({ ...ctx, activeSector: activeSector?.code ?? null }),
    temAcessoAoModulo({ ctx, config: helpdeskConfig }),
    solicitacoesLigadas && ctx.userId
      ? contarNovasDaEquipe({ tenantId, setores: setoresDaFila(ctx), userId: ctx.userId }).catch((err) => {
          console.error("[layout] solicitações novas", err);
          return 0;
        })
      : Promise.resolve(0),
    contarChamadosDoMenu({ ctx, config: helpdeskConfig }).catch((err) => {
      console.error("[layout] chamados do menu", err);
      return 0;
    }),
    atendimentoLigado
      ? contextoDaTela()
          .then((c) => (c ? contarParaMenu(c) : 0))
          .catch((err) => {
            console.error("[layout] atendimento do menu", err);
            return 0;
          })
      : Promise.resolve(0),
    // A sequência do desafio do dia (Academia, Fase 2, 11/11/2026): a chama do
    // chapéu do topo. Uma leitura pelo índice e os feriados do escritório (a
    // sequência conta dias de trabalho, 7B); se falhar, o chapéu fica sem chama.
    academiaLigada && ctx.userId
      ? sequenciaDaPessoa({ tenantId, userId: ctx.userId })
          .then((s) => s.atual)
          .catch((err) => {
            console.error("[layout] sequência da Academia", err);
            return 0;
          })
      : Promise.resolve(0),
  ]);
  // As telas do Geral (Chamados, Solicitações, Atendimento, Arquivos) também
  // saem quando o módulo delas está escondido para a pessoa (FUN-1169).
  const telasDoGeral = telasDoGeralLidas.filter((t) => {
    const modulo = TELAS_DO_GERAL.find((d) => d.chave === t)?.modulo;
    return !modulo || !escondidas.has(modulo);
  });
  // As Conversas da Controladoria estão em MODULOS_FORA_DO_MENU desde
  // 04/12/2026 (MEL-1060): antes saíam do menu só com o Atendimento desligado.
  const semMenu: ReadonlySet<string> = MODULOS_FORA_DO_MENU;
  // O Apoio do Geral (05/11/2026): Senhas e Manuais para todo setor, cada um
  // com os seus — quem pode agir em algum setor vê (a tela decide qual). A
  // Diretoria (02/12/2026, FUN-962) lê os manuais e os fluxos, e não as senhas.
  const ligadoNoApoio = (code: string) => moduleStates.some((m) => m.code === code && m.enabled);
  const doApoio = (code: string) => ligadoNoApoio(code) && !escondidas.has(code) && (code !== "bpo_senhas" || !eDiretoria(ctx));
  // O Repositório de fluxos (10/11/2026) entra no mesmo grupo, com a mesma regra.
  // Cálculos do DP 2 esteve aqui de 18/11 a 02/12/2026 (melhoria-949): voltou
  // ao menu do DP 2, como tela do setor.
  const apoioLigado = {
    senhas: doApoio("bpo_senhas"),
    manuais: doApoio("bpo_manual"),
    fluxos: doApoio("bpo_fluxos"),
  };
  const telasNavegaveis = semTelasDoGeralOcultas(
    moduleStates
      .filter((m) => m.enabled && !semMenu.has(m.code) && !escondidas.has(m.code) && (m.code === "helpdesk" ? chamadosLigados : MODULOS_DE_TODA_A_EQUIPE.has(m.code) || m.code === "atendimento" ? true : (MODULOS_DO_APOIO as readonly string[]).includes(m.code) ? doApoio(m.code) : canViewSector(ctx, m.sectorCodes)))
      .map((m) => ({
        code: m.code,
        label: m.label,
        href: getModuleRoute(m.code) ?? `/setor/${m.sectorCode}/${m.code}`,
        setor: sectorLabels[m.sectorCode] ?? m.sectorCode,
      })),
    telasDoGeral,
  );
  const arquivosLigados = moduleStates.some((m) => m.code === "arquivos" && m.enabled);
  // As telas do Geral que descem para o bloco do setor escolhido (04/12/2026,
  // MEL-1062): o que o setor pôs "no setor" em Setores e módulos, e as que
  // descem por padrão — os Chamados no setor que os atende (a Tech, 26/10/2026)
  // e o Atendimento no da triagem (a Controladoria). O administrador pode
  // trazê-las de volta ao Geral. Só as que a pessoa vê no Geral: escondida
  // continua escondida.
  const preferenciasDoGeral = activeSector ? (await lerOcultasDoGeral(tenantId)).preferenciasPorSetor[activeSector.code] : undefined;
  const telasNoSetorAtivo = activeSector
    ? telasNoSetor(preferenciasDoGeral ?? lerPreferenciasDoMenuGeral(null), (t) =>
        desceAoSetorPorPadrao(t, activeSector.code, {
          chamados: helpdeskConfig.sectorCodes,
          atendimento: moduleStates.find((m) => m.code === "atendimento")?.sectorCodes ?? [],
        }),
      ).filter((t) =>
        telasDoGeral.includes(t),
      )
    : [];
  const chamadosNoSetor = chamadosLigados && telasNoSetorAtivo.includes("chamados");
  const geralNoSetor = new Set(
    telasNoSetorAtivo.flatMap((t) => {
      const modulo = TELAS_DO_GERAL.find((d) => d.chave === t)?.modulo;
      return modulo && (modulo !== "helpdesk" || chamadosNoSetor) ? [modulo] : [];
    }),
  );
  // As telas do setor, pela mesma regra da tela "Organizar menu" (`telasDoMenuDoSetor`),
  // e a ordem que o super admin escolheu para ele (05/11/2026).
  // Mais os atalhos de plataforma do setor (09/12/2026, FUN-1296): o Backup na Tech, só para o Super Admin.
  const activeSectorModules = activeSector
    ? comAtalhosDaPlataforma(
        semTelasEscondidas(telasDoMenuDoSetor(moduleStates, activeSector.code, { chamadosNoSetor, solicitacoesLigadas, semMenu, geralNoSetor }), escondidas),
        activeSector.code,
        role,
      )
    : [];
  // Os avisos da Junta pendentes (06/12/2026, MEL-1148): o número do item no
  // menu do Societário. Só com a tela no menu do setor aberto; uma contagem pelo índice.
  const avisosDaJuntaNovos = activeSectorModules.some((m) => m.code === "societario_avisos")
    ? await contarAvisosPendentes(tenantId).catch((err) => {
        console.error("[layout] avisos da Junta do menu", err);
        return 0;
      })
    : 0;
  // As regras do setor (04/12/2026, MEL-1063): a tela do Geral que abre uma do
  // setor no lugar — o Quadro de tarefas que é o Controle interno na Tech, o
  // Atendimento que é o WhatsApp no Recrutamento. Só com o módulo do setor no
  // menu dele (ligado): senão a tela de sempre volta.
  const trocasDoGeral = activeSector
    ? trocasDoSetor(activeSector.code, await lerTrocasDoSetor(tenantId, activeSector.code), (codigo) => activeSectorModules.some((m) => m.code === codigo)).map((t) => {
        const modulo = activeSectorModules.find((m) => m.code === t.modulo)!;
        return { tela: t.tela, code: modulo.code, label: modulo.label, href: modulo.href };
      })
    : [];
  const ordemDoMenu = activeSector ? (await lerOrdemDoMenuDoSetor(tenantId, activeSector.code)).ordem : undefined;
  // Fixadas: a ordem é a que a pessoa escolheu, e o filtro é o que ela pode
  // abrir agora — fixada de módulo desligado depois continua guardada, só não
  // aparece (ver `telasFixadasVisiveis`).
  const telasFixadas = telasFixadasVisiveis(codigosFixados, telasNavegaveis);
  // Só as telas ligadas: desligada, a tela já não aparece nem abre. Em teste
  // (04/12/2026, FUN-1038), só enquanto vale: passado o "Em teste até", a
  // faixa e o frasco saem sozinhos.
  const telasEmManutencao = manutencao.telas.flatMap((t) => {
    const modulo = moduleStates.find((m) => m.code === t.moduleCode && m.enabled);
    const modo = modoQueVale(t, agora);
    return modulo && modo ? [{ code: modulo.code, setor: modulo.sectorCode, modo, nome: modulo.label, motivo: modo === "teste" ? t.motivo : null }] : [];
  });

  return (
    <ToastProvider>
      {/* As cores dos grupos valem também aqui (21/10/2026): cada tela leva a
          do grupo dela (ver `grupoDaTelaDaEquipe`). A cor principal do
          escritório, só com "Usar também no Connect da equipe". */}
      <EstiloDaAparencia aparencia={aparencia.noConnect ? aparencia : { ...aparencia, corPrincipal: null }} />
      {/* A paleta da pessoa (30/10/2026), por cima da cor do escritório. */}
      <EstiloDaPaleta cor={me?.accentColor ?? null} />
      {/* A faixa é o único lugar de escolher a empresa (05/11/2026): aparece
          para quem pode usar o foco, com ou sem empresa escolhida, e o
          provedor envolve o casco para o vazio de uma tela abrir a janela dela. */}
      <ProvedorDoFoco companyId={foco?.companyId ?? null} disponivel={podeFocar}>
      <ProvedorDaManutencao telas={telasEmManutencao}>
      {/* O cartão de perfil (08/12/2026, FUN-1193): o nome e a foto dos
          colegas abrem o cartão só aqui, no app interno. */}
      <ProvedorDoCartaoDePerfil>
      <AppShell
        faixaDoFoco={
          podeFocar ? (
            <FaixaDoFoco escritorio={tenantId} foco={foco ? { companyId: foco.companyId, nome: foco.nome, logoUrl: foco.logoUrl, matrizId: foco.matrizId, alcance: alcanceDoFoco(foco), rotulo: rotuloDaEmpresaNaFaixa({ nome: foco.nome, codigo: foco.codigo, uf: foco.uf, matriz: foco.companyId === foco.matrizId }) } : null} omie={omieDoFoco} />
          ) : undefined
        }
        tenantId={tenantId}
        accessibleTenants={accessibleTenants}
        sectors={visibleSectors}
        activeSector={activeSector}
        activeSectorModules={activeSectorModules}
        telasNavegaveis={telasNavegaveis.flatMap((t) => (t.code === "contabil_sped" ? telasDoContabilNaBusca(t.setor) : [t]))}
        telasFixadas={telasFixadas}
        appDomain={baseDomain()}
        sectorHostSuffix={hostSuffix()}
        canOpenAdmin={canOpenAdmin}
        unreadCount={unreadCount}
        solicitacoesLigadas={solicitacoesLigadas}
        solicitacoesNovas={solicitacoesNovas}
        arquivosLigados={arquivosLigados}
        chamadosLigados={chamadosLigados && !chamadosNoSetor}
        chamadosNovos={chamadosLigados ? chamadosNovos : 0}
        atendimentoLigado={atendimentoLigado}
        atendimentoNovos={atendimentoNovos}
        avisosDaJuntaNovos={avisosDaJuntaNovos}
        apoioLigado={apoioLigado}
        academiaLigada={academiaLigada && !escondidas.has("academia")}
        academiaSequencia={academiaSequencia}
        ordemDoMenu={ordemDoMenu}
        telasDoGeral={telasDoGeral}
        telasNoSetor={telasNoSetorAtivo}
        trocasDoGeral={trocasDoGeral}
        profileName={me?.name ?? "Usuário"}
        profileRoleLabel={ROLE_LABELS[role as keyof typeof ROLE_LABELS] ?? role}
        profilePhotoUrl={me?.photoUrl ?? null}
        subscriptionReadOnly={ctx.subscriptionReadOnly}
        canSelfRegularizeSubscription={ctx.canSelfRegularizeSubscription}
        // O "?" só abre artigo que a pessoa lê; o resto vai para a central (BUG-1401).
        paresDeAjuda={paresDoInterrogacao(modulosQueAPessoaAbre({ quem: ctx, estados: moduleStates, chamados: chamadosLigados, escondidas }))}
        menuRecolhidoInicial={menuRecolhidoDoCookie((await cookies()).get(COOKIE_DO_MENU_LATERAL)?.value)}
      >
        <SessionKeeper />
        <TutorialDaEquipe />
        <MeetingAlertOverlay />
        {chamadaDoRobo && <ChamadaDoRobo />}
        <AvisoDeVersaoNova />
        <DicaFlutuante />
        {/* A faixa da tela em teste (04/12/2026, FUN-1038), no alto do conteúdo. */}
        <FaixaDaTelaEmTeste />
        {children}
        {modal}
        <ChatDeIA agentes={agentesDoChatDeIA} nome={me?.name ?? ""} />
      </AppShell>
      </ProvedorDoCartaoDePerfil>
      </ProvedorDaManutencao>
      </ProvedorDoFoco>
    </ToastProvider>
  );
}
