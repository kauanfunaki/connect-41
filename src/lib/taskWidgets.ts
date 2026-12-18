// Catálogo dos blocos da tela /tarefas (Meu dia) e leitura/escrita da
// configuração gravada (SectorTaskView.widgets e UserTaskView.widgets).
//
// 09/12/2026 (MEL-1282): o Meu dia passou a ser só da pessoa (UserTaskView);
// o padrão gravado por setor (SectorTaskView, com os `fixos`) não é mais lido
// nem gravado pelo app. O formato continua aqui porque é o mesmo JSON, e as
// linhas antigas seguem no banco.
//
// Diferente de homeWidgets, que é preferência pessoal: aqui a unidade de
// configuração é o SETOR, e a pessoa pode ter a sua por cima (ver
// src/lib/meuDia/configuracao.ts). Os blocos não são universais — conforme
// cada setor ganha módulos próprios, "transferências" e "atividades dos
// Quadros" deixam de descrever o trabalho de parte deles. Módulo novo que gere
// obrigação entra aqui como chave nova.
//
// 10/11/2026 (pedido do Kauan): tudo o que o Meu dia monta virou interruptor —
// as origens das listas (processos, pendências e solicitações, além de
// transferências e atividades) e os blocos ao lado que antes não desligavam
// (Prazos da semana e No Societário, com você). E "Próximas reuniões" nasce
// desligado no setor que não usa reuniões (SectorAgendaView.usaReunioes).
//
// 02/12/2026 (FUN-948, alternativa B + modelos da C): o catálogo ganhou os
// blocos de ação por setor (BPO e Fiscal nesta entrega) e as três listas de
// sempre (Pede você agora, Em andamento, Para começar) viraram blocos dele.
// Cada bloco diz a que setor se aplica e de que módulo depende; a consulta e a
// lista de cada um estão em src/lib/meuDia/blocosServidor.ts e
// src/components/tarefas/BlocoDeAcao.tsx. O coordenador pode fixar blocos no
// padrão do setor (o cadeado, `fixos` no mesmo JSON, sem migration).
//
// 02/12/2026 (FUN-948, 2C-2): os blocos de DP, DP 2, Contábil, Societário e
// Recrutamento. As consultas estão em src/lib/meuDia/blocosDoDp.ts e
// blocosDosSetores.ts. Ficaram de fora, do catálogo proposto na P1: "SPED
// contábil a gerar" (nada gravado diz o que falta gerar), "Processos com você"
// (já é a origem "processos") e "Entrevistas de hoje" (já estão em "Próximas
// reuniões").

export type TaskWidgetKey =
  | "transferencias"
  | "cards-kanban"
  | "reunioes"
  | "processos"
  | "pendencias"
  | "solicitacoes"
  | "prazos-semana"
  | "societario"
  | "agora"
  | "andamento"
  | "fila"
  | "bpo-contas-hoje"
  | "bpo-conciliacao"
  | "bpo-aprovacoes"
  | "fiscal-obrigacoes"
  | "fiscal-guias"
  | "dp-admissoes"
  | "dp-ferias"
  | "dp-exames"
  | "dp-desligamentos"
  | "dp2-folha"
  | "contabil-revisao"
  | "contabil-transferencias"
  | "societario-licencas"
  | "societario-certidoes"
  | "recrutamento-candidaturas"
  | "recrutamento-vagas"
  | "feitos-semana"
  | "solicitacoes-atrasadas"
  | "carga-por-pessoa"
  | "equipe-hoje"
  | "chamados-abertos"
  | "aniversarios-ausencias";

// Onde o bloco mora no layout de duas colunas. Assim como na Home, a coluna é
// do Design System e não é configurável — decide-se o que aparece, não onde.
export type TaskWidgetSlot = "main" | "side";

/** "origem": entra nas listas da esquerda; "bloco": um cartão da tela. */
export type TaskWidgetGrupo = "origem" | "bloco";

