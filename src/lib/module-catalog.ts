// Catálogo de módulos — vive em código porque um módulo só existe quando a tela
// dele existe de verdade. O que é dinâmico por tenant é só o "ligado/desligado"
// (tabela TenantModule, ver src/lib/modules.ts).
//
// ─── Ícone e grupo (17/09) ───────────────────────────────────────────────────
//
// Até aqui um módulo era só código, rótulo e setor, e a sidebar desenhava os 15
// do BPO com o mesmo ícone, numa lista única — 15 linhas iguais, que é o mesmo
// que nenhuma pista. Ícone e grupo são dado do catálogo, não decisão de cada
// tela: assim a sidebar, o hub do setor e o que vier depois separam igual, e
// módulo novo já nasce no lugar certo.
//
// O `icon` é um nome de ícone do lucide, fechado em união de tipo: o mapa que
// desenha (`src/components/shared/ModuleIcon.tsx`) é `Record<IconeDeModulo, …>`,
// então esquecer de mapear um nome novo não compila.
//
// O grupo também é união de tipo, e a ordem na tela é a de `ORDEM_DOS_GRUPOS` —
// não a ordem deste arquivo. Rótulo de grupo se repete entre setores quando
// quer dizer a mesma coisa ("Cadastros" no BPO e no Recrutamento), e é por isso
// que a ordem é global.

export type IconeDeModulo =
  | "AlarmClock"
  | "ArrowLeftRight"
  | "BadgeCheck"
  | "BookOpen"
  | "Bot"
  | "Briefcase"
  | "Building2"
  | "Calculator"
  | "CalendarClock"
  | "ChartColumn"
  | "ChartLine"
  | "ChartPie"
  | "CheckCheck"
  | "ClipboardList"
  | "Clock"
  | "DatabaseBackup"
  | "FileSpreadsheet"
  | "Factory"
  | "FolderOpen"
  | "Fuel"
  | "Funnel"
  | "GraduationCap"
  | "HandCoins"
  | "IdCard"
  | "Inbox"
  | "KeyRound"
  | "Landmark"
  | "MessageCircle"
  | "MessageSquareWarning"
  | "MessagesSquare"
  | "Package"
  | "FileSignature"
  | "Network"
  | "Receipt"
  | "ReceiptText"
  | "Ruler"
  | "ShieldCheck"
  | "SquarePen"
  | "Star"
  | "Stethoscope"
  | "Target"
  | "Ticket"
  | "TrendingUp"
  | "UserRoundCheck"
  | "UserRoundPlus"
  | "UserSearch"
  | "Users"
  | "Workflow";

export type GrupoDeModulo =
  | "Operação"
  | "Fechamento"
  | "Finanças"
  | "Seleção"
  | "Pessoas"
  | "Jornada"
  | "Contas"
  | "Prospecção"
  | "Cliente"
  | "Atendimento"
  | "Documentos"
  | "Vendas e notas"
  | "Compras"
  | "Apuração"
  | "Conferência"
  | "Regularização"
  | "Prazos"
  | "Desenvolvimento"
  | "Relatórios"
  | "Estoque"
  | "Produção"
  | "Automação"
  | "Inteligência artificial"
  | "Cadastros"
  | "Apoio";

/**
 * A ordem dos grupos em qualquer lista de módulos.
 *
 * Começa pelo que se usa todos os dias e termina no que se consulta de vez em
 * quando: operação, depois dinheiro, depois resultado, e por último cadastro e
 * apoio. Um setor mostra só os grupos que tem.
 */
export const ORDEM_DOS_GRUPOS: readonly GrupoDeModulo[] = [
  "Operação",
  // A Prévia de fechamento do BPO (05/12/2026, MIG-1084): um grupo só dela,
  // que o BPO põe no alto do menu (`ORDEM_DO_MENU_DO_SETOR`).
  "Fechamento",
  // As Finanças do BPO (06/12/2026, MEL-1150, menu A): o módulo Finanças do
  // Omie num grupo só, no lugar de Contas, Banco e caixa e Resultado.
  "Finanças",
  "Seleção",
  "Pessoas",
  "Jornada",
  "Contas",
  // Antes de "Cliente": primeiro quem ainda vai ser cliente (05/10/2026).
  "Prospecção",
  "Cliente",
  "Atendimento",
  "Documentos",
  // Vendas e notas do BPO (06/12/2026, MEL-1150): os módulos "Vendas e NF-e" e
  // "Serviços e NFS-e" do Omie. Era "Documentos" no BPO.
  "Vendas e notas",
  // Compras do BPO (06/12/2026, MEL-1150): o módulo "Compras, Estoque e
  // Produção" do Omie, lado das compras.
  "Compras",
  "Apuração",
  "Conferência",
  // Era "Licenças" até 09/11/2026: Licenças e Certidões, no Societário.
  "Regularização",
  "Prazos",
  "Desenvolvimento",
  "Relatórios",
  // O Estoque do Omie (04/12/2026, MEL-1065): saiu de Relatórios e é tela solta
  // do BPO, com um grupo só dela. Logo depois de Relatórios para, com as cores
  // juntas, ficar ao lado de Emitir NFS-e (a área fiscal vem depois da financeira).
  "Estoque",
  // A Produção do BPO (08/12/2026, FUN-1227): o lado da produção do módulo
  // "Compras, Estoque e Produção" do Omie, um grupo só dela, logo depois do
  // Estoque, como no Omie.
  "Produção",
  "Automação",
  "Inteligência artificial",
  "Cadastros",
  "Apoio",
];

/** O ícone de cada grupo — a sidebar mostra o grupo, e o grupo leva à tela filtrada. */
export const ICONE_DO_GRUPO: Record<GrupoDeModulo, IconeDeModulo> = {
  Operação: "Workflow",
  Fechamento: "Calculator",
  Finanças: "Landmark",
  Seleção: "Briefcase",
  Pessoas: "IdCard",
  Jornada: "Clock",
  Contas: "Receipt",
  Prospecção: "Funnel",
  Cliente: "Users",
  Atendimento: "MessageCircle",
  Documentos: "ReceiptText",
  "Vendas e notas": "ReceiptText",
  Compras: "ClipboardList",
  Apuração: "FileSpreadsheet",
  Conferência: "CheckCheck",
  Regularização: "BadgeCheck",
  Prazos: "AlarmClock",
  Desenvolvimento: "GraduationCap",
  Relatórios: "ChartPie",
  Estoque: "Package",
  Produção: "Factory",
  Automação: "Workflow",
  "Inteligência artificial": "Bot",
  Cadastros: "Building2",
  Apoio: "BookOpen",
};

/**
 * A ordem do menu de um setor, quando o setor pediu uma ordem dele (09/11/2026,
 * pedido do Kauan): a base que vale antes da ordem escolhida no "Organizar
 * menu". Os grupos que não estão na lista vêm depois, na ordem de
 * `ORDEM_DOS_GRUPOS`. Cada grupo aqui é um bloco do menu — um grupo de uma tela
 * só vira tela avulsa.
 *
 * - Tech: Orquestrador, Produtividade, Ceci, Chamados e Certificados digitais.
 *   O Controle interno não entra: fica no Geral, no lugar dos Quadros
 *   (`MODULO_NO_LUGAR_DOS_QUADROS`). As Entregas da Tech saíram daqui em
 *   16/11/2026 (melhoria-706): são uma visão do Controle interno, e o grupo
 *   Desenvolvimento ficou sem tela no menu do setor.
 * - Societário: Operação, Regularização, Exigências e prazos, Relatórios e
 *   Tarefas automáticas (era Hub de robôs).
 * - BPO (05/12/2026, MIG-1084, menu A): a Prévia de fechamento solta no alto,
 *   antes dos grupos, como o "Financeiro" do SPED Generator. Desde 06/12/2026
 *   (MEL-1150, menu A do paralelo com o Omie) os grupos são os módulos do
 *   Omie, nesta ordem: Finanças, Vendas e notas, Estoque do cliente,
 *   Produção (08/12/2026, FUN-1227), Relatórios e Cadastros. O "Cliente" (Pendências, Conversa e Aprovações)
 *   só aparece com Solicitações desligada, e fica antes de Cadastros. A
 *   ordem do BPO vence as cores juntas (`ORDEM_DO_SETOR_VENCE_AS_CORES`).
 * - Gestão (05/12/2026, MEL-1126): o Painel de Gestão no alto, solto (as abas
 *   ficam dentro da tela), e logo depois os Indicadores de RH, também soltos.
 *   "Relatórios" deixou de ser um grupo de duas telas.
 */
export const ORDEM_DO_MENU_DO_SETOR: Readonly<Record<string, readonly GrupoDeModulo[]>> = {
  tech: ["Operação", "Relatórios", "Inteligência artificial", "Atendimento", "Documentos"],
  societario: ["Operação", "Regularização", "Prazos", "Relatórios", "Automação"],
  bpo: ["Fechamento", "Finanças", "Vendas e notas", "Compras", "Estoque", "Produção", "Relatórios", "Cliente", "Cadastros"],
  gestao: ["Relatórios", "Pessoas"],
  // O DP com a sua ordem (09/12/2026, MEL-1280, escolha MENU-DP A da página de
  // opções do DP): o dia a dia em cima, Relatórios antes dos Cadastros e os
  // Cálculos (Apoio) soltos no fim.
  dp: ["Operação", "Pessoas", "Jornada", "Desenvolvimento", "Relatórios", "Cadastros", "Apoio"],
};

/**
 * A ordem das telas dentro dos grupos de um setor, quando ela não é a do
 * catálogo (06/12/2026, MEL-1150): em Finanças do BPO, a do menu Finanças do
 * Omie — contas a pagar e a receber, lançamentos e cobrança, depois a
 * conciliação e o fluxo de caixa, e a DRE por último. A ordem escolhida no
 * "Organizar menu" vem por cima desta. Tela que não está na lista fica depois,
 * na ordem do catálogo.
 *
 * No DP (07/12/2026, MIG-1173, etapa 1 do DP único), as telas do DP 2 e as do
 * DP atual que ficam por enquanto, na ordem do ciclo do colaborador: o Painel,
 * a Competência e o eSocial na Operação; em Pessoas, os Colaboradores (a lista
 * única, decisão 1), as Férias, o 13º e as Rescisões (a Admissão e os
 * Afastamentos do DP atual saíram na etapa 5). O Quadro de pessoal, que vinha por último, juntou-se aos
 * Colaboradores na etapa 2.
 *
 * Os Cadastros na ordem de uso (09/12/2026, MEL-1280, MENU-DP A): a
 * Configuração da empresa, as Convenções coletivas e as Rubricas. As Tabelas
 * oficiais saíram do menu (X2): moram na aba Tabelas dos Cálculos.
 */
