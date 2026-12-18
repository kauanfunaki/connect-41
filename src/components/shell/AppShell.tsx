"use client";

import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { NOME_DOS_ARQUIVOS } from "@/lib/drive/nome";
import { useSearchParams, usePathname } from "next/navigation";
import { ProvedorDaAtualizacao } from "@/components/shared/NavegacaoSemRecarregar";
import {
  BookOpen,
  ChevronRight,
  Home,
  ContactRound,
  ArrowRightLeft,
  CalendarDays,
  FolderOpen,
  Headset,
  Inbox,
  Settings,
  FolderKanban,
  CalendarCheck,
  ChevronDown,
  ChevronLeft,
  Menu,
  Pin,
  X,
  Building2,
  Contact,
} from "lucide-react";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { NotificationBell } from "@/components/shell/NotificationBell";
import { ProfileMenu } from "@/components/shell/ProfileMenu";
import { GlobalSearch } from "@/components/shell/GlobalSearch";
import {
  NavItem,
  SectorNavItem,
  ProvedorDaFaixa,
  TituloDoBloco,
  nomeNaFaixa,
} from "@/components/shell/NavLink";
import { ModuleIcon, Icone } from "@/components/shared/ModuleIcon";
import { RegistroDeTelasRecentes } from "@/components/shell/TelasRecentes";
import { slugDoGrupo, ICONE_DO_GRUPO, ORDEM_DO_SETOR_VENCE_AS_CORES, TELAS_DO_BPO_NAS_SOLICITACOES } from "@/lib/module-catalog";
import { trocasDoSetor } from "@/lib/setores/regrasDoSetor";
import { caminhoDoMenuAtivo, quadrosAtivo } from "@/lib/caminhoDoMenu";
import { GRUPO_DO_CLIENTE, NOME_DO_GRUPO_DO_CLIENTE, montarMenuDoSetor, ordemTemPosicao, pelaOrdem, telasDoBloco, telasVisiveis, type BlocoDoMenu, type EntradaDoMenu, type OrdemDoMenu } from "@/lib/menuDoSetor";
import { ItemComJanela } from "@/components/shell/ItemComJanela";
import type { TelaNavegavel } from "@/lib/buscaDeTelas";
import { trocarSetor } from "@/components/shell/contexto";
import {
  cookieDoMenuLateral,
  DURACAO_DA_TRANSICAO_MS,
  estadoDaLateral,
  LARGURA_DA_COLUNA,
  LARGURA_DA_FAIXA,
  SO_NA_COLUNA,
  SO_NA_GAVETA,
  TELA_GRANDE,
} from "@/lib/menuLateral";
import { AvatarImage } from "@/components/shared/AvatarImage";
import type { TelaDoPainel } from "@/components/shell/PainelDoItem";
import type { GrupoDoGeral } from "@/lib/organizarMenu";

/** Uma tela de dentro de um grupo do Geral (Apoio, Cadastros) — morava no organizador da lateral, que saiu em 02/12/2026. */
type ItemDentro = { chave: string; label: string; icon: React.ReactNode };
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { IconButton } from "@/components/ui/IconButton";
import { TrocaDeContexto } from "@/components/shell/TrocaDeContexto";
import { IconeDoSetor, SimboloDoSetor } from "@/components/shared/SimboloDoSetor";
import { chaveDoCaminho, type ParDeCaminho } from "@/lib/ajuda/caminho";
import { BotaoDeAjuda } from "@/components/shell/BotaoDeAjuda";
import { AcademiaNoTopo } from "@/components/academia/AcademiaNoTopo";
import { TODAS_AS_TELAS_DO_GERAL, type TelaDoGeral } from "@/lib/menuGeral";
import { menuDoFiscal, MODULOS_SPED, telaAtivaDoFiscal } from "@/lib/fiscal/menu-sped";
import { comRecorteDoContabil, menuDoContabil, telaAtivaDoContabil, telasDoContabil, GRUPO_LANCAMENTOS_DOMINIO, ICONE_DO_GRUPO_CONTABIL } from "@/lib/contabil/menu";
import { CAMINHO_DO_SPED } from "@/lib/fiscal/sped/etapas";
import { agruparPorCor, areaDoGrupoDeTelas, areaDoModulo, grupoDaTelaDaEquipe } from "@/lib/aparencia/gruposDaEquipe";
import { GRUPOS } from "@/lib/aparencia/cores";
import { useNumeroConferido } from "./useNumeroConferido";
import { contarSolicitacoesNovas } from "@/app/(app)/solicitacoes/actions";
import { contarChamadosDoMenuAction } from "@/app/(app)/chamados/contagem-actions";
import { contarAtendimentoDoMenuAction } from "@/app/(app)/atendimento/contagem-actions";
import { contarAvisosDaJuntaDoMenuAction } from "@/app/(app)/processos/avisos/contagem-actions";
import { PularParaOConteudo } from "@/components/shared/PularParaOConteudo";

type Tenant = { id: string; name: string; logoUrl: string | null };
type Sector = { code: string; label: string; color: string; icon?: string | null };
type SectorModule = { code: string; label: string; href: string };


/**
 * As telas que a pessoa fixou, logo acima das telas do setor.
 *
 * Fica nesta posição nos dois modos (dentro de um setor ou em "Todos os
 * setores"): é atalho para tela de setor, então mora colado nelas, sem empurrar
 * Início e Geral para baixo. Ninguém tem fixadas no começo — a seção só existe
 * depois que a pessoa fixa a primeira, no alfinete do cartão da tela.
 */
function TelasFixadas({ telas }: { telas: TelaNavegavel[] }) {
  if (telas.length === 0) return null;
  return (
    <>
      <TituloDoBloco nome="Fixadas">
        <p className="c41-rotulo flex items-center gap-1.5 px-2.5 pt-4 pb-1.5">
          <Pin size={11} className="flex-shrink-0" />
          Fixadas
        </p>
      </TituloDoBloco>
      {telas.map((t) => (
        <NavItem key={t.code} href={t.href} exact={t.href === "/sped-fiscal/motor"} icon={<ModuleIcon code={t.code} />} label={t.label} area={areaDoModulo(t.code) ?? "marca"} />
      ))}
    </>
  );
}

// A partir de lg a lateral é coluna fixa; abaixo, gaveta. No servidor vale
// "tela grande": a gaveta só fica inerte depois da hidratação, no celular.
function assinarTela(aviso: () => void) {
  const mq = window.matchMedia(TELA_GRANDE);
  mq.addEventListener("change", aviso);
  return () => mq.removeEventListener("change", aviso);
}
const lerTela = () => window.matchMedia(TELA_GRANDE).matches;
const lerTelaNoServidor = () => true;