/** O ícone do bloco, pelo nome — o mapa para o lucide fica no componente (02/12/2026). */
export type IconeDoBloco =
  | "alarme"
  | "andando"
  | "comecar"
  | "video"
  | "calendario"
  | "processo"
  | "dinheiro"
  | "banco"
  | "aprovacao"
  | "obrigacao"
  | "guia"
  | "admissao"
  | "ferias"
  | "exame"
  | "desligamento"
  | "folha"
  | "revisao"
  | "transferencia"
  | "licenca"
  | "certidao"
  | "candidatura"
  | "vaga"
  | "feito"
  | "solicitacao"
  | "carga"
  | "equipe"
  | "chamado"
  | "aniversario";

export type TaskWidgetDef = {
  key: TaskWidgetKey;
  label: string;
  description: string;
  slot: TaskWidgetSlot;
  grupo: TaskWidgetGrupo;
  icone?: IconeDoBloco;
  /**
   * Os setores do catálogo a que o bloco se aplica (02/12/2026); sem isto,
   * todos. Com módulo, valem os setores que operam o módulo no escritório.
   */
  setores?: readonly string[];
  /** O módulo que precisa estar ligado, e o nível que a pessoa precisa ter no setor dele. */
  modulo?: { codigo: string; nivel: "ver" | "agir" };
  /** Fora do padrão do código: só aparece para quem liga — o "adicionar" do catálogo. */
  foraDoPadrao?: true;
  /**
   * Só para quem coordena uma equipe — quem tem o "Meu time" (`recorteDaGestao`):
   * os blocos que leem o trabalho dos outros (Notion 07/12, MEL-1185).
   */
  daCoordenacao?: true;
  /**
   * Tem ajuste na engrenagem do modo de edição (Notion 07/12, MEL-1185): as
   * listas, cujas fontes (as origens) se escolhem ali.
   */
  comFontes?: true;
};