export const ORDEM_DAS_TELAS_DO_SETOR: Readonly<Record<string, readonly string[]>> = {
  dp: [
    "dp2_painel",
    "dp2_competencia",
    "dp2_esocial",
    "dp2_colaboradores",
    "dp2_ferias",
    "dp2_decimo",
    "dp2_rescisoes",
    "dp2_indicadores",
    "dp2_configuracao",
    "dp2_convencoes",
    "dp2_rubricas",
  ],
  bpo: [
    "bpo_contas_pagar",
    "bpo_contas_receber",
    "bpo_lancamentos",
    "bpo_cobranca",
    "bpo_conciliacao",
    "bpo_pro_frotas",
    "bpo_fluxo_caixa",
    "bpo_dre",
    "bpo_emitir_nfse",
    "bpo_notas_emitidas",
    "bpo_pedidos_venda",
    "bpo_contratos",
    "bpo_tabela_dinamica",
    "bpo_painel_carteira",
  ],
};

/**
 * Os setores cuja ordem própria (`ORDEM_DO_MENU_DO_SETOR`) vence as "cores
 * juntas" do menu (28/10/2026). No BPO (06/12/2026, MEL-1150), os grupos
 * seguem a ordem dos módulos do Omie, e Relatórios vem depois do Estoque do
 * cliente mesmo sendo da cor de Finanças. Nos outros setores, as cores juntas
 * continuam valendo sobre a ordem do setor.
 */
export const ORDEM_DO_SETOR_VENCE_AS_CORES: ReadonlySet<string> = new Set(["bpo"]);

/**
 * As telas cujas filhas (`telaMae`) ficam só nas abas da própria tela, e não
 * no menu (06/12/2026, MEL-1150, seção 4 A do paralelo com o Omie): a DRE
 * aparecia duas vezes, como quatro filhas no menu e como quatro abas na tela
 * (MEL-704). Agora é um item só, "DRE e orçamento", e Competência, Análises e
 * Orçamento se abrem pelas abas. Com a mãe fora do menu (desligada, em outro
 * setor), a filha volta a ser tela comum, como antes.
 */
export const MAES_COM_AS_FILHAS_NAS_ABAS: ReadonlySet<string> = new Set(["bpo_dre"]);

/**
 * O módulo que ocupa o lugar dos Quadros no Geral (09/11/2026, pedido do
 * Kauan): na Tech, o item Quadros do Geral é o Controle interno — com o nome,
 * o ícone e o destaque dele —, e por isso ele sai da lista de telas do setor.
 * Desde 05/11/2026 o Quadros da Tech já levava ao Controle interno. O item se
 * chama "Quadro de tarefas" desde 25/11/2026 (melhoria-842), solto no Geral
 * logo depois de Cadastros; o nome da constante ficou.
 */
export const MODULO_NO_LUGAR_DOS_QUADROS = "tech_controle_interno";

/**
 * O grupo como valor de URL: "Banco e caixa" → `banco-e-caixa`.
 *
 * Sem acento e sem espaço porque vira segmento de rota
 * (`/setor/bpo/grupo/banco-e-caixa`). O rótulo continua sendo a fonte: quem
 * renomear um grupo muda o endereço junto, e link antigo cai no `notFound`, que
 * é melhor que abrir a tela de outro grupo — a não ser que ganhe um
 * redirecionamento no next.config (`licencas` → `regularizacao`, 09/11/2026).
 */
export function slugDoGrupo(grupo: GrupoDeModulo): string {
  return grupo
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, "-");
}

/** O grupo de um slug de URL, ou `null` quando não existe. */
export function grupoDoSlug(slug: string | null | undefined): GrupoDeModulo | null {
  if (!slug) return null;
  const alvo = slug.toLowerCase();
  return ORDEM_DOS_GRUPOS.find((g) => slugDoGrupo(g) === alvo) ?? null;
}

export type ModuleDef = {
  code: string;
  label: string;
  sectorCode: string;
  description: string;
  defaultEnabled: boolean;
  /** Nome do ícone do lucide — ver `ModuleIcon`. */
  icon: IconeDeModulo;
  /** Grupo dentro do setor; a ordem de exibição é a de `ORDEM_DOS_GRUPOS`. */
  group: GrupoDeModulo;
  /** Exibe a tela diretamente na lateral, mesmo em setores agrupados. */
  menuDireto?: boolean;
  /**
   * A tela de onde esta veio (05/11/2026, regra "Tela 1 / Tela 2" do Kauan):
   * no menu ela fica recuada logo abaixo da mãe, e não solta, e entra no grupo
   * da mãe. Com a mãe desligada (ou em outro setor), aparece como tela comum.
   */
  telaMae?: string;
  /** Módulo exclusivo do setor de origem; não permite transferência. */
  fixedSector?: boolean;
  /**
   * Tela nova, ainda só na Tech (09/12/2026, FUN-1169): o setor que vai usá-la
   * quando estiver pronta. A tela nasce com `sectorCode: "tech"` — o menu, a
   * busca e a porta da tela a tratam como tela da Tech, e ela não aparece para
   * os outros setores nem para administrador e Diretoria de fora da Tech (ver
   * src/lib/telasEscondidas.ts). Num escritório, ela é liberada quando alguém
   * liga a tela a outro setor em Configurações › Setores e módulos ("Mover
   * para…" ou "Compartilhar"). Liberada em todos, o PR troca o `sectorCode`
   * por este setor e apaga o campo. Regra em docs/TELAS-ESCONDIDAS.md.
   */
  setorDeDestino?: string;
};

/** O modo das telas fiscais na descrição (23/10/2026): real com a integração do SPED, prévia sem ela. */
const COM_O_MOTOR = "Opera o motor do SPED Generator quando a integração está configurada; sem ela, mostra a prévia de teste";
/** A área que o motor expõe só para leitura (§11 da API do Connect): as ações dela continuam no painel do motor. */
const SO_LEITURA = "Lê o motor do SPED Generator quando a integração está configurada, e as ações da área continuam no painel do motor; sem ela, mostra a prévia de teste";