type Props = {
  tenantId: string;
  accessibleTenants: Tenant[];
  sectors: Sector[];
  // Subworkspace: quando há setor ativo, a sidebar é a DELE — identidade no
  // topo e os módulos daquele setor. `null` = "Todos os setores", e aí o menu
  // é o de sempre (navegação global + lista de setores).
  //
  // Acrescentar um modo em vez de substituir a interface é o que deixa o
  // caminho de volta pronto: se o modo setorial der problema, o antigo
  // continua ali.
  activeSector: Sector | null;
  activeSectorModules: SectorModule[];
  /** Tudo que a pessoa pode abrir, de qualquer setor — alimenta o Ctrl+K. */
  telasNavegaveis: TelaNavegavel[];
  /** As telas que ela fixou, na ordem dela, já filtradas pelo que pode abrir. */
  telasFixadas: TelaNavegavel[];
  // Config de runtime do endereço por setor — vem do layout, não de env no
  // cliente (ver contexto.ts).
  appDomain: string | null;
  sectorHostSuffix: string;
  canOpenAdmin: boolean;
  unreadCount: number;
  /** O módulo das solicitações do portal está ligado — mostra "Solicitações" no Geral. */
  solicitacoesLigadas?: boolean;
  /** Quantas solicitações novas esperam a pessoa — o número no item, conferido a cada minuto. */
  solicitacoesNovas?: number;
  /** Os Arquivos estão ligados — mostra "Arquivos" no Geral. */
  arquivosLigados?: boolean;
  /**
   * Mostra "Chamados" no Geral. Falso também no setor que atende os chamados:
   * lá a tela vem em `activeSectorModules` (ver `chamadosNoMenuDoSetor`).
   */
  chamadosLigados?: boolean;
  /** O que pede ação nos Chamados (05/11/2026): o número no item, conferido a cada minuto. */
  chamadosNovos?: number;
  /** O Atendimento (10/11/2026): a aba do WhatsApp do escritório, para todos com o módulo ligado. */
  atendimentoLigado?: boolean;
  /** O que espera alguém agir no Atendimento: triagem, pedidos e "sem responsável" dos setores da pessoa. */
  atendimentoNovos?: number;
  /** Os avisos da Junta pendentes (06/12/2026, MEL-1148): o número do item no menu do Societário. */
  avisosDaJuntaNovos?: number;
  /**
   * As telas do Apoio ligadas no escritório (05/11/2026): Repositório de senhas
   * e de manuais, no grupo Apoio do Geral, para todo setor (cada um vê os seus).
   */
  apoioLigado?: { senhas: boolean; manuais: boolean; fluxos?: boolean };
  /** A Academia ligada no escritório (10/11/2026): o chapéu de formatura no topo, antes do tema. */
  academiaLigada?: boolean;
  /** A sequência de dias do desafio do dia (Academia, Fase 2): a chama do chapéu, de 2 dias em diante. */
  academiaSequencia?: number;
  /** A ordem do menu do setor que o super admin escolheu (05/11/2026); sem ela, a do catálogo. */
  ordemDoMenu?: OrdemDoMenu;
  /**
   * As telas do Geral que o setor (ou os setores da pessoa, em "Todos os
   * setores") não escondeu — ver `src/lib/menuGeral.ts`. Sem a prop, todas.
   * Solicitações e Arquivos ainda dependem do módulo ligado, acima.
   */
  telasDoGeral?: readonly TelaDoGeral[];
  /**
   * As trocas do setor escolhido (04/12/2026, MEL-1063, ver `regrasDoSetor.ts`):
   * a tela do Geral abre a do setor no lugar, com o nome e o ícone dela, e a do
   * setor sai do bloco dele. Era fixo no código para a Tech
   * (`MODULO_NO_LUGAR_DOS_QUADROS`).
   */
  trocasDoGeral?: readonly { tela: "espacos" | "atendimento"; code: string; label: string; href: string }[];
  /**
   * As telas do Geral que desceram para o bloco do setor escolhido (04/12/2026,
   * MEL-1062): saem do Geral e aparecem no bloco do setor. As de módulo chegam
   * em `activeSectorModules`; a Agenda, que não é módulo, entra no fim do bloco.
   */
  telasNoSetor?: readonly TelaDoGeral[];
  profileName: string;
  profileRoleLabel: string;
  profilePhotoUrl: string | null;
  subscriptionReadOnly?: boolean;
  canSelfRegularizeSubscription?: boolean;
  /** Que artigo da ajuda explica cada tela — o "?" do topo abre o da tela aberta. */
  paresDeAjuda?: readonly ParDeCaminho[];
  /**
   * O menu lateral começa recolhido (na faixa de ícones) no computador — a
   * escolha guardada no cookie.
   */
  menuRecolhidoInicial?: boolean;
  /**
   * A faixa da empresa em foco (21/10/2026), montada no layout: fica parada
   * entre o topo e a rolagem, nas telas por empresa (`FaixaDoFoco`). Desde
   * 05/11/2026 é o único lugar de escolher a empresa: o topo não mostra mais.
   */
  faixaDoFoco?: React.ReactNode;
  children: React.ReactNode;
};