export const TASK_WIDGETS: TaskWidgetDef[] = [
  {
    key: "cards-kanban",
    label: "Atividades do Quadro de tarefas",
    description: "As atividades do Quadro de tarefas em que você responde.",
    slot: "main",
    grupo: "origem",
  },
  {
    key: "processos",
    label: "Processos",
    description: "Os processos do Societário em que você responde.",
    slot: "main",
    grupo: "origem",
  },
  {
    key: "pendencias",
    label: "Pendências com o cliente",
    description: "As pendências abertas com o cliente em que você responde.",
    slot: "main",
    grupo: "origem",
  },
  {
    key: "solicitacoes",
    label: "Solicitações",
    description: "Os pedidos dos clientes pelo portal em que você responde.",
    slot: "main",
    grupo: "origem",
  },
  {
    key: "transferencias",
    label: "Transferências",
    description: "As transferências em aberto do seu setor ou passadas para você.",
    slot: "main",
    grupo: "origem",
  },
  // A ordem dos blocos da coluna principal é a da tela (02/12/2026): o que
  // pede agora, os blocos de ação do setor e as listas do resto do trabalho.
  {
    key: "agora",
    label: "Pede você agora",
    description: "O que está atrasado ou parado com você.",
    slot: "main",
    grupo: "bloco",
    icone: "alarme",
    comFontes: true,
  },
  {
    key: "bpo-contas-hoje",
    label: "Contas a pagar de hoje",
    description: "As contas a pagar que vencem hoje nas empresas da sua carteira do BPO.",
    slot: "main",
    grupo: "bloco",
    icone: "dinheiro",
    setores: ["bpo"],
    modulo: { codigo: "bpo_contas_pagar", nivel: "agir" },
  },
  {
    key: "bpo-conciliacao",
    label: "Conciliação pendente",
    description: "As contas bancárias da sua carteira com linhas do extrato a conciliar.",
    slot: "main",
    grupo: "bloco",
    icone: "banco",
    setores: ["bpo"],
    modulo: { codigo: "bpo_conciliacao", nivel: "ver" },
  },
  {
    key: "bpo-aprovacoes",
    label: "Aprovações aguardando",
    description: "As contas a pagar da sua carteira que esperam aprovação para a baixa.",
    slot: "main",
    grupo: "bloco",
    icone: "aprovacao",
    setores: ["bpo"],
    modulo: { codigo: "bpo_aprovacoes", nivel: "ver" },
    foraDoPadrao: true,
  },
  {
    key: "fiscal-obrigacoes",
    label: "Obrigações da semana",
    description: "As obrigações com você cuja data legal cai nos próximos 7 dias ou acabou de passar.",
    slot: "main",
    grupo: "bloco",
    icone: "obrigacao",
    // Também no Contábil (18/12/2026, FUN-1465): ECD, ECF, DEFIS, IRPJ/CSLL e o
    // fechamento do mês saem dos modelos de obrigação, como as do Fiscal. A
    // consulta é a mesma: a obrigação com a pessoa entre os responsáveis.
    setores: ["fiscal", "contabil"],
  },
  {
    key: "fiscal-guias",
    label: "Guias a vencer",
    description: "As guias não pagas das empresas da sua carteira do Fiscal que vencem nos próximos 7 dias.",
    slot: "main",
    grupo: "bloco",
    icone: "guia",
    setores: ["fiscal"],
    modulo: { codigo: "fiscal_autorizacoes", nivel: "ver" },
  },
  // ─── 2C-2 (02/12/2026): DP, DP 2, Contábil, Societário e Recrutamento ───
  {
    key: "dp-admissoes",
    label: "Admissões em andamento",
    description: "As admissões em andamento nas empresas da sua carteira do DP.",
    slot: "main",
    grupo: "bloco",
    icone: "admissao",
    setores: ["dp"],
    // Os blocos do DP pedem o módulo da tela do DP único para onde levam
    // (07/12/2026, MIG-1173, etapa 2); as chaves "dp-*" ficaram.
    modulo: { codigo: "dp2_colaboradores", nivel: "ver" },
  },
  {
    key: "dp-ferias",
    label: "Férias começando",
    description: "As férias gravadas no DP que começam nas próximas duas semanas, na sua carteira do DP.",
    slot: "main",
    grupo: "bloco",
    icone: "ferias",
    setores: ["dp"],
    modulo: { codigo: "dp2_ferias", nivel: "ver" },
  },
  {
    key: "dp-exames",
    label: "ASO periódico vencendo",
    description: "O ASO periódico (pelo último S-2220) vencendo ou vencido nas empresas da sua carteira do DP.",
    slot: "main",
    grupo: "bloco",
    icone: "exame",
    setores: ["dp"],
    modulo: { codigo: "dp2_painel", nivel: "ver" },
  },
  {
    key: "dp-desligamentos",
    label: "Rescisões a pagar",
    description: "As rescisões gravadas na sua carteira do DP ainda sem a data do pagamento, com as que passaram do prazo.",
    slot: "main",
    grupo: "bloco",
    icone: "desligamento",
    setores: ["dp"],
    modulo: { codigo: "dp2_rescisoes", nivel: "ver" },
  },
  {
    key: "dp2-folha",
    label: "Folha do mês",
    description: "As folhas do mês da sua carteira que ainda não foram fechadas ou nem foram abertas.",
    slot: "main",
    grupo: "bloco",
    icone: "folha",
    // No DP desde 07/12/2026 (MIG-1173, etapa 1 do DP único): a chave
    // "dp2-folha" ficou, para não perder o Meu dia de quem já o ligou.
    setores: ["dp"],
    modulo: { codigo: "dp2_competencia", nivel: "ver" },
  },
  {
    key: "contabil-revisao",
    label: "Revisão do fechamento",
    description: "Os fechamentos recentes da sua carteira do Contábil sem análise ou com achados.",
    slot: "main",
    grupo: "bloco",
    icone: "revisao",
    setores: ["contabil"],
    modulo: { codigo: "contabil_revisao", nivel: "ver" },
  },
  {
    // A chave ficou com o nome do Contábil, onde o bloco nasceu (02/12/2026):
    // ela está gravada no Meu dia das pessoas e no modelo "Coordenação do
    // Contábil". Desde 07/12/2026 (Notion 07/12, MEL-1185) vale para os
    // setores que a pessoa coordena, a mesma regra da aba "A distribuir".
    key: "contabil-transferencias",
    label: "Transferências a distribuir",
    description: "As transferências que chegaram aos setores que você coordena e ainda não têm responsável.",
    slot: "main",
    grupo: "bloco",
    icone: "transferencia",
    // Só a coordenação distribui: fora do padrão, no modelo "Coordenação do Contábil".
    foraDoPadrao: true,
    daCoordenacao: true,
  },
  {
    key: "societario-licencas",
    label: "Licenças a renovar",
    description: "As licenças vencidas ou perto de vencer nas empresas da sua carteira do Societário.",
    slot: "main",
    grupo: "bloco",
    icone: "licenca",
    setores: ["societario"],
    modulo: { codigo: "societario_licencas", nivel: "ver" },
  },
  {
    key: "societario-certidoes",
    label: "Certidões vencendo",
    description: "As certidões vencendo ou positivas nas empresas da sua carteira do Societário.",
    slot: "main",
    grupo: "bloco",
    icone: "certidao",
    setores: ["societario"],
    modulo: { codigo: "societario_certidoes", nivel: "ver" },
  },
  {
    key: "recrutamento-candidaturas",
    label: "Candidaturas novas",
    description: "As candidaturas em triagem nas vagas em que você é responsável.",
    slot: "main",
    grupo: "bloco",
    icone: "candidatura",
    setores: ["recrutamento"],
    modulo: { codigo: "recrutamento_vagas", nivel: "ver" },
  },
  {
    key: "recrutamento-vagas",
    label: "Vagas fechando inscrição",
    description: "As suas vagas cuja inscrição termina nos próximos 7 dias.",
    slot: "main",
    grupo: "bloco",
    icone: "vaga",
    setores: ["recrutamento"],
    modulo: { codigo: "recrutamento_vagas", nivel: "ver" },
  },
  {
    key: "andamento",
    label: "Em andamento",
    description: "O que está andando com você, sem alerta.",
    slot: "main",
    grupo: "bloco",
    icone: "andando",
    comFontes: true,
  },
  {
    key: "fila",
    label: "Para começar",
    description: "A sua fila: o que ainda não começou.",
    slot: "main",
    grupo: "bloco",
    icone: "comecar",
    comFontes: true,
  },
  // ─── A galeria do Meu dia (07/12/2026, Notion 07/12, ponto 5 · A, MEL-1185) ───
  // Blocos novos com o que o Connect já guarda, todos fora do padrão: entram
  // pelo "+ Adicionar bloco" do modo de edição. As consultas estão em
  // src/lib/meuDia/blocosDaPessoa.ts e blocosDaEquipe.ts; "Feitos na semana" é
  // uma lista dos mesmos itens das outras.
  {
    key: "feitos-semana",
    label: "Feitos na semana",
    description: "O que você concluiu nos últimos 7 dias.",
    slot: "main",
    grupo: "bloco",
    icone: "feito",
    foraDoPadrao: true,
    comFontes: true,
  },
  {
    key: "solicitacoes-atrasadas",
    label: "Solicitações com resposta atrasada",
    description: "Os pedidos dos clientes pelo portal, na sua fila, que passaram do prazo sem a primeira resposta.",
    slot: "main",
    grupo: "bloco",
    icone: "solicitacao",
    foraDoPadrao: true,
  },
  {
    key: "carga-por-pessoa",
    label: "Carga por pessoa",
    description: "Quanto cada pessoa da sua equipe tem em aberto, com os atrasados.",
    slot: "main",
    grupo: "bloco",
    icone: "carga",
    foraDoPadrao: true,
    daCoordenacao: true,
  },
  {
    key: "reunioes",
    label: "Próximas reuniões",
    description: "As próximas reuniões que você marcou ou para as quais foi chamado.",
    slot: "side",
    grupo: "bloco",
    icone: "video",
  },
  {
    key: "societario",
    label: "No Societário, com você",
    description: "Exigências, taxas e licenças dos processos em que você responde.",
    slot: "side",
    grupo: "bloco",
    icone: "processo",
    // A Minha área do Societário (02/12/2026): antes o interruptor aparecia
    // para todo setor, e só a consulta sabia que ele não servia.
    modulo: { codigo: "societario_minha_area", nivel: "agir" },
  },
  {
    key: "prazos-semana",
    label: "Prazos da semana",
    description: "Os vencimentos dos seus setores nos próximos 7 dias, das fontes ligadas na sua Agenda.",
    slot: "side",
    grupo: "bloco",
    icone: "calendario",
  },
  {
    key: "equipe-hoje",
    label: "Minha equipe hoje",
    description: "Quem da sua equipe está de férias, afastado ou de folga hoje, e quem tem atividade atrasada.",
    slot: "side",
    grupo: "bloco",
    icone: "equipe",
    foraDoPadrao: true,
    daCoordenacao: true,
  },
  {
    key: "chamados-abertos",
    label: "Chamados que abri",
    description: "Os seus chamados ainda em aberto, com a situação de cada um.",
    slot: "side",
    grupo: "bloco",
    icone: "chamado",
    foraDoPadrao: true,
  },
  {
    key: "aniversarios-ausencias",
    label: "Aniversários e ausências",
    description: "Os aniversários e as férias e ausências de quem trabalha nos seus setores, nos próximos 7 dias.",
    slot: "side",
    grupo: "bloco",
    icone: "aniversario",
    foraDoPadrao: true,
  },
];