export const MODULE_CATALOG: ModuleDef[] = [
  // O Financeiro da 41 (05/11/2026, decisão do Kauan — fase 1): o setor existia
  // na semente, sem tela. O BPO é o financeiro dos clientes; este é o de casa.
  {
    code: "financeiro_estoque", label: "Estoque", sectorCode: "financeiro",
    description: "Máquinas e materiais do escritório: com quem está cada um, entradas, saídas, empréstimos, reposição e conferência",
    defaultEnabled: false, icon: "Package", group: "Operação",
  },
  {
    code: "financeiro_contratos", label: "Contratos e assinaturas", sectorCode: "financeiro",
    description: "Softwares, serviços e aluguéis que o escritório paga: valor por mês, renovação e quem responde por cada um",
    defaultEnabled: false, icon: "FileSignature", group: "Contas",
  },
  {
    code: "contabil_sped", label: "SPED", sectorCode: "contabil",
    description: "De-para e lançamentos de entrada para a Domínio, e o EFD Contribuições gerado pelo motor do SPED",
    defaultEnabled: true, icon: "FileSpreadsheet", group: "Operação", menuDireto: true,
  },
  {
    // Planejamento tributário (05/11/2026): o simulador do Connect Tributário (motor R_4.1),
    // trazido para o Connect. Nasce desligado; o escritório liga em Admin › Módulos.
    code: "contabil_planejamento", label: "Planejamento tributário", sectorCode: "contabil",
    description: "Avaliações que comparam Simples, Simples híbrido, Presumido e Real de 2027 a 2033, com relatório para o cliente",
    defaultEnabled: false, icon: "Landmark", group: "Apuração", menuDireto: true,
  },
  {
    // A apuração trimestral de IRPJ e CSLL (18/12/2026, FUN-900): presumido e
    // real trimestral, com a memória de cálculo e o DARF calculado (não emite).
    // Nasce desligado; o escritório liga em Configurações › Setores e módulos.
    code: "contabil_apuracao_irpj_csll", label: "Apuração de IRPJ e CSLL", sectorCode: "contabil",
    description: "Apura o IRPJ e a CSLL do trimestre pelo lucro presumido ou pelo lucro real, com a memória de cálculo e os DARFs a pagar",
    defaultEnabled: false, icon: "Calculator", group: "Apuração", menuDireto: true,
  },
  {
    // A revisão do fechamento (05/11/2026): o AudTool dentro do Connect, com o
    // motor em src/lib/revisao-contabil e o desenho em docs/REVISAO-CONTABIL.md.
    code: "contabil_revisao", label: "Revisão do fechamento", sectorCode: "contabil",
    description: "Confere balancete, razão, faturamento e guias do fechamento de cada empresa e aponta as inconsistências por item do manual de conferência",
    defaultEnabled: false, icon: "CheckCheck", group: "Conferência", menuDireto: true,
  },
  {
    // Balancete e razão (18/12/2026, FUN-1463): a Domínio continua o livro
    // oficial; o Contábil importa o balancete e o razão do mês e consulta aqui
    // o saldo e o razão de uma conta sem abrir a Domínio.
    code: "contabil_balancete", label: "Balancete e razão", sectorCode: "contabil",
    description: "Importa o balancete e o razão exportados da Domínio, por empresa e competência, e mostra o saldo e o razão de cada conta",
    defaultEnabled: true, icon: "Calculator", group: "Relatórios", menuDireto: true,
  },
  {
    // O Contábil Core (09/11/2026): extrato, regras, NEO e arquivo do Domínio,
    // trazidos de dev41tech/contabil-core por blocos (docs/CONTABIL-CORE.md).
    // Fica desligado até a virada do Bloco A, com a carga dos dados de produção.
    code: "contabil_core", label: "Contábil Core", sectorCode: "contabil",
    description: "Importa extratos, classifica as transações em lançamentos pelas regras (NEO) e gera o arquivo de importação do Domínio",
    defaultEnabled: false, icon: "BookOpen", group: "Operação", menuDireto: true,
  },
  {
    // O razão próprio (18/12/2026, onda 3 do Contábil, MEL-894 e FUN-893): o
    // plano de contas único, os lançamentos manuais em lote, os históricos e
    // lançamentos padrão e a exportação do período para a Domínio, que segue
    // recebendo tudo até o fim dos testes dos setores. Nasce desligado.
    code: "contabil_lancamentos", label: "Lançamentos contábeis", sectorCode: "contabil",
    description: "Plano de contas único, lançamentos manuais em lote com débito e crédito, históricos e lançamentos padrão, e o arquivo do período para a Domínio",
    defaultEnabled: false, icon: "SquarePen", group: "Operação", menuDireto: true,
  },
  {
    // A consulta do razão próprio (18/12/2026, FUN-893): saldo por conta e o
    // razão de uma conta no mês, a partir dos lançamentos do Connect.
    code: "contabil_razao", label: "Razão e saldos", sectorCode: "contabil",
    description: "Saldo de cada conta no mês e o razão de uma conta, com o saldo corrido, a partir dos lançamentos feitos no Connect",
    defaultEnabled: false, icon: "ClipboardList", group: "Relatórios", menuDireto: true,
  },
  {
    // O imobilizado (18/12/2026, FUN-1469): bens, depreciação linear do mês e o
    // lançamento no leiaute da Domínio. Nasce desligado; o escritório liga em Admin › Módulos.
    code: "contabil_imobilizado", label: "Imobilizado", sectorCode: "contabil",
    description: "Bens de cada empresa, a depreciação linear do mês, o lançamento para a Domínio e o relatório por conta",
    defaultEnabled: false, icon: "Building2", group: "Operação", menuDireto: true,
  },
  {
    // A distribuição de lucros (18/12/2026, FUN-1470): pagamentos por sócio e
    // mês, a retenção da Lei 15.270/2025 e o informe anual pelo portal.
    code: "contabil_lucros", label: "Distribuição de lucros", sectorCode: "contabil",
    description: "Lucros pagos a cada sócio por mês, a retenção de IRRF acima de R$ 50 mil no mês, o aviso do limite isento e o informe anual",
    defaultEnabled: false, icon: "HandCoins", group: "Apuração", menuDireto: true,
  },
  {
    // A carta de responsabilidade (18/12/2026, FUN-1468): o modelo do escritório,
    // o lote da carteira do Contábil e o aceite pelo portal.
    code: "contabil_carta", label: "Carta de responsabilidade", sectorCode: "contabil",
    description: "Gera em lote a carta de responsabilidade da administração do exercício, manda pelo portal pedindo o aceite e guarda a aceita nos Arquivos",
    defaultEnabled: false, icon: "FileSignature", group: "Documentos", menuDireto: true,
  },
  {
    // A conciliação de contas (18/12/2026, FUN-1471): clientes pelo Razão, com o
    // motor FIFO do ConcilPro no sentido do cliente, e as outras contas patrimoniais.
    code: "contabil_conciliacao_contas", label: "Conciliação de contas", sectorCode: "contabil",
    description: "Concilia o Razão de clientes (o recebimento abate o título mais antigo) e as contas patrimoniais contra o suporte, com a diferença",
    defaultEnabled: false, icon: "ArrowLeftRight", group: "Conferência", menuDireto: true,
  },
  {
    code: "tech_controle_interno", label: "Controle interno", sectorCode: "tech",
    description: "Lista, Kanban, histórico e resumo por pessoa dos bugs, melhorias e próximos passos da equipe Tech",
    defaultEnabled: false, icon: "ClipboardList", group: "Desenvolvimento", menuDireto: true, fixedSector: true,
  },
  {
    // Acompanhar a Ceci (lote C dos ajustes de 03/11/2026): avaliações, processamento e o que pede atenção.
    // Avulsa no menu do Tech desde 09/11/2026: saiu do grupo Desenvolvimento.
    code: "tech_ceci", label: "Ceci", sectorCode: "tech",
    description: "A IA do Connect: como a Ceci está indo, os agentes e os tetos, as respostas avaliadas, as chamadas e quem usa o chat",
    defaultEnabled: false, icon: "Bot", group: "Inteligência artificial", menuDireto: true, fixedSector: true,
  },

  {
    // Produtividade (05/11/2026, opção A da tela 7). Desde 09/11/2026 são duas
    // abas, Pessoas (a de entrada) e GitHub: o Painel com os números do time
    // saiu, a pedido do Kauan. O código do módulo continua o mesmo.
    code: "tech_github_contributions", label: "Produtividade", sectorCode: "tech",
    description: "A atividade do time no GitHub: commits, pull requests e revisões nos repositórios",
    defaultEnabled: false, icon: "ChartColumn", group: "Relatórios", menuDireto: true, fixedSector: true,
  },
  // As Entregas da Tech (`tech_entregas`, de 04/11 a 16/11/2026) saíram do
  // catálogo (16/11/2026, melhoria-706): viraram a visão Entregas do Controle
  // interno, em /controle-interno/entregas, com o gate do `tech_controle_interno`.
  // Sem migration: a linha do módulo que um escritório tenha gravada (ligado ou
  // desligado, plano, tela fixada, ordem do menu, manutenção) fica sem efeito,
  // porque tudo isso é lido a partir do catálogo. Não reaproveitar o código.
  {
    // O Orquestrador (09/11/2026; era "Ops Center"): um item só no menu desde
    // 06/12/2026 (MEL-1144), com Robôs, Sites e Apps em abas na tela.
    code: "tech_ops_center", label: "Orquestrador", sectorCode: "tech",
    description: "Robôs, apps e sites do escritório: sinal de atividade, resultados de processamento e instabilidades",
    defaultEnabled: false, icon: "Workflow", group: "Operação", menuDireto: true,
  },
  {
    // A Academia (10/11/2026, pedido do Kauan): testes de digitação, de números
    // e de lógica, com ranking do mês. É de toda a equipe (o chapéu de
    // formatura no topo, e não um item de setor); a Tech liga, desliga e
    // administra. Nasce desligada: liga depois da importação do Hub.
    code: "academia", label: "Academia", sectorCode: "tech",
    description: "Testes de digitação, de números, de lógica e de atalhos, com desafio do dia, ranking do mês e de evolução entre os colegas, Hall dos campeões e certificado para o pódio",
    defaultEnabled: false, icon: "GraduationCap", group: "Apoio", fixedSector: true,
  },
  {
    // A API do Connect (07/12/2026, FUN-1161, decisão C do FUN-1151): a leitura
    // pela chave do escritório — empresas, documentos fiscais, arquivos e
    // chamados — vem em todo plano (MODULOS_EM_TODO_PLANO); a escrita, que chega
    // na fase 2, nos planos de cima. Não são tela do menu (MODULOS_DA_API): a
    // tela é a das chaves, em Administração › Integrações › API.
    code: "api_leitura", label: "API (leitura)", sectorCode: "tech",
    description: "Integrações do escritório (n8n, Power BI, ERP) leem empresas, documentos fiscais, arquivos e chamados pela chave de API",
    defaultEnabled: true, icon: "KeyRound", group: "Automação", fixedSector: true,
  },
  {
    code: "api_escrita", label: "API (escrita)", sectorCode: "tech",
    description: "Integrações do escritório abrem e comentam chamados, enviam arquivos e movem tarefas pela chave de API, e recebem webhooks",
    defaultEnabled: false, icon: "KeyRound", group: "Automação", fixedSector: true,
  },
  {
    code: "helpdesk", label: "Chamados", sectorCode: "tech",
    description: "Helpdesk interno: solicitações dos setores, atendimento, SLA e triagem conversacional por IA",
    defaultEnabled: false, icon: "Ticket", group: "Atendimento",
  },
  {
    // Era item do menu geral até 30/09; o Kauan decidiu que é do setor novo
    // Controladoria, que cuida do atendimento do escritório. Desde 02/12/2026
    // (MIG-967) é só a avaliação dos atendentes, sobre o Atendimento próprio:
    // o histórico do Chatwoot saiu com ele. Desde 04/12/2026 (MEL-1060) está
    // fora do menu (MODULOS_FORA_DO_MENU): a avaliação é o bloco "Avaliação da
    // equipe" de Atendimento › Métricas, e /conversas leva para lá.
    code: "controladoria_conversas",
    label: "Conversas",
    sectorCode: "controladoria",
    description: "A avaliação de cada atendente nas conversas do WhatsApp do escritório, com nota de escrita e de tempo de resposta",
    defaultEnabled: true,
    icon: "MessagesSquare",
    group: "Atendimento",
  },
  {
    // A caixa do WhatsApp oficial do escritório (10/11/2026, aprovado pelo
    // Kauan): fica no menu Geral para todos; a Controladoria faz a triagem e
    // encaminha aos setores. Desligado até o número estar conectado.
    code: "atendimento",
    label: "Atendimento",
    sectorCode: "controladoria",
    description: "O WhatsApp do escritório: a triagem da Controladoria encaminha cada conversa ao setor, e toda mensagem sai assinada",
    defaultEnabled: false,
    icon: "MessageCircle",
    group: "Atendimento",
  },
  {
    // O portal como caminho único entre a 41 e o cliente (01/10): o cliente
    // abre a solicitação escolhendo o assunto, e o assunto diz o setor que
    // atende. Fica na Controladoria (atendimento) para ser ligado e desligado
    // por tenant, mas a tela é do menu Geral — cada setor atende as suas, e
    // não faz sentido entrar na Controladoria para vê-las.
    code: "portal_solicitacoes",
    label: "Solicitações dos clientes",
    sectorCode: "controladoria",
    description: "O que os clientes pedem pelo portal — documento, alteração ou qualquer outra coisa —, por assunto, com setor, responsável e prazo de resposta",
    defaultEnabled: true,
    icon: "Inbox",
    group: "Atendimento",
  },
  {
    // Arquivos (09/10/2026), no modelo do diretório do Acessórias: pastas de
    // cada empresa e internas do escritório, com o que fica compartilhado com o
    // cliente pelo portal e o que ele manda. Como as Solicitações, é do menu
    // Geral — todo setor guarda arquivo —, e a Controladoria só liga e desliga.
    code: "arquivos",
    label: "Arquivos",
    sectorCode: "controladoria",
    description: "Pastas de cada empresa e do escritório: o que a equipe guarda, o que fica compartilhado com o cliente no portal e o que ele envia",
    defaultEnabled: true,
    icon: "FolderOpen",
    group: "Documentos",
  },
  {
    // A área da Controladoria (17/12/2026, FUN-1427 a FUN-1432): o painel, os
    // reajustes a vencer, a entrada e a saída de clientes, as entregas no prazo,
    // o tempo de resposta e o relatório da diretoria. Os valores de honorário
    // só aparecem para quem também abre Contratos e honorários.
    code: "controladoria_painel",
    label: "Painel da Controladoria",
    sectorCode: "controladoria",
    description: "A situação do escritório: clientes, honorários, reajustes a vencer, entregas no prazo, tempo de resposta e o relatório mensal da diretoria",
    defaultEnabled: true,
    icon: "ChartColumn",
    group: "Relatórios",
  },
  {
    // Contratos e honorários (11/11/2026, migracao-622): a auditoria que vivia
    // no Aditiva Pronto. O robô de um PC da rede lê as pastas de contrato de
    // cada empresa, e a tela mostra o honorário de cada uma, o contrato e o
    // aditivo do ano, comparando com o Acessórias. É da Controladoria e o
    // Societário também usa ("Também em"). Desligado até a carga dos dados do
    // Aditiva e o robô apontarem para o Connect.
    code: "controladoria_honorarios",
    label: "Contratos e honorários",
    sectorCode: "controladoria",
    description: "O honorário de cada empresa lido do contrato e dos aditivos na pasta da rede, comparado com o Acessórias, e a situação do contrato e do aditivo do ano",
    defaultEnabled: false,
    icon: "FileSignature",
    group: "Conferência",
  },
  {
    // Primeiro módulo do Comercial (05/10/2026): quem quer ser cliente, vindo
    // da ficha "Quero ser cliente" do portal. Ligado por padrão — sem lead
    // chegando, a tela só explica como eles chegam. Converter o lead em empresa
    // fica para depois.
    code: "comercial_leads",
    label: "Leads",
    sectorCode: "comercial",
    description: "Quem quer ser cliente do escritório: a ficha do portal, com situação, responsável e observações da equipe",
    defaultEnabled: true,
    icon: "UserRoundPlus",
    group: "Prospecção",
  },
  {
    // Setor Tech até existir um módulo de Financeiro para onde ele vai
    // (decisão de 23/09) — o Tech segue com acesso depois da mudança.
    code: "tech_certificados",
    label: "Certificados digitais",
    sectorCode: "tech",
    description: "Vencimento dos certificados A1 dos clientes e em qual entrada do cofre está cada senha — sem arquivo e sem senha no Connect",
    defaultEnabled: false,
    icon: "KeyRound",
    group: "Documentos",
  },
  {
    code: "recrutamento_vagas",
    label: "Vagas",
    sectorCode: "recrutamento",
    description: "Vagas e processo seletivo",
    defaultEnabled: true,
    icon: "Briefcase",
    group: "Seleção",
  },
  {
    code: "recrutamento_candidatos",
    label: "Candidatos",
    sectorCode: "recrutamento",
    description: "Banco de candidatos, independente de vaga",
    defaultEnabled: true,
    icon: "UserSearch",
    group: "Seleção",
  },
  // O Quadro de pessoal (`recrutamento_colaboradores_clientes`, /colaboradores-clientes)
  // saiu do catálogo em 07/12/2026 (MIG-1173, etapa 2 do DP único, decisão 1:
  // uma lista só, a do DP, com a ficha completa): juntou-se aos Colaboradores
  // do DP (`dp2_colaboradores`), que ganharam a busca em todas as empresas, o
  // resumo da empresa e o atalho da ficha. O endereço antigo leva para lá
  // (next.config.ts), e a migration 20261208010000_dp_unico_etapa_2 passa o
  // "Também em…" da tela antiga (o Recrutamento, ponto 6 do MIG-1173) para a nova.
  {
    code: "recrutamento_whatsapp",
    label: "WhatsApp",
    sectorCode: "recrutamento",
    description: "Conversas com candidatos no número do Recrutamento, e o que o assistente passou para uma pessoa",
    defaultEnabled: false,
    icon: "MessageCircle",
    group: "Atendimento",
  },
  {
    code: "recrutamento_testes",
    label: "Testes",
    sectorCode: "recrutamento",
    description: "Testes comportamentais e de perfil aplicados a candidatos",
    defaultEnabled: true,
    icon: "ClipboardList",
    group: "Seleção",
  },
  // Admissões (`dp_colaboradores`, /admissoes, com as abas de Desligamentos e
  // Férias) e Afastamentos (`dp_afastamentos`) saíram em 07/12/2026 (MIG-1173,
  // etapa 5 do DP único): o ciclo é o das telas do DP (Colaboradores, Férias,
  // Rescisões e o S-2230 no eSocial). Os endereços antigos levam para lá
  // (next.config.ts). Horas extras, Escalas, Treinamentos e Avaliações ficam
  // (decisão 3).
  {
    code: "dp_horas_extras",
    label: "Horas extras",
    sectorCode: "dp",
    description: "Lançamentos de horas extras pendentes de aprovação",
    defaultEnabled: true,
    icon: "Clock",
    group: "Jornada",
  },
  {
    code: "dp_escalas",
    label: "Escalas",
    sectorCode: "dp",
    description: "Escala de trabalho dos próximos 30 dias",
    defaultEnabled: true,
    icon: "CalendarClock",
    group: "Jornada",
  },
  {
    code: "dp_treinamentos",
    label: "Treinamentos",
    sectorCode: "dp",
    description: "Catálogo de treinamentos, turmas e participantes",
    defaultEnabled: true,
    icon: "GraduationCap",
    group: "Desenvolvimento",
  },
  {
    code: "dp_avaliacoes",
    label: "Avaliações de desempenho",
    sectorCode: "dp",
    description: "Ciclos de avaliação por competência",
    defaultEnabled: true,
    icon: "Star",
    group: "Desenvolvimento",
  },
  // ─── DP 2 (11/11/2026, funcionalidade-621) ────────────────────────────────
  // O DP que calcula a folha. Nascia desligado (ligava-se em Admin › Módulos);
  // desde 07/12/2026 (MIG-1173, etapa 2 do DP único) nasce ligado: é o DP, e
  // o que ainda não estiver pronto se esconde por Manutenção › Bloqueio.
  // As telas de empresa seguem a faixa "Trabalhando em" (empresas/foco.ts);
  // o painel e os cadastros do escritório, não.
  //
  // No setor DP desde 07/12/2026 (MIG-1173, etapa 1 do DP único, decisão 5 do
  // Kauan): o DP atual sai e o DP 2 passa a ser o DP. As telas mudaram de setor
  // e perderam o "2" no nome; o código do módulo (`dp2_*`) ficou, para não
  // perder os módulos ligados, as telas fixadas e a ordem salva do menu. O
  // endereço perdeu o "2" em 10/12/2026 (MEL-1320): `/dp2/…` redireciona para
  // `/dp/…` (next.config.ts), e o fluxo salvo com `/dp2/…` lê o novo
  // (src/lib/fluxos/telasAposentadas.ts). Quem era só
  // do DP 2 ganhou o DP na migration 20261207180000_dp_unico_etapa_1, e o
  // `setorIncorporado.ts` cobre quem ainda chegar só com o DP 2. O plano das
  // cinco etapas está em docs/DP-UNICO.md.
  {
    code: "dp2_painel",
    label: "Painel do DP",
    sectorCode: "dp",
    description: "As competências do mês de todas as empresas, por etapa",
    defaultEnabled: true,
    icon: "ChartColumn",
    group: "Operação",
  },
  {
    code: "dp2_competencia",
    label: "Competência do mês",
    sectorCode: "dp",
    description: "Eventos, cálculo, conferência e fechamento da folha da empresa",
    defaultEnabled: true,
    icon: "FileSpreadsheet",
    group: "Operação",
  },
  {
    code: "dp2_colaboradores",
    label: "Colaboradores",
    sectorCode: "dp",
    description: "O contrato de cada colaborador para o cálculo: salário, dependentes, adicionais",
    defaultEnabled: true,
    icon: "IdCard",
    group: "Pessoas",
  },
  {
    code: "dp2_ferias",
    label: "Férias",
    sectorCode: "dp",
    description: "Cálculo de férias com abono, médias e memória de cálculo",
    defaultEnabled: true,
    icon: "CalendarClock",
    group: "Pessoas",
  },
  {
    code: "dp2_decimo",
    label: "13º salário",
    sectorCode: "dp",
    description: "Primeira e segunda parcela do 13º, com avos e médias",
    defaultEnabled: true,
    icon: "HandCoins",
    group: "Pessoas",
  },
  {
    code: "dp2_rescisoes",
    label: "Rescisões",
    sectorCode: "dp",
    description: "Verbas rescisórias com INSS, IRRF e FGTS calculados",
    defaultEnabled: true,
    icon: "FileSignature",
    group: "Pessoas",
  },
  {
    code: "dp2_esocial",
    label: "eSocial",
    sectorCode: "dp",
    description: "Os eventos do eSocial da empresa, com as pendências de cadastro",
    defaultEnabled: true,
    icon: "Landmark",
    group: "Operação",
  },
  {
    code: "dp2_configuracao",
    label: "Configuração da empresa",
    sectorCode: "dp",
    description: "Convenção coletiva e encargos patronais da empresa",
    defaultEnabled: true,
    icon: "Building2",
    group: "Cadastros",
  },
  {
    code: "dp2_tabelas",
    label: "Tabelas oficiais",
    sectorCode: "dp",
    description: "INSS, IRRF, salário mínimo e salário-família, com vigência",
    defaultEnabled: true,
    icon: "Landmark",
    group: "Cadastros",
  },
  {
    code: "dp2_rubricas",
    label: "Rubricas",
    sectorCode: "dp",
    description: "Proventos e descontos do escritório, com incidências",
    defaultEnabled: true,
    icon: "BookOpen",
    group: "Cadastros",
  },
  {
    code: "dp2_convencoes",
    label: "Convenções coletivas",
    sectorCode: "dp",
    description: "Sindicatos, pisos e percentuais de hora extra e adicional noturno",
    defaultEnabled: true,
    icon: "ShieldCheck",
    group: "Cadastros",
  },
  // Indicadores e relatórios (09/12/2026, MEL-1280, MENU-DP A): a tela existia
  // desde 01/12 (funcionalidade-865), mas só se chegava pelo botão do Painel.
  // Ganhou o item no grupo Relatórios. A permissão continua a do Painel do DP
  // (`dp2_painel`), que a tela e o download conferem: quem vê o painel vê os
  // indicadores; este código só põe a tela no menu.
  {
    code: "dp2_indicadores",
    label: "Indicadores e relatórios",
    sectorCode: "dp",
    description: "Os números da folha dos últimos 12 meses e o relatório montado com as colunas escolhidas",
    defaultEnabled: true,
    icon: "ChartColumn",
    group: "Relatórios",
  },
  // Cálculos (18/11/2026, funcionalidade-778, pedido do Victor): as fórmulas
  // do motor, com exemplo calculado. Esteve no grupo Apoio do Geral até
  // 02/12/2026; quando o Apoio virou uma tela com abas (melhoria-949), voltou
  // ao menu do DP 2, no grupo Apoio do setor — decisão do Kauan.
  {
    code: "dp2_calculos",
    label: "Cálculos",
    sectorCode: "dp",
    description: "Todas as fórmulas da folha, com exemplo calculado pelo motor e as tabelas da competência",
    defaultEnabled: true,
    icon: "Calculator",
    group: "Apoio",
  },
  {
    code: "gestao_cargos_salarios",
    label: "Cargos e salários",
    sectorCode: "gestao",
    description: "Matriz de cargos, áreas e faixas salariais de todas as empresas",
    defaultEnabled: true,
    icon: "Network",
    group: "Cadastros",
  },
  {
    code: "gestao_indicadores_rh",
    label: "Indicadores de RH",
    sectorCode: "gestao",
    description: "Dashboard consolidado — headcount, turnover, absenteísmo, custo de folha e mais",
    defaultEnabled: true,
    icon: "ChartColumn",
    // Direto no menu lateral da Gestão (05/12/2026, MEL-1126): saiu de
    // "Relatórios" para um grupo só dele, e grupo de uma tela vira tela solta.
    group: "Pessoas",
  },
  {
    // Veio do painel 41-gestao (29/09). Fica no setor Gestão para poder ser
    // ligado e desligado por cliente, mas quem vê não é só o setor: a
    // diretoria, os administradores e os coordenadores (ver
    // `recorteDaGestao`), pelo item "Gestão" do menu geral.
    code: "gestao_painel",
    label: "Painel de Gestão",
    sectorCode: "gestao",
    description: "Todos os setores num lugar: o que começou, o que anda, o que parou e o que terminou, a carga de cada pessoa e os alertas de processo parado e prazo",
    defaultEnabled: true,
    icon: "ChartLine",
    group: "Relatórios",
  },
  {
    code: "gestao_valora",
    label: "Valora",
    sectorCode: "gestao",
    description: "Precificação de honorários pelo custo real de atender: simulação com piso, alvo e tabela, e registro de propostas ganhas e perdidas",
    defaultEnabled: false,
    icon: "HandCoins",
    group: "Cliente",
  },
  {
    code: "bpo_dre",
    // "DRE e orçamento" desde 06/12/2026 (MEL-1150, seção 4 A): um item só no
    // menu, com Caixa, Competência, Análises e Orçamento nas abas da tela.
    label: "DRE e orçamento",
    sectorCode: "bpo",
    description: "Demonstrativo de resultado de caixa, por empresa e mês — monta do que foi pago e recebido",
    defaultEnabled: false,
    icon: "FileSpreadsheet",
    group: "Finanças",
  },
  {
    code: "bpo_senhas",
    label: "Repositório de senhas",
    sectorCode: "bpo",
    description: "Credenciais de portais, bancos e sistemas de clientes centralizadas com auditoria de acesso",
    defaultEnabled: true,
    icon: "KeyRound",
    group: "Apoio",
  },
  {
    code: "bpo_manual",
    label: "Repositório de manuais",
    sectorCode: "bpo",
    description: "Instruções internas escritas pelos colaboradores para alinhamento em ausências e férias",
    defaultEnabled: true,
    icon: "BookOpen",
    group: "Apoio",
  },
  // O Repositório de fluxos (10/11/2026, pedido do Kauan): os fluxogramas e as
  // metodologias de cada setor, ao lado das senhas e dos manuais. Como eles,
  // liga e desliga no BPO de Setores e módulos, e cada setor vê os seus.
  {
    code: "bpo_fluxos",
    label: "Repositório de fluxos",
    sectorCode: "bpo",
    description: "Fluxogramas e metodologias de cada setor: a lista de etapas vira desenho, com quem executa, prazo e a tela do Connect de cada etapa",
    defaultEnabled: true,
    icon: "Workflow",
    group: "Apoio",
  },
  {
    code: "fiscal_documentos",
    label: "Documentos fiscais",
    sectorCode: "fiscal",
    description: "Acervo de NF-e, NFC-e, CT-e e NFS-e por empresa e competência, com entrada de XML e destino no financeiro",
    // Desligado por padrão, ao contrário dos outros: é o primeiro módulo do
    // setor fiscal e depende de sincronização com o SPED para o acervo não
    // nascer vazio. Ligar num tenant sem essa ponte entregaria uma tela que só
    // sabe dizer "nenhum documento".
    defaultEnabled: false,
    icon: "ReceiptText",
    group: "Documentos",
  },
  // As telas do processamento fiscal. Desde a PR #279 (22/10/2026) operam o
  // motor do SPED Generator quando a integração `sped` está configurada; sem
  // ela, mostram a prévia de teste do banco local (ver `fiscal/layout.tsx`).
  // As descrições diziam "em teste/simulado" em todas, o que deixou de ser
  // verdade no modo real (23/10/2026): agora dizem o que cada uma faz, e se o
  // motor opera a área ou só a lê (Documentos e Conferência, cujas ações ficam
  // no painel do motor).
  ...([
    ["fiscal_painel", "Painel fiscal", `Saúde dos agentes, fila e arquivos da competência. ${COM_O_MOTOR}`, "ChartColumn", "Operação"],
    ["fiscal_classificacao", "Classificação", `Destinação e crédito de produtos, contratos e recibos. ${COM_O_MOTOR}`, "ClipboardList", "Operação"],
    ["fiscal_operacao", "Executar", `Pedidos de extração e geração, fila, histórico e logs. ${COM_O_MOTOR}`, "Workflow", "Operação"],
    ["fiscal_acervo", "Documentos e importações", `Acervo, serviços, contratos, importação e cobertura. ${SO_LEITURA}`, "ReceiptText", "Documentos"],
    ["fiscal_icms_ipi", "ICMS e IPI", `Ajustes da apuração (E111, DIME e DCIP), apuração e demonstrativo. ${COM_O_MOTOR}`, "FileSpreadsheet", "Apuração"],
    ["fiscal_contribuicoes", "PIS e COFINS", `Ajustes do bloco M, decisões por registro, parâmetros e fechamento da EFD Contribuições. ${COM_O_MOTOR}`, "Receipt", "Apuração"],
    ["fiscal_fechamento", "Fechamento fiscal", "Documentos, faturamento, pagamentos e conferências processados no Connect.", "CheckCheck", "Conferência"],
    ["fiscal_entregas", "SPED gerados", `Versões de SPED, validação, entrega e decisões depois da geração. ${COM_O_MOTOR}`, "CheckCheck", "Conferência"],
    ["fiscal_conferencia", "Conferência fiscal", `Prévia financeira e confronto de documentos. ${SO_LEITURA}`, "Landmark", "Conferência"],
    ["fiscal_configuracoes", "Configurações fiscais", `Cadastro dos estabelecimentos, parâmetros e regras fiscais por CFOP e fonte. ${COM_O_MOTOR}`, "Building2", "Cadastros"],
  ] satisfies [string, string, string, IconeDeModulo, GrupoDeModulo][]).map(([code, label, description, icon, group]) => ({
    code, label, description, icon, group, sectorCode: "fiscal", defaultEnabled: true,
  })),
  {
    // Preparação para o Serpro (09/10/2026): a Autorização de Acesso de cada
    // cliente na Receita Federal, que o Integra Contador confere em cada
    // chamada. Ligado por padrão: é só a carteira com a situação de cada um.
    code: "fiscal_autorizacoes",
    label: "Autorizações de acesso",
    sectorCode: "fiscal",
    description: "Quais clientes já autorizaram o escritório na Receita Federal (a antiga procuração do e-CAC), quem falta pedir e o que vence",
    defaultEnabled: true,
    icon: "ShieldCheck",
    group: "Apoio",
    menuDireto: true,
  },
  {
    // Calculadora da reforma (19/11/2026, funcionalidade-794): CBS, IBS e
    // Imposto Seletivo pelo cálculo oficial da Receita, que roda como serviço
    // interno (infra/calculadora-rtc, variável CALCULADORA_RTC_URL). No Fiscal,
    // em Apuração, ao lado de ICMS e IPI e de PIS e COFINS — os tributos que a
    // CBS e o IBS substituem. Contábil e BPO entram pelos setores da tela
    // (Administração › Módulos). Nasce desligada: sem o serviço no ar, a tela
    // só sabe dizer "não configurada". A mesma liga a tela do portal.
    code: "fiscal_calculadora",
    label: "Calculadora da reforma",
    sectorCode: "fiscal",
    description: "CBS, IBS e Imposto Seletivo de uma operação, item a item, pelo cálculo oficial da Receita Federal, com a memória de cálculo",
    defaultEnabled: false,
    icon: "Calculator",
    group: "Apuração",
  },
  // O menu do Societário (09/11/2026, pedido do Kauan): Operação (Processos,
  // Painel e Órgãos), Regularização (Licenças e Certidões), e avulsas
  // Exigências e prazos, Relatórios e Tarefas automáticas (era Hub de robôs) — nessa ordem (ver
  // `ORDEM_DO_MENU_DO_SETOR`). Cada avulsa tem um grupo só dela: grupo de uma
  // tela só vira tela solta no menu (`menuDoSetor.ts`).
  {
    code: "societario_licencas",
    label: "Licenças",
    sectorCode: "societario",
    description: "Alvará, sanitária, ambiental e AVCB — o que fica valendo, e a fila de renovação",
    defaultEnabled: false,
    icon: "BadgeCheck",
    group: "Regularização",
  },
  {
    code: "societario_certidoes",
    label: "Certidões",
    sectorCode: "societario",
    description: "Federal, FGTS, trabalhista, estadual e municipal da carteira, a cada trimestre, pela InfoSimples",
    defaultEnabled: false,
    icon: "CheckCheck",
    group: "Regularização",
  },
  // A tela do robô (30/10/2026) só se abria pelo link "Robô" de Licenças. No
  // menu desde 03/11/2026; "Hub de robôs" desde 09/11/2026 (era "Robô");
  // "Tarefas automáticas" desde 05/12/2026 (MEL-1127): o Societário não é um
  // setor de tecnologia, e "hub" e "robô" soavam estranhos para ele.
  // Desligado por padrão: o robô é a máquina do TI de um escritório, não uma
  // tela de todo cliente do Connect.
  {
    code: "societario_robo",
    label: "Tarefas automáticas",
    sectorCode: "societario",
    description: "A fila do robô do Societário na máquina do TI: o alvará de Curitiba impresso e o que parou para alguém olhar",
    defaultEnabled: false,
    icon: "Bot",
    group: "Automação",
  },
  // Painel e Órgãos (04/11/2026, lote D dos ajustes de 03/11 — escolhas A)
  // vinham recuados debaixo de Processos; desde 09/11/2026 são as outras duas
  // telas do grupo Operação, nesta ordem.
  {
    code: "societario_processos",
    label: "Processos",
    sectorCode: "societario",
    description: "Constituição, alteração contratual, baixa e alvarás — com protocolo, exigência e prazo",
    defaultEnabled: true,
    icon: "Workflow",
    group: "Operação",
  },
  {
    code: "societario_painel",
    label: "Painel",
    sectorCode: "societario",
    description: "O dia do setor numa tela: seis números e a fila do que fazer hoje",
    defaultEnabled: true,
    icon: "Target",
    group: "Operação",
  },
  // Avisos da Junta (06/12/2026, MEL-1148 — escolha A da página de opções):
  // a tela /processos/avisos existia desde 28/09, mas só se chegava pelo botão
  // "N avisos da Junta" no alto de Processos. Ganhou item em Operação, com o
  // número de pendentes, e as abas Pendentes, Aplicados e Descartados.
  {
    code: "societario_avisos",
    label: "Avisos da Junta",
    sectorCode: "societario",
    description: "Os e-mails da Junta Comercial lidos pelo sistema: a sugestão de desfecho e o protocolo, para aplicar ou descartar",
    defaultEnabled: true,
    icon: "MessageSquareWarning",
    group: "Operação",
  },
  {
    code: "societario_orgaos",
    label: "Órgãos",
    sectorCode: "societario",
    description: "Onde os processos esperam: protocolos por órgão, parados, resposta média e voltas",
    defaultEnabled: true,
    icon: "Landmark",
    group: "Operação",
  },
  // O acompanhamento dos processos (06/12/2026, MEL-1147 — escolha A do ponto
  // 17 da página de opções): para sócios e diretoria, só de leitura — números,
  // filtros e uma linha por processo com a barra do prazo, a etapa de agora e
  // a situação. Em Operação, e não em Relatórios: lá a tela de hoje deixaria
  // de ser item solto.
  {
    code: "societario_acompanhamento",
    label: "Acompanhamento dos processos",
    sectorCode: "societario",
    description: "Para sócios e diretoria: todos os processos abertos com o prazo em dias úteis, a etapa de agora e a situação, só de leitura",
    defaultEnabled: true,
    icon: "ChartLine",
    group: "Operação",
  },
  // Os três abaixo são telas sobre o motor de processos — não têm dado próprio.
  // Kanban e visão de cliente não viraram módulo: são outro jeito de olhar a
  // fila e moram como sub-rotas de `/processos`, sob o gate de
  // `societario_processos`.
  {
    code: "societario_minha_area",
    label: "Prazos no Meu dia",
    sectorCode: "societario",
    description: "No Meu dia, o bloco \"No Societário, com você\": exigências, taxas e licenças vencendo nos seus processos",
    defaultEnabled: true,
    icon: "UserRoundCheck",
    group: "Operação",
  },
  {
    code: "societario_prazos",
    label: "Exigências e prazos",
    sectorCode: "societario",
    description: "Exigências abertas de todos os processos e a agenda unificada de prazos",
    defaultEnabled: true,
    icon: "AlarmClock",
    group: "Prazos",
  },
  {
    code: "societario_relatorios",
    label: "Relatórios",
    sectorCode: "societario",
    description: "SLA por tipo, voltas de exigência, produtividade por responsável e custo em taxas",
    defaultEnabled: true,
    icon: "ChartPie",
    group: "Relatórios",
  },
  {
    // A Prévia de fechamento (05/12/2026, MIG-1084, fase 5 do SPED no Connect):
    // a "Conferência fiscal" que morava no Fiscal, fora do menu, levada ao BPO
    // com o nome e o lugar do "Financeiro" do SPED Generator. Lê e escreve no
    // motor do SPED; sem a integração, a tela diz como configurar. O
    // `fiscal_conferencia` ficou no catálogo só pelas linhas do banco.
    code: "bpo_previa_fechamento",
    label: "Prévia de fechamento",
    sectorCode: "bpo",
    description: "PIS e COFINS do mês (faturamento menos crédito), o contrato a emitir para zerar, a conferência do relatório do Omie e os pagamentos sem nota, lidos do motor do SPED",
    defaultEnabled: true,
    icon: "Calculator",
    group: "Fechamento",
  },
  {
    code: "bpo_contas_pagar",
    label: "Contas a pagar",
    sectorCode: "bpo",
    description: "O que sai — nasce do documento fiscal e herda o valor dele",
    defaultEnabled: true,
    icon: "Receipt",
    group: "Finanças",
  },
  {
    code: "bpo_contas_receber",
    label: "Contas a receber",
    sectorCode: "bpo",
    description: "O que entra — nasce do documento fiscal emitido pela empresa",
    defaultEnabled: true,
    icon: "HandCoins",
    group: "Finanças",
  },
  // ─── Paridade do BPO e do DRE (15/09) ─────────────────────────────────────
  //
  // Telas sobre FinanceEntry/FinanceCategory/FinanceCounterparty, sem motor
  // novo. Agrupadas em poucos módulos coesos em vez de um por tela, e com o DRE
  // separado das contas: um cliente pode transferir as DREs para outro setor
  // (ver `setorDoModulo`) sem levar junto o operacional do BPO.
  {
    code: "bpo_lancamentos",
    label: "Lançamentos",
    sectorCode: "bpo",
    description: "Lançamento manual de contas sem nota fiscal e importação de lançamentos por CSV",
    defaultEnabled: true,
    icon: "SquarePen",
    group: "Finanças",
  },
  {
    code: "bpo_fluxo_caixa",
    label: "Fluxo de caixa",
    sectorCode: "bpo",
    description: "Realizado dos últimos meses, projeção dos títulos em aberto e consolidado por empresa",
    defaultEnabled: true,
    icon: "TrendingUp",
    group: "Finanças",
  },
  // A tabela dinâmica do financeiro (20/10/2026 — "como o Omie, para visualizar
  // e exportar"): contas e baixas em linhas e colunas, com visões prontas.
  {
    code: "bpo_tabela_dinamica",
    // "Relatórios" desde 06/12/2026 (MEL-1150, seção 9 A): as abas Prontos,
    // Tabela dinâmica e Meus relatórios, como os Relatórios do Omie.
    label: "Relatórios",
    sectorCode: "bpo",
    description: "Relatórios prontos, a tabela dinâmica de contas e baixas em linhas e colunas, os relatórios salvos e a exportação para o Excel",
    defaultEnabled: true,
    icon: "FileSpreadsheet",
    group: "Relatórios",
  },
  {
    code: "bpo_conciliacao",
    label: "Conciliação bancária",
    sectorCode: "bpo",
    description: "Contas bancárias das empresas, importação de extrato OFX e casamento das transações com os lançamentos",
    defaultEnabled: true,
    icon: "Landmark",
    group: "Finanças",
  },
  // A cobrança da Pro Frotas (17/12/2026, FUN-1437), trazida do Conciliador BPO.
  // Desligado por padrão: só serve a quem tem cliente que abastece por ela.
  {
    code: "bpo_pro_frotas",
    label: "Validação Pro Frotas",
    sectorCode: "bpo",
    description: "Confere a planilha de cobrança da Pro Frotas com as NF-e dos postos: notas divergentes, canceladas, não encontradas e as que ainda não foram cobradas",
    defaultEnabled: false,
    icon: "Fuel",
    group: "Finanças",
  },
  // Cadastros financeiros (04/12/2026, MEL-1065, alternativa A): de volta ao
  // menu do BPO, como tela solta no fim. De 21/10/2026 a 04/12/2026 foi
  // "Fornecedores e sacados", na janela Cadastros do Geral — saiu do BPO porque
  // repetia ali o grupo "Cadastros" do Geral. Agora é uma tela, não um grupo, e o
  // nome cobre as cinco abas (Fornecedores e sacados, Centros de custo,
  // Projetos, Plano de contas, Juros e multa). O grupo "Cadastros" do BPO só tem
  // ela: vira item solto; o AppShell a põe no fim do menu (`NO_FIM`).
  {
    code: "bpo_cadastros",
    label: "Cadastros financeiros",
    sectorCode: "bpo",
    description: "Fornecedores e sacados, centros de custo, projetos, plano de contas e juros e multa de cada empresa cliente",
    defaultEnabled: true,
    icon: "Network",
    group: "Cadastros",
  },
  // ─── Relacionamento com o cliente no BPO (16/09) ──────────────────────────
  //
  // Os dois primeiros módulos em que o cliente **escreve** pelo portal. Ligados
  // por padrão como o resto do operacional: pendência sem cliente avisado e
  // aprovação sem alçada cadastrada não mudam nada até alguém usá-las.
  {
    code: "bpo_pendencias",
    label: "Pendências ao cliente",
    sectorCode: "bpo",
    description: "Pedidos de documento, informação ou confirmação ao cliente, com conversa e anexos pelo portal",
    defaultEnabled: true,
    icon: "MessageSquareWarning",
    group: "Cliente",
  },
  {
    code: "bpo_comunicacao",
    label: "Conversa com o cliente",
    sectorCode: "bpo",
    description: "Conversa livre por empresa, com anexos — o que não é pedido com prazo, e o caminho do cliente para mandar arquivo sem esperar uma pendência",
    defaultEnabled: true,
    icon: "MessagesSquare",
    group: "Cliente",
  },
  {
    code: "bpo_aprovacoes",
    label: "Aprovações",
    sectorCode: "bpo",
    description: "Aprovação de contas a pagar por alçada — o cliente aprova no portal antes da baixa",
    defaultEnabled: true,
    icon: "CheckCheck",
    group: "Cliente",
  },
  // Ligado por padrão como o resto do operacional: a fila só lê o que já está
  // vencido em contas a receber, e a régua de e-mail nasce **desligada** por
  // tenant (sem linha de configuração) — ligar o módulo não manda nada a ninguém.
  {
    code: "bpo_cobranca",
    label: "Cobrança",
    sectorCode: "bpo",
    description: "Inadimplência de contas a receber: fila de vencidos, contatos, acordos, baixa por perda e régua de lembretes por e-mail",
    defaultEnabled: true,
    icon: "AlarmClock",
    group: "Finanças",
  },
  // O painel da carteira (22/10/2026): uma linha por empresa atendida pelo
  // BPO, com o que pede atenção em cada uma — como o painel de clientes do
  // Nibo BPO. Em "Relatórios" e não em "Operação": o BPO abre pelas contas
  // (ver o teste do catálogo), e o painel só lê o que as outras telas gravam.
  {
    code: "bpo_painel_carteira",
    label: "Painel da carteira",
    sectorCode: "bpo",
    description: "Uma linha por empresa atendida: vencidos, extrato, conciliação, saldo, pendências, aprovações e acesso ao portal",
    defaultEnabled: true,
    icon: "Briefcase",
    group: "Relatórios",
  },
  {
    // Fase 2 da integração com o Omie (decidida pelo Kauan em 13/10/2026): a
    // NFS-e sai pelo Omie da empresa, pedida daqui. Desligado por padrão e
    // ligado só no piloto, depois da prévia das respostas reais
    // (scripts/omie-previa-emissao.ts) — emitir é nota de verdade na prefeitura.
    code: "bpo_emitir_nfse",
    label: "Emitir NFS-e",
    sectorCode: "bpo",
    description: "Emissão de NFS-e pelo Omie da empresa, com tomador e serviço do cadastro do próprio Omie, acompanhamento até a prefeitura responder e cancelamento",
    defaultEnabled: false,
    icon: "ReceiptText",
    group: "Vendas e notas",
  },
  // Vendas e notas e Compras (06/12/2026, MEL-1150, seções 5 A e 6 A do
  // paralelo BPO × Omie): o que o Connect já grava lendo o Omie, mostrado no
  // menu do BPO como no Omie, só para consulta (K1: o Omie é a fonte).
  {
    code: "bpo_notas_emitidas",
    label: "Notas emitidas",
    sectorCode: "bpo",
    description: "As NF-e, NFC-e e NFS-e que a empresa emitiu, com os totais por situação, como o Painel de NF-e do Omie — lidas do acervo que o Fiscal já grava",
    defaultEnabled: true,
    icon: "ReceiptText",
    group: "Vendas e notas",
  },
  {
    code: "bpo_pedidos_venda",
    label: "Pedidos de venda",
    sectorCode: "bpo",
    description: "Os pedidos de venda em aberto no Omie da empresa, por etapa, só para consulta",
    // Desligado por padrão: ligado, a leitura das contas passa a ler também
    // os pedidos no Omie (chamadas a mais), mesmo sem o Previsto.
    defaultEnabled: false,
    icon: "ClipboardList",
    group: "Vendas e notas",
  },
  {
    // Fase 5 do plano do BPO no jeito do Omie (08/12/2026, FUN-1262, módulo 8
    // do MEL-1150): os Contratos de Serviço do Omie — a mensalidade que o Omie
    // fatura sozinho (NFS-e, conta a receber e boleto). O Connect cadastra e
    // acompanha; faturar pelo Connect espera a NFS-e sair da pausa (C5).
    // Desligado por padrão: nenhum cliente do BPO usa contrato hoje. Não é o
    // "Contratos" do escritório (`/contratos`, MEL-1149).
    code: "bpo_contratos",
    label: "Contratos de serviço",
    sectorCode: "bpo",
    description: "Os contratos de serviço do Omie da empresa (faturamento recorrente): a lista por situação com o próximo faturamento, o cadastro e a alteração com a prévia no Omie, e os títulos que cada contrato gerou",
    defaultEnabled: false,
    icon: "CalendarClock",
    group: "Vendas e notas",
  },
  {
    // Fase 2 do plano do BPO no jeito do Omie (08/12/2026, módulo 5 do
    // MEL-1150, FUN-1019), a parte de leitura: o "Recebimento de NF-e" do
    // Omie — as notas de entrada por etapa, com os itens, o pedido de compra e
    // o aviso de conta em dobro com a nota do SPED. Desligado por padrão, como
    // a Produção. Conferir e concluir no Omie esperam o fluxo da Amanda.
    code: "bpo_notas_a_receber",
    label: "Notas a receber",
    sectorCode: "bpo",
    description: "As notas de entrada da empresa no Omie (o recebimento de NF-e), só para consulta: por etapa, com os itens, o pedido de compra e o aviso de conta em dobro",
    defaultEnabled: false,
    icon: "Inbox",
    group: "Compras",
  },
  {
    code: "bpo_pedidos_compra",
    label: "Pedidos de compra",
    sectorCode: "bpo",
    description: "Os pedidos de compra em aberto no Omie da empresa (pendentes e faturados pelo fornecedor), só para consulta",
    defaultEnabled: false,
    icon: "ClipboardList",
    group: "Compras",
  },
  {
    // Fase 4 do plano do BPO (03/12/2026, FUN-1001): para o cliente que opera
    // no Omie, o Connect só LÊ a posição de estoque — o BPO não vira ERP agora.
    // Desligado por padrão: liga o escritório que tem cliente com estoque no Omie.
    // Tela solta desde 04/12/2026 (MEL-1065): o Omie trata o estoque como área
    // própria, e não como relatório. O grupo "Estoque" é só dela.
    // "Estoque do cliente" desde 06/12/2026 (MEL-1145): o nome separa este do
    // Estoque do Financeiro (o patrimônio do escritório).
    code: "bpo_estoque_omie",
    label: "Estoque do cliente",
    sectorCode: "bpo",
    description: "O estoque da empresa no Omie, só para consulta: posição por local, movimentos e locais, com a última leitura guardada e relida toda madrugada",
    defaultEnabled: false,
    icon: "Package",
    group: "Estoque",
  },
  {
    // Fase 4 do plano do BPO no jeito do Omie (08/12/2026, FUN-1227, módulo 7
    // do MEL-1150), a parte de leitura: as ordens de produção e as estruturas
    // do produto do cliente que fabrica, e o que falta comprar para as ordens
    // em aberto. Desligado por padrão, como o Estoque do cliente: liga o
    // escritório que tem cliente que fabrica. Gravar no Omie vem depois.
    code: "bpo_producao",
    label: "Produção",
    sectorCode: "bpo",
    description: "A produção da empresa no Omie, só para consulta: as ordens de produção por etapa, a estrutura de cada produto e a matéria-prima que falta para as ordens em aberto",
    defaultEnabled: false,
    icon: "Factory",
    group: "Produção",
  },
  {
    code: "dre_economica", telaMae: "bpo_dre",
    label: "DRE econômica",
    sectorCode: "bpo",
    description: "Demonstrativo de resultado por competência — o que pertence ao mês, pago ou não",
    // Desligado como o `bpo_dre`: as duas DREs são entregas que o tenant liga
    // quando o plano de contas já está classificado.
    defaultEnabled: false,
    icon: "ChartColumn",
    group: "Finanças",
  },
  {
    code: "dre_analises", telaMae: "bpo_dre",
    label: "Análises gerenciais",
    sectorCode: "bpo",
    description: "Econômico × financeiro, reconciliação lucro → caixa, comparativos, forecast, cenários, indicadores e CFO",
    defaultEnabled: false,
    icon: "ChartLine",
    group: "Finanças",
  },
  // Desligado como as outras entregas de DRE: o orçado só faz sentido quando a
  // DRE econômica já está no ar. Ligado, as telas de DRE passam a comparar com a
  // versão aprovada do ano.
  {
    code: "dre_orcamento", telaMae: "bpo_dre",
    label: "Orçamento",
    sectorCode: "bpo",
    description: "Orçamento anual por grupo da DRE, com versões e aprovação, comparado ao realizado na DRE econômica e nas análises",
    defaultEnabled: false,
    icon: "Target",
    group: "Finanças",
  },
];