// Estrutura visual da aplicação (sidebar + topbar) — puramente apresentacional,
// sem acesso a banco. Quem busca os dados (auth, prisma) é o layout real
// (src/app/(app)/layout.tsx), que passa tudo pronto via props.
export function AppShell({
  tenantId,
  accessibleTenants,
  sectors,
  activeSector,
  activeSectorModules,
  telasNavegaveis,
  telasFixadas,
  appDomain,
  sectorHostSuffix,
  canOpenAdmin,
  unreadCount,
  solicitacoesLigadas = false,
  solicitacoesNovas = 0,
  arquivosLigados = false,
  chamadosLigados = false,
  chamadosNovos = 0,
  atendimentoLigado = false,
  atendimentoNovos = 0,
  avisosDaJuntaNovos = 0,
  apoioLigado = { senhas: false, manuais: false },
  academiaLigada = false,
  academiaSequencia = 0,
  ordemDoMenu,
  telasDoGeral = TODAS_AS_TELAS_DO_GERAL,
  trocasDoGeral: trocasRecebidas,
  telasNoSetor = [],
  profileName,
  profileRoleLabel,
  profilePhotoUrl,
  subscriptionReadOnly = false,
  canSelfRegularizeSubscription = false,
  paresDeAjuda = [],
  menuRecolhidoInicial = false,
  faixaDoFoco,
  children,
}: Props) {
  const [mobileOpen, setMobileOpen] = useState(false);
  // O menu lateral recolhido no computador (08/10/2026): o botão à esquerda da
  // troca de setor recolhe a lateral e devolve. A escolha fica num cookie que
  // o layout lê, para a página já nascer do jeito que ficou. Desde 14/10,
  // recolhida ela vira a faixa de ícones, em vez de sair da tela.
  const [menuRecolhido, setMenuRecolhido] = useState(menuRecolhidoInicial);
  // Enquanto a largura anda (200ms), a lateral corta o que passa da borda: ao
  // abrir, o menu inteiro já está desenhado nos 240px e vai aparecendo da
  // esquerda para a direita, sem os nomes quebrarem de linha no caminho. Fora
  // da transição não corta nada — o painel da busca passa da borda.
  const [animando, setAnimando] = useState(false);
  const timerDaTransicao = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timerDaTransicao.current), []);
  const alternarMenu = () => {
    const recolher = !menuRecolhido;
    document.cookie = cookieDoMenuLateral(recolher);
    setMenuRecolhido(recolher);
    // Com "reduzir movimento" a troca é seca (`motion-reduce:transition-none`).
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setAnimando(true);
    clearTimeout(timerDaTransicao.current);
    timerDaTransicao.current = setTimeout(() => setAnimando(false), DURACAO_DA_TRANSICAO_MS + 40);
  };
  const [trocaAberta, setTrocaAberta] = useState(false);
  // Cabeçalho aberto (05/10): sem fundo nem borda, o brilho passa por trás dele.
  // A borda volta quando o conteúdo rola, para a tabela não sumir numa linha
  // invisível.
  const [rolou, setRolou] = useState(false);
  const pathname = usePathname(), params = useSearchParams();
  // O "?" de cada tela (02/10/2026): com artigo, abre o passo a passo dela e
  // guarda de onde veio para o "Voltar"; sem artigo, a central.
  const naAjuda = pathname.startsWith("/ajuda");
  const artigoDaTela = naAjuda ? null : chaveDoCaminho(pathname, paresDeAjuda);
  const linkDaAjuda = artigoDaTela ? `/ajuda/${encodeURIComponent(artigoDaTela)}?de=${encodeURIComponent(pathname)}` : "/ajuda";
  const emConfiguracoes = pathname.startsWith("/admin") || pathname.startsWith("/configuracoes") || pathname.startsWith("/assinatura");
  // O número do item Solicitações (21/10/2026), conferido a cada minuto.
  const novasSolicitacoes = useNumeroConferido(solicitacoesNovas, contarSolicitacoesNovas, solicitacoesLigadas && telasDoGeral.includes("solicitacoes"));
  // O número dos Chamados (05/11/2026), no Geral ou no menu do setor que atende.
  const chamadosNoMenu = chamadosLigados || activeSectorModules.some((m) => m.code === "helpdesk");
  const novosChamados = useNumeroConferido(chamadosNovos, contarChamadosDoMenuAction, chamadosNoMenu, pathname.startsWith("/chamados") ? pathname : undefined);
  const novosAtendimentos = useNumeroConferido(atendimentoNovos, contarAtendimentoDoMenuAction, atendimentoLigado, pathname.startsWith("/atendimento") ? pathname : undefined);
  // Os avisos da Junta (06/12/2026, MEL-1148): no menu do Societário; aplicar um confere de novo.
  const avisosNoMenu = activeSectorModules.some((m) => m.code === "societario_avisos");
  const novosAvisosDaJunta = useNumeroConferido(avisosDaJuntaNovos, contarAvisosDaJuntaDoMenuAction, avisosNoMenu, pathname.startsWith("/processos/avisos") ? `${pathname}?${params.toString()}` : undefined);
  const grupoDaTela = grupoDaTelaDaEquipe(pathname);
  const tenantAtual = accessibleTenants.find((t) => t.id === tenantId);
  const podeTrocar = sectors.length > 1 || accessibleTenants.length > 1;
  // A gaveta fechada (abaixo de lg) só saía da tela com translate: os links
  // seguiam no Tab e no leitor de tela. `inert` tira os dois; Esc fecha
  // (07/10/2026, junto com o PortalShell). A faixa de ícones fica no Tab: ela
  // é o menu (ver `estadoDaLateral`).
  const telaGrande = useSyncExternalStore(assinarTela, lerTela, lerTelaNoServidor);
  const { naFaixa, foraDoTab } = estadoDaLateral({ telaGrande, recolhido: menuRecolhido, gavetaAberta: mobileOpen });
  // Abrindo a partir da faixa: as linhas já com a largura final, cortadas pela
  // lateral enquanto ela cresce.
  const larguraFinal = animando && !naFaixa ? "min-w-[240px]" : "";

  // O menu do setor (05/11/2026): os blocos por tema (`montarMenuDoSetor`).
  // As telas escondidas pelo olho do "Organizar menu" (09/11/2026) saem daqui;
  // no modo de edição elas aparecem apagadas, no lugar delas. O Controle
  // interno também sai (09/11/2026): ele é o item Quadro de tarefas do Geral (`quadrosDoSetor`).
  // O menu do Fiscal no jeito do SPED Generator (04/12/2026, MIG-1056) leva o
  // Documentos fiscais para dentro do grupo Dados: ele sai do menu comum.
  const menuFiscal = menuDoFiscal(activeSectorModules);
  // O menu do Contábil por rotina (18/12/2026, MEL-1466): o Core, o SPED Contábil
  // e a Revisão saem do menu comum e entram nos grupos Rotina do mês,
  // Conciliação, Relatórios e Obrigações (`menuDoContabil`).
  const menuContabil = menuDoContabil(activeSector?.code, activeSectorModules, { podeGerirObrigacoes: canOpenAdmin });
  // Sem as trocas do layout, as do Connect (a Tech e o Recrutamento), como antes da regra.
  const trocasDoGeral =
    trocasRecebidas ??
    (activeSector
      ? trocasDoSetor(activeSector.code, {}, (code) => activeSectorModules.some((m) => m.code === code)).map((t) => {
          const m = activeSectorModules.find((x) => x.code === t.modulo)!;
          return { tela: t.tela, code: m.code, label: m.label, href: m.href };
        })
      : []);
  const telasDoSetor = activeSector ? activeSectorModules.filter((m) => !MODULOS_SPED.has(m.code) && !menuFiscal.absorvidos.includes(m.code) && !menuContabil.absorvidos.includes(m.code) && !trocasDoGeral.some((t) => t.code === m.code)) : [];
  const setorDoMenu = activeSector?.code ?? null;
  // Com a ordem escolhida pelo super admin, ela vence o "cores juntas" (28/10/2026).
  // No BPO, a ordem dos módulos do Omie também vence (06/12/2026, MEL-1150):
  // Relatórios fica depois do Estoque do cliente, como no menu A.
  const ordemEscolhida = ordemTemPosicao(ordemDoMenu) || (!!setorDoMenu && ORDEM_DO_SETOR_VENCE_AS_CORES.has(setorDoMenu));
  const areaDoBloco = (b: BlocoDoMenu<SectorModule>) => b.tipo === "solta" ? areaDoModulo(b.entrada.tela.code) ?? "marca" : areaDoGrupoDeTelas(telasDoBloco(b).map((t) => t.code)) ?? "marca";
  // Chamados e Certificados digitais no fim do menu (05/11/2026) — na ordem
  // padrão. Desde 09/11/2026 a ordem escolhida no organizador vence: eles
  // mudam de lugar como qualquer tela.
  // Cadastros financeiros no fim do BPO (04/12/2026, MEL-1065): com as cores
  // juntas, a Emitir NFS-e (área fiscal) viria depois dela.
  const NO_FIM = ["helpdesk", "tech_certificados", "bpo_cadastros"];
  const posNoFim = (b: BlocoDoMenu<SectorModule>) => b.tipo === "solta" ? NO_FIM.indexOf(b.entrada.tela.code) : -1;
  /** Os blocos na ordem em que o menu mostra: a escolhida, ou as cores juntas com os do fim no fim. */
  const naOrdemDoMenu = (blocos: BlocoDoMenu<SectorModule>[], escolhida: boolean) => {
    if (escolhida) return blocos;
    const ordenados = agruparPorCor(blocos, areaDoBloco);
    return [...ordenados.filter((b) => posNoFim(b) < 0), ...ordenados.filter((b) => posNoFim(b) >= 0).sort((x, y) => posNoFim(x) - posNoFim(y))];
  };
  const blocosDoMenu = naOrdemDoMenu(montarMenuDoSetor(telasVisiveis(telasDoSetor, ordemDoMenu), ordemDoMenu, setorDoMenu), ordemEscolhida);

  // O Geral por setor (14/10/2026): o que o setor escondeu não entra. Início e
  // Meu dia ficam fora desta conta — aparecem sempre.
  // A que desceu para o bloco do setor sai daqui (04/12/2026, MEL-1062).
  const noGeral = (tela: TelaDoGeral) => telasDoGeral.includes(tela) && !(activeSector && telasNoSetor.includes(tela));
  /** Uma tela de um grupo do Geral (Apoio, Cadastros, Atendimento). `contador`: o que espera a pessoa nela. */
  type ItemDoGrupo = { chave: string; label: string; href: string; icon: React.ReactNode; area: string; ativo?: boolean; contador?: number };
  // Cadastros é um grupo do Geral como o Apoio (10/11/2026, pedido do Kauan):
  // cada tela é um item da janela ao lado, aberta no clique e no toque, e não
  // mais uma aba no alto da página — antes só o mouse parado mostrava que
  // havia mais telas. Sem área de uso (28/10/2026): Cadastros é de todas as
  // áreas. Fornecedores e sacados ficou aqui, só para quem vê o BPO, de
  // 21/10/2026 a 04/12/2026; voltou ao menu do BPO como Cadastros financeiros
  // (MEL-1065). Pessoas virou Contatos em 06/12/2026 (MEL-1141, alternativa A
  // do Kauan): os contatos das empresas clientes, que todo usuário vê; a equipe
  // do escritório, que Pessoas listava para todos, é dos Colaboradores. A
  // chave nova entra no fim da ordem salva no organizador ("Restaurar padrão").
  const cadastrosBruto = (): ItemDoGrupo[] => [
    { chave: "empresas", label: "Empresas", href: "/empresas", icon: <Building2 />, area: "marca" },
    { chave: "contatos", label: "Contatos", href: "/contatos", icon: <Contact />, area: "marca" },
  ];
  // O grupo Apoio do Geral (05/11/2026, pedido do Kauan): Repositório de
  // senhas, Repositório de manuais e os outros repositórios, para todo setor —
  // cada setor vê os seus. Com uma tela só, ela fica solta (a regra dos grupos
  // do menu). O Quadro de tarefas (era "Quadros") saiu daqui em 25/11/2026
  // (melhoria-842): dentro do Apoio a pessoa não o achava; é item próprio do
  // Geral, logo depois de Cadastros (`listaDoGeral`).
  const apoioBruto = (): ItemDoGrupo[] => {
    const telas: ItemDoGrupo[] = [
      // Desde 02/12/2026 (melhoria-949) as três são abas de uma tela só,
      // /apoio, na ordem Senhas, Fluxos, Manuais; o organizador continua
      // ordenando e escondendo estas chaves, e isso vale para as abas. Cálculos
      // do DP 2 saiu do grupo no mesmo dia: voltou ao menu do DP 2.
      ...(apoioLigado.senhas ? [{ chave: "senhas", label: "Senhas", href: "/apoio/senhas", icon: <ModuleIcon code="bpo_senhas" />, area: areaDoModulo("bpo_senhas") ?? "marca" }] : []),
      // O Repositório de fluxos (10/11/2026).
      ...(apoioLigado.fluxos ? [{ chave: "fluxos", label: "Fluxos", href: "/apoio/fluxos", icon: <ModuleIcon code="bpo_fluxos" />, area: areaDoModulo("bpo_fluxos") ?? "marca" }] : []),
      ...(apoioLigado.manuais ? [{ chave: "manuais", label: "Manuais", href: "/apoio/manuais", icon: <ModuleIcon code="bpo_manual" />, area: areaDoModulo("bpo_manual") ?? "marca" }] : []),
    ];
    return telas;
  };
  // O grupo Atendimento do Geral (26/11/2026, melhoria-871, pedido do Kauan):
  // Solicitações e Atendimento, da área de cor "Clientes e atendimento", que
  // eram itens soltos. Os Arquivos estiveram aqui até 17/12/2026 (MEL-1418). Cada uma continua dependendo do
  // módulo ligado e da visibilidade do setor (Configurações › Setores); a
  // regra dos grupos vale igual — nenhuma, o grupo some; uma, ela fica solta.
  // O nome não é "Clientes" para não se confundir com o grupo "Cliente" do
  // menu do BPO; era "Atendimento ao cliente" e virou só "Atendimento" no mesmo
  // dia, a pedido do Kauan — o mesmo nome da tela de dentro. Os números ficam em cada tela, dentro da janela,
  // e a soma no grupo: as conversas novas do Atendimento não somem.
  const trocaDoAtendimento = activeSector ? trocasDoGeral.find((t) => t.tela === "atendimento") : undefined;
  const clientesBruto = (): ItemDoGrupo[] => {
    const solicitacoes = areaDoModulo("portal_solicitacoes") ?? "marca";
    const atendimento = areaDoModulo("atendimento") ?? "marca";
    return [
      ...(solicitacoesLigadas && noGeral("solicitacoes")
        ? [{ chave: "solicitacoes", label: "Solicitações", href: "/solicitacoes", icon: <Inbox size={16} />, area: solicitacoes, ativo: ["/solicitacoes", ...TELAS_DO_BPO_NAS_SOLICITACOES.map((t) => t.href)].some((h) => caminhoDoMenuAtivo(pathname, h)), contador: novasSolicitacoes }]
        : []),
      // No Recrutamento, o WhatsApp do número dele no lugar (regra do setor,
      // 04/12/2026, MEL-1063): um atendimento só, como o Controle interno no
      // lugar do Quadro de tarefas — e não depende do Atendimento ligado.
      ...(trocaDoAtendimento
        ? [{ chave: "atendimento", label: trocaDoAtendimento.label, href: trocaDoAtendimento.href, icon: <ModuleIcon code={trocaDoAtendimento.code} />, area: areaDoModulo(trocaDoAtendimento.code) ?? atendimento }]
        : atendimentoLigado && noGeral("atendimento")
          ? [{ chave: "atendimento", label: "Atendimento", href: "/atendimento", icon: <ModuleIcon code="atendimento" />, area: atendimento, contador: novosAtendimentos }]
          : []),
    ];
  };
  /** As telas de um grupo do Geral (Apoio, Cadastros, Atendimento) na ordem escolhida no organizador (09/11/2026), ou na de sempre. */
  // `comAOrdemEscolhida`: a ordem e o olho do organizador (09/11/2026) valem;
  // `comOcultas`: as escondidas ficam na lista (o organizador mostra todas).
  const escolhaDoSetor = (comAOrdemEscolhida: boolean) => (comAOrdemEscolhida && activeSector ? ordemDoMenu : undefined);
  const telasDoGrupo = (grupo: GrupoDoGeral, bruto: ItemDoGrupo[], comAOrdemEscolhida = true, comOcultas = false) => {
    const escolha = escolhaDoSetor(comAOrdemEscolhida);
    const ocultas = comOcultas ? [] : escolha?.ocultasDentro?.[grupo] ?? [];
    return pelaOrdem(bruto, (i) => i.chave, escolha?.dentro?.[grupo] ?? []).filter((i) => !ocultas.includes(i.chave));
  };
  const telasDoApoio = (comAOrdemEscolhida = true, comOcultas = false) =>
    telasDoGrupo("apoio", apoioBruto(), comAOrdemEscolhida, comOcultas);
  const telasDeCadastros = (comAOrdemEscolhida = true, comOcultas = false) => telasDoGrupo("cadastros", cadastrosBruto(), comAOrdemEscolhida, comOcultas);
  const telasDoCliente = (comAOrdemEscolhida = true, comOcultas = false) => telasDoGrupo(GRUPO_DO_CLIENTE, clientesBruto(), comAOrdemEscolhida, comOcultas);
  /**
   * O grupo no menu: nenhuma tela, nada; uma, ela solta; mais de uma, a janela
   * ao lado. O número de cada tela vai com ela — na linha, solta, ou na janela,
   * com a soma no grupo (`ItemComJanela`).
   */
  const blocoDoGrupo = (telas: ItemDoGrupo[], grupo: { label: string; icon: React.ReactNode; area: string }) => {
    if (telas.length === 0) return null;
    const acesa = (i: ItemDoGrupo) => i.ativo ?? caminhoDoMenuAtivo(pathname, i.href);
    const item = (i: ItemDoGrupo) => <NavItem key={i.chave} href={i.href} ativo={i.ativo} icon={i.icon} label={i.label} contador={i.contador} area={i.area} />;
    if (telas.length === 1) return item(telas[0]!);
    // Mais de uma: a janela ao lado, como os grupos do setor (05/11/2026, opção C).
    return <ItemComJanela label={grupo.label} icon={grupo.icon} area={grupo.area} telas={telas.map((i) => ({ label: i.label, href: i.href, icon: i.icon, ativa: acesa(i), contador: i.contador }))} />;
  };
  // O Apoio é um item só desde 02/12/2026 (melhoria-949): /apoio abre a
  // primeira aba na ordem do setor. Some quando nenhuma aba sobra.
  const blocoDoApoio = () =>
    telasDoApoio().length > 0 ? <NavItem href="/apoio" icon={<BookOpen size={16} />} label="Apoio" area="escritorio" /> : null;
  // O mesmo trecho nos dois modos (dentro de um setor e em "Todos os setores").
  // O Geral com as cores juntas (28/10/2026): os azuis — sem área e Chamados —
  // e depois os de Clientes e atendimento. `quadros` é o item do setor ativo:
  // o Quadro de tarefas, ou o Controle interno na Tech. Desde 09/11/2026 o
  // setor pode escolher a ordem do Geral no organizador (`ordemDoMenu.geral`),
  // só dentro dele.
  //
  // 25/11/2026 (melhoria-842, pedido do Kauan): Cadastros, logo depois o
  // Quadro de tarefas — que saiu de dentro do Apoio —, e o Apoio no fim do
  // Geral. Na ordem padrão o Apoio fica fora do "cores juntas": ele é azul, e
  // a conta o puxaria de volta para o meio, antes de Solicitações e Arquivos.
  // Na ordem escolhida no organizador, o Apoio fica onde o setor o pôs; o
  // Quadro de tarefas, quando a ordem gravada não o conhece, entra logo depois
  // de Cadastros (`comQuadroForaDoApoio`, em menuDoSetor.ts).
  //
  // 26/11/2026 (melhoria-871): Solicitações e Atendimento viraram o
  // grupo Atendimento, no mesmo lugar — depois dos azuis, antes do
  // Apoio. A ordem gravada com as três soltas é convertida na leitura
  // (`comAtendimentoAoClienteEmGrupo`): o grupo fica onde estava a primeira.
  const listaDoGeral = (quadros: ItemDoGrupo | null = null, comAOrdemEscolhida = true, comOcultas = false) => {
    const chamados = areaDoModulo("helpdesk") ?? "marca";
    const clientes = clientesBruto();
    const areaDoCliente = areaDoModulo("atendimento") ?? "marca";
    const itens: { chave: string; area: string; label: string; icon: React.ReactNode; filhos?: ItemDentro[]; existe?: boolean; no: React.ReactNode }[] = [
      {
        chave: "cadastros",
        area: "marca",
        label: "Cadastros",
        icon: <ContactRound size={16} />,
        filhos: telasDeCadastros(comAOrdemEscolhida, comOcultas).map((t) => ({ chave: t.chave, label: t.label, icon: t.icon })),
        // Como o Apoio: com todas as telas escondidas pelo olho, ainda aparece no organizador.
        existe: noGeral("cadastros"),
        no: noGeral("cadastros") && blocoDoGrupo(telasDeCadastros(), { label: "Cadastros", icon: <ContactRound size={16} />, area: "marca" }),
      },
      // Solto, logo depois dos Cadastros (17/12/2026, MEL-1418): dentro do grupo
      // Atendimento a equipe não achava.
      { chave: "arquivos", area: areaDoModulo("arquivos") ?? "marca", label: NOME_DOS_ARQUIVOS, icon: <FolderOpen size={16} />, no: arquivosLigados && noGeral("arquivos") && <NavItem href="/arquivos" icon={<FolderOpen size={16} />} label={NOME_DOS_ARQUIVOS} area={areaDoModulo("arquivos") ?? "marca"} /> },
      ...(quadros
        ? [{ chave: "quadros", area: quadros.area, label: quadros.label, icon: quadros.icon, no: <NavItem href={quadros.href} ativo={quadros.ativo} icon={quadros.icon} label={quadros.label} area={quadros.area} /> }]
        : []),
      { chave: "transferencias", area: "marca", label: "Transferências", icon: <ArrowRightLeft size={16} />, no: noGeral("transferencias") && <NavItem href="/transferencias" icon={<ArrowRightLeft size={16} />} label="Transferências" area="marca" /> },
      {
        chave: GRUPO_DO_CLIENTE,
        area: areaDoCliente,
        // No organizador, com uma tela só, o nome dela — como no menu (e como o Apoio).
        label: clientes.length === 1 ? clientes[0]!.label : NOME_DO_GRUPO_DO_CLIENTE,
        icon: clientes.length === 1 ? clientes[0]!.icon : <Headset size={16} />,
        filhos: telasDoCliente(comAOrdemEscolhida, comOcultas).map((t) => ({ chave: t.chave, label: t.label, icon: t.icon })),
        // Como o Apoio: com todas as telas escondidas pelo olho, ainda aparece no organizador.
        existe: clientes.length > 0,
        no: blocoDoGrupo(telasDoCliente(), { label: NOME_DO_GRUPO_DO_CLIENTE, icon: <Headset size={16} />, area: areaDoCliente }),
      },
      { chave: "chamados", area: chamados, label: "Chamados", icon: <ModuleIcon code="helpdesk" />, no: chamadosLigados && noGeral("chamados") && <NavItem href="/chamados" icon={<ModuleIcon code="helpdesk" />} label="Chamados" contador={novosChamados} area={chamados} /> },
      { chave: "agenda", area: "marca", label: "Agenda", icon: <CalendarDays size={16} />, no: noGeral("agenda") && <NavItem href="/agenda" icon={<CalendarDays size={16} />} label="Agenda" area="marca" /> },
      {
        chave: "apoio",
        area: "escritorio",
        label: "Apoio",
        icon: <BookOpen size={16} />,
        filhos: telasDoApoio(comAOrdemEscolhida, comOcultas).map((t) => ({ chave: t.chave, label: t.label, icon: t.icon })),
        existe: apoioBruto().length > 0,
        no: blocoDoApoio(),
      },
    ];
    const escolha = escolhaDoSetor(comAOrdemEscolhida);
    const ocultas = comOcultas ? [] : escolha?.ocultasGeral ?? [];
    // O Apoio existe mesmo com todas as telas dele escondidas: no organizador ele aparece.
    const presentes = itens.filter((i) => (i.existe ?? !!i.no) && !ocultas.includes(i.chave) && (comOcultas || !!i.no));
    const escolhida = escolha?.geral ?? [];
    if (escolhida.length > 0) return pelaOrdem(presentes, (i) => i.chave, escolhida);
    // O Apoio no fim, e os Arquivos logo depois dos Cadastros: os dois fora do "cores juntas".
    const fixo = (i: (typeof presentes)[number]) => i.chave === "apoio" || i.chave === "arquivos";
    const juntos = agruparPorCor(presentes.filter((i) => !fixo(i)), (i) => i.area);
    juntos.splice(juntos.findIndex((i) => i.chave === "cadastros") + 1, 0, ...presentes.filter((i) => i.chave === "arquivos"));
    return [...juntos, ...presentes.filter((i) => i.chave === "apoio")];
  };
  const itensDoGeral = (quadros: ItemDoGrupo | null = null) => listaDoGeral(quadros).map((i) => <Fragment key={i.chave}>{i.no}</Fragment>);
  // Na Tech, o Quadro de tarefas é o Controle interno (decisão do Kauan, 05/11/2026).
  // Desde 09/11/2026 o item é o próprio Controle interno, com o nome, o ícone e
  // o destaque dele, e a tela sai da lista do setor. Não depende do Quadro de
  // tarefas ligado no Geral do setor: escondido lá, o Controle interno ficaria
  // sem entrada no menu. Quem quiser tirá-lo usa o olho do organizador. A chave
  // "quadros" é a do item no Geral (`ordemDoMenu.geral`), e não muda com o nome.
  // Desde 04/12/2026 (MEL-1063) é uma regra do setor, configurável, e não mais
  // fixa na Tech: a troca do "Quadro de tarefas" (`trocasDoGeral`).
  const controleInterno = trocasDoGeral.find((t) => t.tela === "espacos");
  const quadrosDoSetor: ItemDoGrupo | null = !activeSector
    ? null
    : controleInterno
      ? { chave: "quadros", label: controleInterno.label, href: controleInterno.href, icon: <ModuleIcon code={controleInterno.code} />, area: areaDoModulo(controleInterno.code) ?? "marca" }
      : noGeral("espacos")
        ? { chave: "quadros", label: "Quadro de tarefas", href: `/setor/${activeSector.code}`, icon: <FolderKanban size={16} />, area: "marca", ativo: quadrosAtivo(pathname, activeSector.code) }
        : null;
  // O "Organizar menu" no rodapé da lateral (09/11/2026) saiu em 02/12/2026
  // (melhoria-944): a ordem do menu se configura só em Configurações › Setores
  // e módulos, junto do resto do setor. A ordem gravada continua valendo aqui.

  useEffect(() => {
    if (!mobileOpen) return;
    function tecla(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      setMobileOpen(false);
    }
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [mobileOpen]);

  return (
    // `--c41-setor` é a cor da tela: a barra do item ativo, o traço do título,
    // o brilho da direita (globals.css). Desde 21/10/2026 ela vem do grupo da
    // tela aberta (`data-grupo`, financeiro em azul, notas em laranja — como no
    // portal), e não mais do setor: no BPO tudo ficava laranja. Fora dos
    // grupos, a cor principal. Desde 28/10/2026 os grupos são as áreas de uso
    // (Finanças, Pessoas…), cada item do menu leva a da tela dele, e a bolinha
    // na cor do setor saiu do menu e do cabeçalho (o ícone do setor ficou).
    // `h-dvh`, e não `h-screen` (07/10/2026): no navegador do celular 100vh é
    // maior que a área visível, e o pé da página ficava atrás da barra dele.
    <div
      className="flex h-dvh overflow-hidden bg-canvas"
      data-grupo={grupoDaTela ?? undefined}
    >
      <PularParaOConteudo />
      {/* Backdrop — só em telas pequenas, quando a sidebar vira drawer sobreposto. */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ── Sidebar ── */}
      {/* Abaixo de lg: fixa fora da tela (drawer), deslizando por cima do conteúdo.
          Em lg+: volta a ser a coluna estática de sempre (translate-x-0, static),
          com 240px aberta ou 64px na faixa de ícones (14/10/2026). */}
      {/* Os itens do menu sabem por este contexto se estão na faixa de ícones. */}
      <ProvedorDaFaixa value={naFaixa}>
        <aside
          id="menu-lateral"
          inert={foraDoTab}
          className={`${LARGURA_DA_COLUNA} ${naFaixa ? LARGURA_DA_FAIXA : ""} flex-shrink-0 flex flex-col border-r border-border bg-sidebar-bg fixed inset-y-0 left-0 z-50 transition-[translate,width] duration-200 ease-out motion-reduce:transition-none lg:static lg:translate-x-0 ${
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          } ${animando ? "overflow-hidden" : ""}`}
        >
          {/* Logo — a mesma altura do cabeçalho (60px), para as duas linhas de baixo
              se encontrarem; eram 56px, e a logo ficava 4px acima do "41 Tech" (02/10/2026).
              Desde 05/10 o logo também leva ao Início. Em 06/10 o item "Início"
              voltou ao menu: clicar no logo para voltar ao começo é convenção de
              site, e nem todo mundo da equipe conhece — os dois caminhos ficam.
              O `aria-current` fica só no item do menu, para não marcar duas vezes. */}
          {/* Na faixa, o topo é a marca do Connect, que leva ao Início — o mesmo
              do logo da lateral aberta (Ajustes 15/10, G1). Era o setor ativo
              abrindo a troca de setor, que já tem o botão no cabeçalho, ao lado
              do recolher. À esquerda, como os ícones de baixo: nada desliza
              enquanto a lateral encolhe. */}
          {naFaixa ? (
            <div className="flex items-center h-[60px] px-3 border-b border-border flex-shrink-0">
              <Link
                href="/home"
                {...nomeNaFaixa("Ir para o Início", "Início")}
                className="flex items-center justify-center size-10 flex-shrink-0 rounded-lg transition-opacity hover:opacity-80"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/symbol-color.svg" alt="" className="block dark:hidden size-8 object-contain" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/symbol-color-dark-bg.svg" alt="" className="hidden dark:block size-8 object-contain" />
              </Link>
            </div>
          ) : (
            <div className={`flex items-center justify-center gap-2.5 h-[60px] px-5 border-b border-border flex-shrink-0 relative ${larguraFinal}`}>
              <Link
                href="/home"
                onClick={() => setMobileOpen(false)}
                aria-label="Ir para o Início"
                data-dica="Início"
                className="inline-flex items-center rounded-md px-2 py-1 transition-opacity hover:opacity-80"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/logo-horizontal-light.svg"
                  alt=""
                  className="block dark:hidden h-8 w-auto object-contain flex-shrink-0"
                />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/logo-horizontal-dark.svg"
                  alt=""
                  className="hidden dark:block h-8 w-auto object-contain flex-shrink-0"
                />
              </Link>
              {/* Alvo de 40px (07/10/2026): o `Button linkMuted` tinha o tamanho do
                  ícone, 18px, abaixo do mínimo de toque. */}
              <IconButton
                size="xl"
                className={`${SO_NA_GAVETA} absolute right-2 top-1/2 -translate-y-1/2`}
                onClick={() => setMobileOpen(false)}
                aria-label="Fechar menu"
              >
                <X size={18} />
              </IconButton>
            </div>
          )}

          {/* A busca no lugar do cartão de setor e escritório (02/10): trocar de
              setor ou de escritório foi para o menu do usuário. Abaixo de lg a
              lateral é gaveta, e a busca fica no topo. Na faixa, a busca é a
              lupa, que abre o mesmo campo ao lado (14/10/2026) — e o Ctrl+K
              continua sendo dela. */}
          <div className={`hidden lg:block px-3 pt-3 pb-1 ${larguraFinal}`}>
            {naFaixa ? (
              <GlobalSearch key="icone" telas={telasNavegaveis} variante="icone" atalho={telaGrande} />
            ) : (
              <GlobalSearch key="lateral" telas={telasNavegaveis} variante="lateral" atalho={telaGrande} />
            )}
          </div>

          {/* Nav */}
          {/* `scroll-gutter-stable`: quando a lista passa da altura da tela, a barra
              de rolagem aparece, o content box encolhe 9px e tudo que é alinhado à
              direita (o "›" e os números de cada item) salta de lugar. O comentário do
              globals.css evita o gutter em container estreito; aqui a troca vale:
              9px de faixa parada custam menos que o menu inteiro se mexendo. */}
          {/* Na faixa, sem barra de rolagem à vista (a roda do mouse e o Tab
              rolam): a barra comia a borda dos quadrados de 40px. */}
          <nav
            onClick={(e) => { if ((e.target as Element).closest("a")) setMobileOpen(false); }}
            className={`${
              naFaixa ? "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "scroll-y scroll-gutter-stable"
            } flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 space-y-0.5 ${larguraFinal}`}
          >
            {activeSector ? (
              <>
                {/* A ordem é a do uso: Início, o que serve a todos os setores, e por
                    último as telas deste setor. Geral no meio, e não no fim, porque
                    tarefa e transferência são o dia a dia de qualquer setor — no fim
                    da lista, num setor com quinze telas, ficavam abaixo da dobra.
                    O logo, no topo da barra, também leva ao Início (05/10).

                    A identidade do setor não é mais um rótulo solto no topo: ela
                    está no seletor acima (com a cor) e volta como título das telas
                    do setor, que é onde diz de quem são aqueles grupos. */}
                <NavItem href="/home" icon={<Home size={16} />} label="Início" area="marca" />
                <NavItem href="/tarefas" icon={<CalendarCheck size={16} />} label="Meu dia" area="marca" />

                {/* Transversais. NUNCA somem por causa do setor ativo: transferência
                    é setor↔setor por natureza, e cadastro é do tenant. Isolar os
                    dois mataria a razão de existir do Connect. O Quadro de tarefas
                    entra aqui: é a mesma tela em todo setor, e solto no topo
                    parecia um módulo. (Chamava-se "Espaços" até 14/10/2026 e
                    "Quadros" até 25/11/2026; a chave segue `espacos`.)

                    30/09: Conversas foi para o setor Controladoria e Gestão para o
                    setor Gestão (pedido do Kauan: o Geral é só o que serve a
                    todos). "Meu dia" subiu para logo abaixo do Início — é a
                    primeira tela do expediente. */}
                {/* 14/10/2026: o setor ativo continua não escondendo nada sozinho;
                    quem esconde é o administrador, setor por setor
                    (Configurações › Setores) — o Recrutamento sem Solicitações e
                    Transferências, pedido do Kauan. É só o menu: o endereço da
                    tela continua abrindo. Sem nenhuma tela, o título também sai. */}
                {listaDoGeral(quadrosDoSetor).length > 0 && (
                  <TituloDoBloco nome="Geral">
                    <p className="c41-rotulo px-2.5 pt-4 pb-1.5">
                      Geral
                    </p>
                  </TituloDoBloco>
                )}
                {itensDoGeral(quadrosDoSetor)}

                <TelasFixadas telas={telasFixadas} />

                {/* O nome do setor leva a todas as telas dele (Ajustes 15/10, G10):
                    era só um rótulo com a bolinha, e a tela "Telas" do setor só
                    se achava pela trilha de um grupo. A seta diz que é caminho;
                    aceso quando a tela é a dele. O nome fica na cor do texto: a
                    do setor, em letra miúda, some no tema escuro.
                    28/10/2026: o ícone do setor no lugar da bolinha na cor dele
                    — com a cor da área de uso em cada item, a cor do setor ao
                    lado do nome era redundante (Kauan). */}
                {activeSectorModules.length > 0 && (
                  <TituloDoBloco nome={activeSector.label}>
                    <Link
                      href={`/setor/${activeSector.code}/telas`}
                      onClick={() => setMobileOpen(false)}
                      aria-current={pathname === `/setor/${activeSector.code}/telas` ? "page" : undefined}
                      data-dica={`Todas as telas de ${activeSector.label}`}
                      className="group c41-rotulo flex items-center gap-2 mt-3 mb-0.5 -mx-1 px-3.5 py-1.5 rounded-md hover:bg-surface-hover aria-[current=page]:bg-surface-hover transition-colors"
                    >
                      <span aria-hidden className="flex-shrink-0 text-fg-muted group-hover:text-fg [&>svg]:size-3.5">
                        <IconeDoSetor setor={activeSector} />
                      </span>
                      <span className="truncate text-fg-secondary group-hover:text-fg">
                        {activeSector.label}
                      </span>
                      <ChevronRight size={12} aria-hidden className="ml-auto flex-shrink-0 text-fg-muted group-hover:text-fg" />
                    </Link>
                  </TituloDoBloco>
                )}
                {/* A regra do menu (05/11/2026, opção C da página "Ajustes de
                    05/11", "o jeito do BPO para todos" — o Kauan trocou a A pela
                    C no mesmo dia): todo setor junta as telas por tema
                    (`montarMenuDoSetor`); todo grupo e toda tela com filhas mostra o
                    número de telas e o "›", e a janela abre ao lado, com o mouse
                    ou com o clique (`ItemComJanela`). Igual na faixa de ícones. */}
                {(() => {
                  const areaDe = (code: string) => areaDoModulo(code) ?? "marca";
                  // O Contábil no jeito do SPED Generator (18/12/2026, MIG-1085,
                  // menu B): os sete passos são telas (`telasDoContabil`). Solto
                  // no menu, o módulo vira o grupo "Lançamentos Domínio" e o
                  // "SPED Contribuições" ao lado; dentro de um grupo do setor, o
                  // primeiro passo é a tela e os outros, as de dentro.
                  const contabil = telasDoContabil(pathname, params);
                  // As telas de dentro de uma tela que têm entrada no menu (as
                  // parte do SPED Contábil): entram na janela dela, como a Tela 2.
                  // A primeira aba é a própria tela, que abre a janela. A
                  // Produtividade saiu daqui em 09/11/2026: é uma tela só (desde
                  // 02/12/2026, só o GitHub do time). O Painel de Gestão saiu em
                  // 05/12/2026 (MEL-1126): é um botão só, com as abas dentro da
                  // tela. O Orquestrador saiu em 06/12/2026 (MEL-1144): é um item
                  // só, e Robôs, Sites e Apps são abas da tela dele.
                  const subTelas = (code: string): (TelaDoPainel & { ativa: boolean })[] => {
                    switch (code) {
                      case "contabil_sped":
                        return [...contabil.passos.slice(1), contabil.contribuicoes].map((t) => ({ label: t.label, href: t.href, icon: <Icone nome={t.icone} />, ativa: t.ativa }));
                      default:
                        return [];
                    }
                  };
                  // A tela de cima acende só quando nenhuma de dentro está aberta.
                  const ativaSemFilha = (code: string, subs: { ativa: boolean }[]) => {
                    if (subs.some((s) => s.ativa)) return false;
                    if (code === "contabil_sped") return contabil.passos[0].ativa;
                    return undefined;
                  };
                  const linkDoContabil = contabil.passos[0].href;

                  type Filha = { chave: string; label: string; href: string; icon: React.ReactNode; ativa?: boolean };
                  type Mae = { label: string; href: string; icon: React.ReactNode; area: string; ativo?: boolean; exact?: boolean; contador?: number };
                  // A janela de uma tela com filhas: a própria tela no alto, depois as filhas.
                  // O número da mãe (os Chamados) vai com ela na janela; o grupo mostra a soma (26/11/2026, melhoria-871).
                  const telasDaMae = (mae: Mae, filhas: Filha[]): TelaDoPainel[] => [
                    { label: mae.label, href: mae.href, icon: mae.icon, ativa: mae.ativo, contador: mae.contador },
                    ...filhas.map((f) => ({ label: f.label, href: f.href, icon: f.icon, ativa: f.ativa })),
                  ];
                  const itemComFilhas = (chave: string, mae: Mae, filhas: Filha[]) =>
                    filhas.length === 0 ? (
                      <NavItem key={chave} href={mae.href} exact={mae.exact} ativo={mae.ativo} icon={mae.icon} label={mae.label} contador={mae.contador} area={mae.area} />
                    ) : (
                      <ItemComJanela key={chave} label={mae.label} icon={mae.icon} area={mae.area} telas={telasDaMae(mae, filhas)} contador={mae.contador} />
                    );
                  // A mãe e as filhas de uma tela do menu: as telas que vieram dela
                  // (`telaMae`) e as de dentro que têm entrada no menu (`subTelas`).
                  const partesDaEntrada = (e: EntradaDoMenu<SectorModule>): { mae: Mae; filhas: Filha[] } => {
                    const subs = subTelas(e.tela.code);
                    // A ordem de dentro escolhida no organizador (09/11/2026), por menu.
                    const filhas: Filha[] = pelaOrdem([
                      ...e.filhas.map((f) => ({ chave: f.code, label: f.label, href: f.href, icon: <ModuleIcon code={f.code} /> })),
                      ...subs.map((s) => ({ chave: `sub:${s.label}`, label: s.label, href: s.href, icon: s.icon, ativa: s.ativa })),
                    ], (f) => f.chave, ordemDoMenu?.dentro?.[e.tela.code] ?? []).filter((f) => !(ordemDoMenu?.ocultasDentro?.[e.tela.code] ?? []).includes(f.chave));
                    const href = e.tela.code === "contabil_sped" ? linkDoContabil : e.tela.href;
                    const mae: Mae = { label: e.tela.code === "contabil_sped" ? contabil.passos[0].label : e.tela.label, href, icon: e.tela.code === "contabil_sped" ? <Icone nome={contabil.passos[0].icone} /> : <ModuleIcon code={e.tela.code} />, area: areaDe(e.tela.code), ativo: ativaSemFilha(e.tela.code, subs), exact: e.tela.href === "/sped-fiscal/motor", contador: e.tela.code === "helpdesk" ? novosChamados : e.tela.code === "atendimento" ? novosAtendimentos : e.tela.code === "portal_solicitacoes" ? novasSolicitacoes : e.tela.code === "societario_avisos" ? novosAvisosDaJunta : undefined };
                    return { mae, filhas };
                  };
                  const entrada = (e: EntradaDoMenu<SectorModule>) => {
                    if (e.tela.code === "contabil_sped") {
                      const area = areaDe(e.tela.code);
                      return (
                        <Fragment key={e.tela.code}>
                          <ItemComJanela label={GRUPO_LANCAMENTOS_DOMINIO} icon={<Icone nome={ICONE_DO_GRUPO_CONTABIL} />} area={area} telas={contabil.passos.map((t) => ({ label: t.label, href: t.href, icon: <Icone nome={t.icone} />, ativa: t.ativa }))} />
                          <NavItem href={contabil.contribuicoes.href} ativo={contabil.contribuicoes.ativa} icon={<ModuleIcon code={e.tela.code} />} label={contabil.contribuicoes.label} area={area} />
                        </Fragment>
                      );
                    }
                    const { mae, filhas } = partesDaEntrada(e);
                    return itemComFilhas(e.tela.code, mae, filhas);
                  };

                  // O SPED do Fiscal no jeito do SPED Generator (04/12/2026, MIG-1056,
                  // menu A): Progresso solto e os grupos Dados, SPED, Contribuições,
                  // Entrega e Operação (`menuDoFiscal`). As telas do SPED levam a
                  // empresa e a competência escolhidas, como o item SPED levava.
                  const comRecorte = (href: string) => {
                    if (!href.startsWith(CAMINHO_DO_SPED)) return href;
                    const [caminho, busca = ""] = href.split("?");
                    const q = new URLSearchParams(busca);
                    for (const campo of ["empresa", "competencia"]) { const valor = params.get(campo); if (valor) q.set(campo, valor); }
                    return q.size ? `${caminho}?${q}` : caminho;
                  };
                  const acesa = telaAtivaDoFiscal([...(menuFiscal.progresso ? [menuFiscal.progresso] : []), ...menuFiscal.grupos.flatMap((g) => g.telas)], pathname, params);
                  const itemSped = (
                    <>
                      {menuFiscal.progresso && (
                        <NavItem key="sped:progresso" href={menuFiscal.progresso.href} exact ativo={acesa === menuFiscal.progresso.href} icon={<Icone nome={menuFiscal.progresso.icone} />} label={menuFiscal.progresso.label} area="fiscal" />
                      )}
                      {menuFiscal.grupos.map((g) => (
                        <ItemComJanela
                          key={`sped:${g.label}`}
                          label={g.label}
                          icon={<Icone nome={g.icone} />}
                          area="fiscal"
                          telas={g.telas.map((t) => ({ label: t.label, href: comRecorte(t.href), icon: <Icone nome={t.icone} />, ativa: acesa === t.href }))}
                        />
                      ))}
                    </>
                  );

                  // O menu do Contábil por rotina (18/12/2026, MEL-1466): o Contábil Core
                  // solto e os grupos Rotina do mês, Conciliação, Relatórios e Obrigações.
                  const acesaNoContabil = telaAtivaDoContabil(menuContabil, pathname, params);
                  const itemContabil = (
                    <>
                      {menuContabil.core && (
                        <NavItem key="contabil:core" href={comRecorteDoContabil(menuContabil.core.href, params)} exact ativo={acesaNoContabil === menuContabil.core.href} icon={<Icone nome={menuContabil.core.icone} />} label={menuContabil.core.label} area={areaDe("contabil_core")} />
                      )}
                      {menuContabil.grupos.map((g) => (
                        <ItemComJanela
                          key={`contabil:${g.label}`}
                          label={g.label}
                          icon={<Icone nome={g.icone} />}
                          area={areaDe("contabil_core")}
                          telas={g.telas.map((t) => ({ label: t.label, href: comRecorteDoContabil(t.href, params), icon: <Icone nome={t.icone} />, ativa: acesaNoContabil === t.href }))}
                        />
                      ))}
                    </>
                  );

                  return <>{itemSped}{itemContabil}{blocosDoMenu.map((b) => {
                    if (b.tipo === "solta") return entrada(b.entrada);
                    // O grupo: a janela com todas as telas dele, a mãe antes das filhas.
                    const telas = b.entradas.flatMap((e) => {
                      const { mae, filhas } = partesDaEntrada(e);
                      return telasDaMae(mae, filhas);
                    });
                    const hrefDoGrupo = `/setor/${activeSector.code}/grupo/${slugDoGrupo(b.grupo)}`;
                    return (
                      <ItemComJanela
                        key={b.grupo}
                        label={b.grupo}
                        icon={<Icone nome={ICONE_DO_GRUPO[b.grupo]} />}
                        area={areaDoBloco(b)}
                        telas={telas}
                        verTudo={{ href: hrefDoGrupo, rotulo: "Ver as telas do grupo" }}
                      />
                    );
                  })}
                  {/* A Agenda no bloco do setor (04/12/2026, MEL-1062): não é módulo,
                      então não passa pelo organizador; fica no fim do bloco. */}
                  {telasNoSetor.includes("agenda") && telasDoGeral.includes("agenda") && (
                    <NavItem href="/agenda" icon={<CalendarDays size={16} />} label="Agenda" area="marca" />
                  )}</>;
                })()}
              </>
            ) : (
              <>
                <TituloDoBloco nome="Geral" primeiro>
                  <p className="c41-rotulo px-2.5 pb-1.5">
                    Geral
                  </p>
                </TituloDoBloco>
                <NavItem href="/home" icon={<Home size={16} />} label="Início" area="marca" />
                <NavItem href="/tarefas" icon={<CalendarCheck size={16} />} label="Meu dia" area="marca" />
                {itensDoGeral()}

                <TelasFixadas telas={telasFixadas} />

                {sectors.length > 0 && (
                  <>
                    <TituloDoBloco nome="Meus setores">
                      <p className="c41-rotulo px-2.5 pt-4 pb-1.5">
                        Meus setores
                      </p>
                    </TituloDoBloco>
                    {/* Sem painel ao lado: o clique entra no ambiente do setor
                        (decisão de 30/09 — as telas de todos os setores juntas
                        poluíam a vista de quem tem acesso a todos). */}
                    {sectors.map((s) => (
                      <SectorNavItem
                        key={s.code}
                        label={s.label}
                        icon={<IconeDoSetor setor={s} />}
                        onEntrar={() => trocarSetor(s.code, appDomain, sectorHostSuffix)}
                      />
                    ))}
                  </>
                )}
              </>
            )}
          </nav>

        </aside>
      </ProvedorDaFaixa>

      {/* A alça de recolher e mostrar o menu (16/11/2026, melhoria-697, estilo
          5 do artefato "Alça do menu lateral"): saiu do cabeçalho e fica na
          borda do menu, no meio da altura. Em repouso, um traço fino na cor da
          marca; no mouse ou no Tab, cresce, mostra a seta e a borda inteira
          acende. Mora numa coluna de largura zero ao lado da lateral, e não
          dentro dela: o `overflow-hidden` da transição cortaria a metade de
          fora. Só no computador; na gaveta o hambúrguer continua.
          `z-50`, o mesmo da lateral: item de flex respeita o z-index mesmo
          sem `position`, e com menos a lateral cobria a metade de dentro da
          alça no hover. Vem depois dela no DOM, então ganha o empate; os
          diálogos, também z-50 e no fim do body, continuam por cima. */}
      <div className={`${SO_NA_COLUNA} relative z-50 w-0 flex-shrink-0`}>
        <button
          type="button"
          onClick={alternarMenu}
          aria-label={menuRecolhido ? "Expandir o menu lateral" : "Recolher o menu lateral"}
          data-dica={menuRecolhido ? "Expandir o menu" : "Recolher o menu"}
          aria-expanded={!menuRecolhido}
          aria-controls="menu-lateral"
          className="peer group/alca absolute z-10 left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 grid place-items-center h-9 w-1.5 rounded-full bg-brand opacity-55 text-on-brand cursor-pointer transition-[width,border-radius,opacity,background-color] duration-150 motion-reduce:transition-none before:absolute before:-inset-x-2.5 before:-inset-y-1 before:content-[''] hover:w-6 hover:rounded-lg hover:opacity-100 hover:bg-brand-solid focus-visible:w-6 focus-visible:rounded-lg focus-visible:opacity-100 focus-visible:bg-brand-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          <ChevronLeft
            size={14}
            strokeWidth={2.6}
            aria-hidden
            className={`opacity-0 transition-[opacity,rotate] duration-150 motion-reduce:transition-none group-hover/alca:opacity-100 group-focus-visible/alca:opacity-100 ${menuRecolhido ? "rotate-180" : ""}`}
          />
        </button>
        {/* A borda do menu acende inteira junto com a alça. Vem depois do botão (o `peer-*` pede isso)
            e por isso pintaria por cima dele: o `z-10` do botão deixa a seta na frente da linha (bug-722). */}
        <span aria-hidden className="pointer-events-none absolute inset-y-0 -left-px w-px bg-brand opacity-0 transition-opacity duration-150 peer-hover:opacity-100 peer-focus-visible:opacity-100" />
      </div>

      {/* ── Main area ── */}
      {/* O brilho mora aqui, e não no <main> (05/10, opção A da revisão de
          fundo): começa no topo da janela, atrás do cabeçalho aberto, e fica
          parado quando a página rola. */}
      <div className="c41-atmosfera flex flex-col flex-1 min-w-0 overflow-hidden">
        {/* Topbar */}
        <header
          // `z-40`: os menus do topo (perfil, ajuda) abrem por cima da faixa da
          // empresa logo abaixo, que tem `z-30` para as listas dela cobrirem a tela.
          className={`relative z-40 h-[60px] flex-shrink-0 flex items-center gap-3 border-b px-4 lg:px-6 transition-colors ${
            rolou || grupoDaTela ? "border-border" : "border-transparent"
          }`}
        >
          {/* A linha da área de uso fechando o cabeçalho (28/10/2026), como a
              do Omie: diz em que área a tela aberta está, de longe. */}
          {grupoDaTela && <span aria-hidden data-linha-da-area className="absolute inset-x-0 -bottom-px h-[3px] bg-grupo" />}
          {/* 40px de alvo (era o ícone, 20px) e `-ml-2` para o ícone seguir
              onde estava; diz se a gaveta está aberta (07/10/2026). */}
          <IconButton
            size="xl"
            onClick={() => setMobileOpen(true)}
            aria-label="Abrir menu"
            aria-expanded={mobileOpen}
            aria-controls="menu-lateral"
            className={`${SO_NA_GAVETA} -ml-2`}
          >
            <Menu size={20} />
          </IconButton>
          {/* O botão de recolher o menu, que ficava aqui desde 08/10/2026,
              virou a alça na borda da lateral (16/11/2026, melhoria-697). */}
          <div className="flex-1 min-w-0 flex items-center gap-3">
            {/* Onde estou: o escritório e o setor ativo, que o cartão embaixo
                da logo mostrava até a busca ficar com o lugar dele (02/10). */}
            {/* Clicar nele abre a troca de setor e escritório (02/10/2026). */}
            <button
              type="button"
              onClick={() => setTrocaAberta(true)}
              disabled={!podeTrocar}
              data-dica={podeTrocar ? "Trocar setor ou escritório" : undefined}
              className="hidden lg:flex items-center gap-2 min-w-0 text-ui rounded-md -ml-1.5 px-1.5 py-1 transition-colors enabled:hover:bg-surface-hover disabled:cursor-default"
            >
              <AvatarImage src={tenantAtual?.logoUrl ?? null} name={tenantAtual?.name ?? "—"} size={22} shape="lg" fontSize={10} />
              <span className="font-medium text-fg truncate">{tenantAtual?.name ?? "—"}</span>
              {activeSector ? (
                <>
                  <span aria-hidden className="text-fg-muted">·</span>
                  <span className="inline-flex items-center gap-1.5 text-fg-secondary whitespace-nowrap">
                    {/* O símbolo do setor, na cor dele (04/12/2026, MEL-1061). */}
                    <SimboloDoSetor setor={activeSector} cor={activeSector.color} tamanho="xs" />
                    {activeSector.label}
                  </span>
                </>
              ) : sectors.length > 1 ? (
                <>
                  <span aria-hidden className="text-fg-muted">·</span>
                  <span className="text-fg-muted whitespace-nowrap">Todos os setores</span>
                </>
              ) : null}
              {podeTrocar && <ChevronDown size={13} aria-hidden className="flex-shrink-0 text-fg-muted" />}
            </button>
            {/* A área de uso da tela aberta (28/10/2026), como a aba do Omie: leva
                à página da área, com todas as telas dela que a pessoa abre. */}
            {grupoDaTela && (
              <Link
                href={`/area/${grupoDaTela}`}
                data-dica={`Todas as telas de ${GRUPOS[grupoDaTela].rotulo}`}
                className="hidden lg:inline-flex items-center rounded-full bg-grupo-solid text-on-brand text-helper font-semibold px-2.5 py-0.5 whitespace-nowrap transition-opacity hover:opacity-90"
              >
                {GRUPOS[grupoDaTela].rotulo}
              </Link>
            )}
            {/* A busca do topo é a do celular; no computador ela mora na
                lateral — no campo, com o menu aberto, ou na lupa da faixa de
                ícones (14/10/2026; até ali, recolhido, ela vinha para cá). */}
            <div className="flex-1 min-w-0 lg:hidden">
              <GlobalSearch telas={telasNavegaveis} atalho={!telaGrande} />
            </div>
          </div>

          {/* No celular (04/12/2026, BUG-1075): os ícones mais juntos, o tema
              num botão só e a engrenagem dentro do menu do perfil. Com tudo à
              vista, a fileira passava dos 375 px e a lupa da busca, à
              esquerda dela, encolhia a zero em todas as telas. */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 flex-shrink-0">
            {/* A Academia (10/11/2026, pedido do Kauan): o chapéu de formatura
                antes do tema, com o painel do mês. A pílula da sequência de
                dias (Fase 2) entra pelo `selo` do `AcademiaNoTopo`. */}
            {academiaLigada && <AcademiaNoTopo naAcademia={pathname === "/academia" || pathname.startsWith("/academia/")} sequencia={academiaSequencia} />}
            <ThemeToggle />
            {/* Ajuda (30/09): o caminho curto para a central /ajuda, ao lado de
                notificação, configurações e perfil. Desde 05/10 a setinha ao
                lado do "?" leva à central sem passar pelo artigo da tela. */}
            <BotaoDeAjuda linkDaTela={artigoDaTela ? linkDaAjuda : null} naAjuda={naAjuda} />
            <NotificationBell unreadCount={unreadCount} />
            {/* Configurações saiu do rodapé da sidebar para o topo, só o ícone,
                ao lado de notificação e perfil (pedido de 30/09). Admin cai na
                administração do workspace; os outros, na própria conta. */}
            {/* O `IconButton` com `href` (07/10/2026), no lugar da cópia à mão
                do `framed lg`. */}
            <IconButton
              href={canOpenAdmin ? "/admin" : "/configuracoes"}
              variant="framed"
              size="lg"
              active={emConfiguracoes}
              aria-label="Configurações"
              data-dica="Configurações"
              aria-current={emConfiguracoes ? "page" : undefined}
              className="max-sm:hidden"
            >
              <Settings size={16} />
            </IconButton>
            <ProfileMenu
              configuracoesDoEscritorio={canOpenAdmin}
              name={profileName}
              roleLabel={profileRoleLabel}
              photoUrl={profilePhotoUrl}
              tenants={accessibleTenants}
              currentTenantId={tenantId}
              sectors={sectors}
              activeSector={activeSector?.code ?? null}
              onTrocar={() => setTrocaAberta(true)}
            />
            <TrocaDeContexto
              open={trocaAberta}
              onClose={() => setTrocaAberta(false)}
              tenants={accessibleTenants}
              currentTenantId={tenantId}
              sectors={sectors}
              activeSector={activeSector?.code ?? null}
              appDomain={appDomain}
              sectorHostSuffix={sectorHostSuffix}
            />
          </div>
        </header>

        {/* No `Aviso` de perigo (15/10/2026), na largura da página: era uma
            faixa vermelha desenhada à mão, de ponta a ponta. */}
        {subscriptionReadOnly && (
          <div className="flex-shrink-0 w-full max-w-[1440px] mx-auto px-6 pt-4">
            <Aviso tom="perigo" className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 text-center">
              Assinatura pendente — este workspace está em modo somente leitura.{" "}
              {/* Em MANAGED a tela /assinatura dá 404 (é a 41 Tech quem administra),
                  então o link viraria um beco sem saída — vira instrução de contato.
                  Revisão de 05/10: botão não é link — era texto sublinhado na faixa. */}
              {canSelfRegularizeSubscription ? (
                <Button href="/assinatura" variant="secondary" size="xs">
                  Regularizar assinatura
                </Button>
              ) : (
                <span className="font-medium">Entre em contato com a 41 Tech.</span>
              )}
            </Aviso>
          </div>
        )}

        {faixaDoFoco}

        {/* Page content */}
        {/* O `relative` faz do <main> o bloco de contenção dos elementos com
          `position: absolute` da página (o campo de arquivo escondido com
          `sr-only`, por exemplo). Sem ele, o elemento escapava da rolagem de
          dentro e esticava a página: no detalhe do processo do portal, a tela
          inteira rolava e o casco subia junto (relato do Kauan, 08/10/2026). */}
        <main
          id="conteudo"
          tabIndex={-1}
          className="c41-cor-da-area scroll-y scroll-gutter-stable relative flex-1 overflow-y-auto focus-visible:shadow-none"
          onScroll={(e) => setRolou(e.currentTarget.scrollTop > 0)}
        >
          {/* Anota a tela aberta como recente (no navegador) — é o que o Ctrl+K
              oferece antes de a pessoa digitar. */}
          <RegistroDeTelasRecentes />
          {/* Os filtros da tela navegam sem recarregar e acendem a barra
              fina do topo enquanto a lista nova chega (09/11/2026). */}
          <ProvedorDaAtualizacao>{children}</ProvedorDaAtualizacao>
        </main>
      </div>
    </div>
  );
}