const KNOWN_KEYS = new Set<string>(TASK_WIDGETS.map((w) => w.key));
const DEF = new Map(TASK_WIDGETS.map((w) => [w.key, w]));

/** A definição de uma chave do catálogo. */
export function definicaoDoBloco(key: TaskWidgetKey): TaskWidgetDef {
  return DEF.get(key)!;
}

/** Todas as chaves de hoje — as que a configuração gravada passa a conhecer. */
export const TODAS_AS_CHAVES: TaskWidgetKey[] = TASK_WIDGETS.map((w) => w.key);

/** O padrão do código: tudo o que não é "fora do padrão". */
export const DEFAULT_TASK_WIDGETS: TaskWidgetKey[] = TASK_WIDGETS.filter((w) => !w.foraDoPadrao).map((w) => w.key);

/**
 * As chaves que existiam até 10/11/2026 — eram as únicas que desligavam. A
 * configuração gravada naquele formato (uma lista) só fala delas: as que
 * vieram depois ficam no padrão, que é como a pessoa as via (não desligavam).
 */
export const LEGACY_TASK_WIDGETS: readonly TaskWidgetKey[] = ["transferencias", "cards-kanban", "reunioes"];

/**
 * As chaves de 10/11/2026 a 02/12/2026 — o que o objeto gravado sem
 * `conhecidas` conhecia. Os blocos de 02/12 seguem o padrão de baixo.
 */