export function getModuleDef(code: string): ModuleDef | undefined {
  return MODULE_CATALOG.find((m) => m.code === code);
}

export function getModulesForSector(sectorCode: string): ModuleDef[] {
  return MODULE_CATALOG.filter((m) => m.sectorCode === sectorCode);
}

/**
 * Atalhos de plataforma no menu de um setor (09/12/2026, FUN-1296, escolha
 * 4.1): uma tela que não é módulo de escritório — mora nas Configurações, área
 * Plataforma — e ganha um item no menu do setor que cuida dela, só para quem
 * pode abrir. Não é módulo: não liga nem desliga por escritório, não entra em
 * plano nem no "Organizar menu". O Backup, no grupo Operação da Tech, só para o
 * Super Admin (ver `comAtalhosDaPlataforma` em menuDoSetor.ts).
 */
export const ATALHOS_DA_PLATAFORMA: Readonly<Record<string, { label: string; href: string; setor: string; group: GrupoDeModulo; icon: IconeDeModulo; papel: "SUPER_ADMIN" }>> = {
  plataforma_backup: { label: "Backup", href: "/admin/backup", setor: "tech", group: "Operação", icon: "DatabaseBackup", papel: "SUPER_ADMIN" },
};

/** Grupo de um módulo pelo código. Código fora do catálogo cai em "Apoio" (o atalho de plataforma, no grupo dele). */
export function grupoDoModulo(code: string): GrupoDeModulo {
  return getModuleDef(code)?.group ?? ATALHOS_DA_PLATAFORMA[code]?.group ?? "Apoio";
}

/**
 * Agrupa uma lista de módulos na ordem de `ORDEM_DOS_GRUPOS`.
 *
 * Serve a qualquer forma de módulo que tenha `code` — o que a sidebar recebe
 * pronto do layout, o que o hub do setor lê do banco —, e **nunca perde item**:
 * código que não está no catálogo vai para "Apoio" em vez de desaparecer do
 * menu, que é o pior jeito de falhar aqui.
 */
export function agruparModulos<T extends { code: string }>(itens: T[]): { grupo: GrupoDeModulo; itens: T[] }[] {
  const porGrupo = new Map<GrupoDeModulo, T[]>();
  for (const item of itens) {
    const grupo = grupoDoModulo(item.code);
    const atual = porGrupo.get(grupo);
    if (atual) atual.push(item);
    else porGrupo.set(grupo, [item]);
  }
  return ORDEM_DOS_GRUPOS.filter((g) => porGrupo.has(g)).map((g) => ({ grupo: g, itens: porGrupo.get(g)! }));
}

// Rota real de cada módulo. Viveu dentro de
// src/app/(app)/setor/[code]/[moduleCode]/page.tsx até 2026-08-21, quando a
// sidebar setorial passou a precisar da mesma informação — duas cópias de um
// de-para é como um módulo novo aparece no menu e não abre.
export const MODULE_ROUTES: Record<string, string> = {
  financeiro_estoque: "/estoque",
  financeiro_contratos: "/contratos",
  contabil_sped: "/sped-contabil",
  contabil_planejamento: "/planejamento-tributario",
  contabil_apuracao_irpj_csll: "/apuracao-irpj-csll",
  contabil_revisao: "/revisao-contabil",
  contabil_balancete: "/balancete-razao",
  contabil_core: "/contabil-core",
  contabil_lancamentos: "/contabil/lancamentos",
  contabil_razao: "/contabil/razao",
  contabil_imobilizado: "/imobilizado",
  contabil_lucros: "/distribuicao-de-lucros",
  contabil_carta: "/carta-de-responsabilidade",
  contabil_conciliacao_contas: "/conciliacao-de-contas",
  tech_controle_interno: "/controle-interno",
  tech_ceci: "/ceci",
  tech_github_contributions: "/produtividade",
  tech_ops_center:         "/ops",
  academia: "/academia",
  helpdesk: "/chamados",
  controladoria_conversas: "/conversas",
  controladoria_honorarios: "/honorarios",
  controladoria_painel: "/controladoria",
  atendimento:             "/atendimento",
  portal_solicitacoes:     "/solicitacoes",
  societario_painel: "/processos/painel",
  societario_avisos: "/processos/avisos",
  societario_orgaos: "/processos/orgaos",
  societario_acompanhamento: "/processos/acompanhamento",
  arquivos:                "/arquivos",
  tech_certificados:       "/certificados",
  comercial_leads:         "/leads",
  recrutamento_vagas:      "/vagas",
  recrutamento_candidatos: "/candidatos",
  recrutamento_testes:     "/testes",
  recrutamento_whatsapp:   "/whatsapp",
  dp_horas_extras:       "/horas-extras",
  dp_escalas:            "/escalas",
  dp_treinamentos:       "/treinamentos",
  dp_avaliacoes:         "/avaliacoes",
  dp2_painel:            "/dp",
  dp2_competencia:       "/dp/competencia",
  dp2_colaboradores:     "/dp/colaboradores",
  dp2_ferias:            "/dp/ferias",
  dp2_decimo:            "/dp/decimo-terceiro",
  dp2_rescisoes:         "/dp/rescisoes",
  dp2_esocial:           "/dp/esocial",
  dp2_configuracao:      "/dp/configuracao",
  dp2_tabelas:           "/dp/tabelas",
  dp2_rubricas:          "/dp/rubricas",
  dp2_convencoes:        "/dp/convencoes",
  dp2_calculos:          "/dp/calculos",
  dp2_indicadores:       "/dp/indicadores",
  gestao_cargos_salarios:  "/cargos-salarios",
  gestao_indicadores_rh:   "/indicadores-rh",
  gestao_valora:           "/valora",
  gestao_painel:           "/gestao",
  bpo_senhas:              "/senhas",
  bpo_dre:                 "/dre",
  bpo_manual:              "/manuais",
  bpo_fluxos:              "/fluxos",
  fiscal_documentos:      "/documentos-fiscais",
  fiscal_autorizacoes:     "/autorizacoes",
  fiscal_calculadora:      "/calculadora-tributaria",
  fiscal_painel:           "/sped-fiscal/motor",
  fiscal_classificacao:    "/sped-fiscal/motor/classificacao",
  fiscal_operacao:         "/sped-fiscal/motor/operacao",
  fiscal_acervo:           "/sped-fiscal/motor/documentos",
  fiscal_icms_ipi:         "/sped-fiscal/motor/icms-ipi",
  fiscal_contribuicoes:    "/sped-fiscal/motor/contribuicoes",
  fiscal_fechamento:       "/sped-fiscal/fechamento",
  fiscal_entregas:         "/sped-fiscal/motor/entregas",
  fiscal_conferencia:      "/sped-fiscal/motor/conferencia",
  fiscal_configuracoes:    "/sped-fiscal/motor/configuracoes",
  societario_processos:    "/processos",
  societario_licencas:     "/licencas",
  societario_certidoes:    "/certidoes",
  societario_robo:         "/robo",
  // Fora de `/processos` de propósito: a sidebar marca ativo por prefixo, e
  // `/processos/exigencias` acenderia "Processos" e "Exigências" juntos.
  societario_minha_area:   "/societario/minha-area",
  societario_prazos:       "/exigencias",
  societario_relatorios:   "/processos/relatorios",
  bpo_previa_fechamento:   "/previa-de-fechamento",
  bpo_contas_pagar:        "/pagar",
  bpo_contas_receber:      "/receber",
  bpo_lancamentos:         "/lancamentos",
  bpo_fluxo_caixa:         "/fluxo-de-caixa",
  bpo_tabela_dinamica:     "/tabela-dinamica",
  bpo_conciliacao:         "/conciliacao",
  bpo_pro_frotas:          "/pro-frotas",
  bpo_cadastros:           "/fornecedores-e-sacados",
  bpo_pendencias:          "/pendencias",
  bpo_aprovacoes:          "/aprovacoes",
  bpo_comunicacao:         "/comunicacao",
  bpo_cobranca:            "/cobranca",
  bpo_emitir_nfse:         "/emitir-nfse",
  bpo_estoque_omie:        "/estoque-do-omie",
  bpo_producao:            "/producao",
  bpo_notas_emitidas:      "/notas-emitidas",
  bpo_pedidos_venda:       "/pedidos-de-venda",
  bpo_contratos:           "/contratos-de-servico",
  bpo_pedidos_compra:      "/pedidos-de-compra",
  bpo_notas_a_receber:     "/notas-a-receber",
  bpo_painel_carteira:     "/carteira-bpo",
  dre_economica:           "/dre/economica",
  dre_analises:            "/dre/analises",
  dre_orcamento:           "/dre/orcamento",
  // A API (07/12/2026, FUN-1161): a tela das chaves; a escrita leva à mesma tela.
  api_leitura:             "/admin/integracoes/api",
  api_escrita:             "/admin/integracoes/api/escrita",
};