const CHAVES_DE_10_11: readonly TaskWidgetKey[] = [
  "cards-kanban",
  "processos",
  "pendencias",
  "solicitacoes",
  "transferencias",
  "reunioes",
  "societario",
  "prazos-semana",
];

/** O padrão do código para um setor: tudo, menos "Próximas reuniões" no setor que não usa reuniões. */
export function padraoDoSetor(usaReunioes: boolean): TaskWidgetKey[] {
  return usaReunioes ? DEFAULT_TASK_WIDGETS : DEFAULT_TASK_WIDGETS.filter((k) => k !== "reunioes");
}

function limpar(lista: unknown): TaskWidgetKey[] {
  if (!Array.isArray(lista)) return [];
  const seen = new Set<string>();
  const keys: TaskWidgetKey[] = [];
  for (const value of lista) {
    if (typeof value !== "string" || !KNOWN_KEYS.has(value) || seen.has(value)) continue;
    seen.add(value);
    keys.push(value as TaskWidgetKey);
  }
  return keys;
}

/** Só os blocos fixam (02/12/2026): as origens das listas não têm cadeado. */
function soBlocos(keys: readonly TaskWidgetKey[]): TaskWidgetKey[] {
  return keys.filter((k) => DEF.get(k)!.grupo === "bloco");
}

/**
 * A configuração gravada: as chaves visíveis, as que ela conhece (as que
 * existiam quando foi gravada) e, no padrão do setor, as fixas (02/12/2026).
 */
export type BlocosGravados = {
  visiveis: TaskWidgetKey[];
  conhecidas: TaskWidgetKey[];
  fixos: TaskWidgetKey[];
  /**
   * A ordem que a pessoa arrumou no modo de edição (07/12/2026, MEL-1185), só
   * dos blocos. Vazia: a do catálogo. No mesmo JSON, sem migration.
   */
  ordem: TaskWidgetKey[];
};

// Nunca confia no conteúdo da coluna: JSON quebrado ou de outro formato é
// "sem configuração" (null), chave que já não existe ou repetida cai fora.
// Os formatos de antes (a lista e o objeto sem `fixos`) leem sem fixos.
export function lerBlocosGravados(raw: string | null | undefined): BlocosGravados | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (Array.isArray(parsed)) return { visiveis: limpar(parsed), conhecidas: [...LEGACY_TASK_WIDGETS], fixos: [], ordem: [] };
  if (parsed && typeof parsed === "object" && Array.isArray((parsed as { visiveis?: unknown }).visiveis)) {
    const o = parsed as { visiveis: unknown; conhecidas?: unknown; fixos?: unknown; ordem?: unknown };
    return {
      visiveis: limpar(o.visiveis),
      conhecidas: Array.isArray(o.conhecidas) ? limpar(o.conhecidas) : [...CHAVES_DE_10_11],
      fixos: soBlocos(limpar(o.fixos)),
      ordem: soBlocos(limpar(o.ordem)),
    };
  }
  return null;
}

/**
 * O que a configuração gravada mostra, chave a chave: a chave que ela conhece
 * segue o que foi gravado; a que ela não conhece (bloco lançado depois), o
 * `padrao` de baixo — o do setor para a pessoa, o do código para o setor. O
 * que está fixo está sempre visível.
 */
export function parseTaskWidgets(raw: string | null | undefined, padrao: readonly TaskWidgetKey[] = DEFAULT_TASK_WIDGETS): TaskWidgetKey[] {
  const gravados = lerBlocosGravados(raw);
  return TASK_WIDGETS.filter((w) =>
    gravados?.fixos.includes(w.key)
      ? true
      : gravados && gravados.conhecidas.includes(w.key)
        ? gravados.visiveis.includes(w.key)
        : padrao.includes(w.key),
  ).map((w) => w.key);
}

/** Os blocos que o padrão de um setor fixou (02/12/2026). Sem configuração, nenhum. */
export function fixosGravados(raw: string | null | undefined): TaskWidgetKey[] {
  return lerBlocosGravados(raw)?.fixos ?? [];
}

/**
 * Grava as visíveis junto com as chaves que quem configurou conhecia — por
 * padrão, todas as de hoje: bloco que vier depois entra no padrão para quem já
 * configurou, em vez de sumir. Desde 02/12/2026 o painel manda só as chaves que
 * mostrou (as do catálogo dos setores do alvo): o bloco de um setor que a
 * pessoa ganhar depois segue o padrão dele. `fixos` só no padrão do setor; o
 * que está fixo fica visível.
 */