/**
 * Módulos de toda a equipe, de qualquer setor, inclusive o Somente leitura
 * (10/11/2026): a Academia. Não entram no menu de setor nenhum — a entrada é
 * o chapéu de formatura no topo — e aparecem no Ctrl+K para todos.
 */
export const MODULOS_DE_TODA_A_EQUIPE: ReadonlySet<string> = new Set(["academia"]);

/**
 * Módulos cuja tela fica no menu **Geral**, e não na lista de telas do setor
 * dono: o setor só serve para ligar e desligar o módulo. Solicitações, Arquivos
 * e Chamados são para todos. Os Cadastros do Geral são só Empresas e Pessoas:
 * Fornecedores e sacados morou lá de 21/10/2026 a 04/12/2026 e voltou ao BPO
 * como "Cadastros financeiros" (MEL-1065).
 */
export const MODULOS_DO_MENU_GERAL: ReadonlySet<string> = new Set(["portal_solicitacoes", "arquivos", "helpdesk", "atendimento", "bpo_senhas", "bpo_manual", "bpo_fluxos", ...MODULOS_DE_TODA_A_EQUIPE]);

/**
 * O Apoio do Geral (05/11/2026, pedido do Kauan): Repositório de senhas e
 * Repositório de manuais deixaram de ser do BPO e viraram um grupo do Geral,
 * para todo setor (com o Quadro de tarefas até 25/11/2026, quando ele virou
 * item próprio do Geral — melhoria-842). Cada setor vê os seus (cofre por setor).
 * O módulo segue ligado e desligado pelo escritório, no BPO de Setores e módulos.
 * O Repositório de fluxos entrou no grupo em 10/11/2026.
 */