export function serializeTaskWidgets(
  keys: readonly TaskWidgetKey[],
  opcoes: { conhecidas?: readonly TaskWidgetKey[]; fixos?: readonly TaskWidgetKey[]; ordem?: readonly TaskWidgetKey[] } = {},
): string {
  const fixos = soBlocos(limpar(opcoes.fixos ?? []));
  const visiveis = limpar([...keys, ...fixos]);
  const conhecidas = limpar([...(opcoes.conhecidas ?? TODAS_AS_CHAVES), ...visiveis]);
  const ordem = soBlocos(limpar(opcoes.ordem ?? []));
  return JSON.stringify({ visiveis, conhecidas, ...(fixos.length ? { fixos } : {}), ...(ordem.length ? { ordem } : {}) });
}

/** A ordem que a pessoa arrumou (07/12/2026, MEL-1185); sem configuração ou sem ordem, vazia. */
export function ordemGravada(raw: string | null | undefined): TaskWidgetKey[] {
  return lerBlocosGravados(raw)?.ordem ?? [];
}

/**
 * Os blocos visíveis em cada coluna, na ordem que a pessoa arrumou: primeiro
 * os da `ordem`, na ordem dela; o que ela não arrumou (bloco ligado depois,
 * ou o fixo do setor), no fim da coluna, na ordem do catálogo. A coluna é do
 * bloco — a arrumação só ordena dentro dela, como no Início.
 */
export function blocosNasColunas(
  visiveis: readonly TaskWidgetKey[],
  ordem: readonly TaskWidgetKey[],
): Record<TaskWidgetSlot, TaskWidgetKey[]> {
  const ligados = new Set(visiveis);
  const posicao = new Map(ordem.map((k, i) => [k, i]));
  const blocos = TASK_WIDGETS.filter((w) => w.grupo === "bloco" && ligados.has(w.key));
  const naOrdem = (slot: TaskWidgetSlot) =>
    blocos
      .filter((w) => w.slot === slot)
      .map((w, i) => ({ k: w.key, p: posicao.get(w.key) ?? ordem.length + i }))
      .sort((a, b) => a.p - b.p)
      .map((x) => x.k);
  return { main: naOrdem("main"), side: naOrdem("side") };
}

/**
 * O que um usuário vê em /tarefas, dada a configuração dos setores dele.
 *
 * União, não interseção: quem está em Fiscal (que usa transferências) e em BPO
 * (que usa listas) precisa das duas coisas na tela — a interseção esconderia
 * trabalho real de alguém.
 *
 * `sectorCodes` vazio significa visão global (ADMIN/SUPER_ADMIN/READONLY, que
 * não são "de um setor"): esses veem o padrão sem os blocos de setor
 * (02/12/2026) — a "carteira" de quem não é do setor é vazia, e o bloco de
 * setor viraria um cartão vazio. Eles ligam no Configurar se quiserem.
 *
 * Setor sem configuração vê o `padraoDoSetorCode` dele (o do código, que
 * depende de o setor usar reuniões). A ordem é sempre a do catálogo: duas
 * configurações de setor podem discordar de ordem, e não existe desempate
 * justo entre elas.
 */
export function visibleTaskWidgets(
  sectorCodes: string[],
  configBySector: Record<string, TaskWidgetKey[]>,
  padraoDoSetorCode: (code: string) => readonly TaskWidgetKey[] = () => DEFAULT_TASK_WIDGETS,
): TaskWidgetKey[] {
  if (sectorCodes.length === 0) return DEFAULT_TASK_WIDGETS.filter((k) => !DEF.get(k)!.setores);

  const union = new Set<TaskWidgetKey>();
  for (const code of sectorCodes) {
    for (const key of configBySector[code] ?? padraoDoSetorCode(code)) union.add(key);
  }
  return TASK_WIDGETS.filter((w) => union.has(w.key)).map((w) => w.key);
}