export const MODULOS_DO_APOIO = ["bpo_senhas", "bpo_manual", "bpo_fluxos"] as const;

/**
 * Chamados fica no Geral para todo setor, menos o que atende os chamados
 * (26/10/2026): lá a tela vai para o menu do próprio setor, junto das outras
 * telas dele. É a Tech por padrão, mas vale o setor que opera o módulo no
 * escritório (`setorDoModulo`), e não o do catálogo. Em "Todos os setores" não
 * há menu de setor, e os Chamados seguem no Geral. Só lugar no menu: quem abre
 * continua decidido por `temAcessoAoModulo`.
 */
export function chamadosNoMenuDoSetor(setorAtivo: string | null, setoresDosChamados: string | readonly string[]): boolean {
  // Um ou mais setores administram os chamados (12/11/2026): no menu de cada um.
  const setores = typeof setoresDosChamados === "string" ? [setoresDosChamados] : setoresDosChamados;
  return !!setorAtivo && setores.includes(setorAtivo);
}

/**
 * As telas do grupo "Cliente" do BPO que moram nas abas das Solicitações
 * (21/10/2026): saem do menu do BPO
 * e aparecem como aba de /solicitacoes só para quem vê o módulo. Com o módulo
 * das Solicitações desligado, voltam ao menu do setor — senão sumiriam.
 *
 * Rótulo de uma palavra desde 10/11/2026 (decisão do Kauan): "Pendências" era
 * "Pendências do BPO".
 */
export const TELAS_DO_BPO_NAS_SOLICITACOES = [
  { modulo: "bpo_pendencias", chave: "pendencias", rotulo: "Pendências", href: "/pendencias" },
  { modulo: "bpo_aprovacoes", chave: "aprovacoes", rotulo: "Aprovações", href: "/aprovacoes" },
] as const;
export const MODULOS_NAS_SOLICITACOES: ReadonlySet<string> = new Set(TELAS_DO_BPO_NAS_SOLICITACOES.map((t) => t.modulo));

/**
 * O que sai do menu do setor quando as Solicitações estão ligadas: as abas
 * acima e a Conversa com o cliente. A Conversa aparecia no menu do BPO como
 * "Solicitações dos clientes", levando a /solicitacoes — o mesmo item do menu
 * Geral, duplicado (relato do Kauan, 21/10/2026). Até ela virar solicitação, a
 * tela dela segue no Ctrl+K e nas fixadas.
 */
export const FORA_DO_MENU_COM_SOLICITACOES: ReadonlySet<string> = new Set([...MODULOS_NAS_SOLICITACOES, "bpo_comunicacao"]);

/**
 * Fora do menu, do Ctrl+K e das fixadas em todo ambiente (30/10/2026). A Minha
 * área do Societário virou o bloco "No Societário, com você" do Meu dia, e o
 * item só levava para lá: o módulo segue como a chave desse bloco.
 *
 * As Conversas da Controladoria saíram em 04/12/2026 (MEL-1060): a avaliação
 * dos atendentes foi para Atendimento › Métricas, e a nota é calculada com o
 * Atendimento ligado, sem depender deste módulo.
 *
 * A Conferência fiscal saiu em 05/12/2026 (MIG-1084): virou a Prévia de
 * fechamento do BPO (`bpo_previa_fechamento`), e o endereço antigo leva para
 * lá. O módulo segue no catálogo pelas linhas do banco e pela prévia de teste
 * local do Fiscal.
 *
 * As Tabelas oficiais do DP saíram em 09/12/2026 (MEL-1280, escolhas X2 e CA1
 * da página de opções do DP): moram na aba Tabelas dos Cálculos, e o endereço
 * antigo leva para lá. O módulo segue pelas linhas do banco e pela permissão de
 * gravar a tabela do escritório.
 */
export const MODULOS_FORA_DO_MENU: ReadonlySet<string> = new Set(["societario_minha_area", "controladoria_conversas", "fiscal_conferencia", "api_leitura", "api_escrita", "dp2_tabelas"]);

/**
 * Os módulos da API do Connect (07/12/2026, FUN-1161): ligam e desligam o que
 * a chave do escritório pode fazer, e não são tela de setor — ficam fora do
 * menu (acima) e não fazem o setor aparecer na troca de setor.
 */
export const MODULOS_DA_API: ReadonlySet<string> = new Set(["api_leitura", "api_escrita"]);

/**
 * Inclusos em todo plano, mesmo no que lista os módulos (07/12/2026, decisão C
 * do FUN-1151: "leitura inclusa; escrita e webhooks no plano de cima"). O
 * escritório ainda pode desligar em Setores e módulos.
 */
export const MODULOS_EM_TODO_PLANO: ReadonlySet<string> = new Set(["api_leitura"]);

/**
 * Fora também da lista de módulos de Setores e módulos: o módulo segue no
 * catálogo (as linhas do banco e a chave do artigo de ajuda), mas não há mais
 * tela para ligar ou desligar. As Conversas desde 04/12/2026 (MEL-1060): a
 * avaliação abre com o Atendimento, em Atendimento › Métricas. A Conferência
 * fiscal desde 05/12/2026 (MIG-1084): liga e desliga a Prévia de fechamento,
 * no BPO.
 */
export const MODULOS_SEM_CONFIGURACAO: ReadonlySet<string> = new Set(["controladoria_conversas", "fiscal_conferencia"]);

// MODULOS_SEM_MENU saiu (10/11/2026): tirava Documentos fiscais do menu só no banco
// fiscal local, e a tela é aberta pelo menu do Fiscal como em produção.

export function getModuleRoute(code: string): string | undefined {
  return MODULE_ROUTES[code];
}
