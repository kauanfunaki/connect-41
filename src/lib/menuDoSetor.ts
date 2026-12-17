import { MAES_COM_AS_FILHAS_NAS_ABAS, ORDEM_DAS_TELAS_DO_SETOR, ORDEM_DOS_GRUPOS, ORDEM_DO_MENU_DO_SETOR, getModuleDef, grupoDoModulo, type GrupoDeModulo } from "@/lib/module-catalog";

// A regra do menu de um setor (05/11/2026, página "Ajustes de 05/11"). Antes
// eram quatro jeitos: até 8 telas lista solta, mais que isso grupos com
// contagem (o BPO), e GitHub, Ops Center e o Painel de Gestão com janelas
// escritas à mão — o Societário, com 8 telas, ficava sem grupo nenhum enquanto
// o BPO tinha cinco.
//
// Agora, para todo setor:
// - as telas se juntam pelo tema (`group` do catálogo), na ordem de
//   `ORDEM_DOS_GRUPOS`;
// - grupo com uma tela só vira tela solta (não há grupo de um item);
// - a tela que veio de outra (`telaMae`, "Tela 1 / Tela 2") entra no grupo da
//   mãe, logo depois dela — as DREs com o DRE do BPO;
// - o setor que pediu uma ordem própria (Tech e Societário, 09/11/2026) tem os
//   blocos nela (`ORDEM_DO_MENU_DO_SETOR`).
//
// O desenho é a opção C, "o jeito do BPO para todos" (o Kauan trocou a A pela C
// no mesmo dia): o grupo e a tela com filhas são uma linha com o número de
// telas e o "›", e a janela abre ao lado (`ItemComJanela`, no AppShell).
//
// Só a montagem; o desenho é do AppShell.

export type TelaDoMenu = { code: string; label: string; href: string };

/** Uma tela no menu, com as que vieram dela logo abaixo. */
export type EntradaDoMenu<T extends TelaDoMenu = TelaDoMenu> = { tela: T; filhas: T[] };

export type BlocoDoMenu<T extends TelaDoMenu = TelaDoMenu> =
  | { tipo: "solta"; grupo: GrupoDeModulo; entrada: EntradaDoMenu<T> }
  | { tipo: "grupo"; grupo: GrupoDeModulo; entradas: EntradaDoMenu<T>[]; telas: number };

/**
 * A ordem que o super admin escolheu para o menu do setor (05/11/2026,
 * "Organizar menu"): os grupos e as telas, por código. O que não está na lista
 * vem depois, na ordem de sempre (a dos grupos e a do catálogo).
 */
export type OrdemDoMenu = {
  grupos: string[];
  telas: string[];
  /**
   * As telas que saem do menu do setor (09/11/2026, "Organizar no próprio
   * menu"): o olho esconde sem tirar do lugar. Só o menu — o endereço, a busca
   * e a página "Telas" do setor continuam levando a elas. Ausente = nenhuma.
   */
  ocultas?: string[];
  /**
   * A ordem dos itens do Geral neste setor (09/11/2026): só a posição, dentro
   * do próprio Geral (chaves de `CHAVES_DO_GERAL`). Quem aparece no Geral
   * continua sendo de Configurações › Setores. Ausente = cores juntas.
   */
  geral?: string[];
  /**
   * A ordem do que fica DENTRO de cada menu (09/11/2026): por menu (o código da
   * tela de cima, ou um grupo do Geral — "apoio", desde 10/11/2026
   * "cadastros" e desde 26/11/2026 "clientes"; ver `GRUPOS_DO_GERAL`), as chaves das telas de dentro — o
   * código da tela, ou `sub:<nome>` para as abas com entrada no menu (Robôs,
   * Sites, Apps…). Só a posição: nada sai de um menu nem entra em outro.
   */
  dentro?: Record<string, string[]>;
  /** Os itens do Geral que saem do menu deste setor (chaves de `CHAVES_DO_GERAL`), pelo olho do organizador. */
  ocultasGeral?: string[];
  /**
   * O que sai de dentro de um menu (09/11/2026), por menu — as mesmas chaves
   * de `dentro`: as abas com entrada no menu (`sub:<nome>`) e as telas do
   * Apoio e dos Cadastros. As telas do catálogo que vieram de outra continuam em `ocultas`.
   */
  ocultasDentro?: Record<string, string[]>;
};

export const ORDEM_PADRAO: OrdemDoMenu = { grupos: [], telas: [] };

/** A ordem escolhida mexe na posição de algum grupo ou tela (esconder não conta). */
export function ordemTemPosicao(ordem: OrdemDoMenu | null | undefined): boolean {
  return !!ordem && (ordem.grupos.length > 0 || ordem.telas.length > 0);
}

/** Nada escolhido: nem posição nem tela escondida. */
export function ordemEhPadrao(ordem: OrdemDoMenu | null | undefined): boolean {
  return (
    !ordemTemPosicao(ordem) &&
    !(ordem?.ocultas?.length) &&
    !(ordem?.geral?.length) &&
    !(ordem?.ocultasGeral?.length) &&
    Object.keys(ordem?.dentro ?? {}).length === 0 &&
    Object.keys(ordem?.ocultasDentro ?? {}).length === 0
  );
}

/**
 * As telas que aparecem no menu: fora as escondidas e as filhas de uma mãe
 * escondida (esconder a tela de cima leva as de dentro junto).
 */
export function telasVisiveis<T extends TelaDoMenu>(telas: readonly T[], ordem: OrdemDoMenu | null | undefined): T[] {
  const ocultas = new Set(ordem?.ocultas ?? []);
  if (ocultas.size === 0) return [...telas];
  return telas.filter((t) => {
    if (ocultas.has(t.code)) return false;
    const mae = getModuleDef(t.code)?.telaMae;
    return !(mae && ocultas.has(mae));
  });
}

/** Lê a ordem gravada (JSON); qualquer coisa estranha vira a ordem padrão. */
export function lerOrdemDoMenu(json: string | null | undefined): OrdemDoMenu {
  if (!json) return ORDEM_PADRAO;
  try {
    const v: unknown = JSON.parse(json);
    if (!v || typeof v !== "object") return ORDEM_PADRAO;
    const lista = (x: unknown) => (Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === "string"))] : []);
    const o = v as Record<string, unknown>;
    const ocultas = lista(o.ocultas);
    const geral = lista(o.geral);
    // A chave vem do JSON gravado: montada por Object.fromEntries, "__proto__"
    // vira uma chave comum em vez de trocar o protótipo do objeto (MEL-1270).
    const porMenu = (x: unknown): Record<string, string[]> => {
      if (!x || typeof x !== "object" || Array.isArray(x)) return {};
      return Object.fromEntries(
        Object.entries(x as Record<string, unknown>)
          .map(([mae, filhas]) => [mae, lista(filhas)] as const)
          .filter(([, l]) => l.length > 0)
      );
    };
    const dentro = porMenu(o.dentro);
    const ocultasDentro = porMenu(o.ocultasDentro);
    const ocultasGeral = lista(o.ocultasGeral);
    return comArquivosForaDoAtendimento(comAtendimentoAoClienteEmGrupo(comQuadroForaDoApoio({
      grupos: lista(o.grupos),
      telas: lista(o.telas),
      ...(ocultas.length ? { ocultas } : {}),
      ...(geral.length ? { geral } : {}),
      ...(Object.keys(dentro).length ? { dentro } : {}),
      ...(ocultasGeral.length ? { ocultasGeral } : {}),
      ...(Object.keys(ocultasDentro).length ? { ocultasDentro } : {}),
    })));
  } catch {
    return ORDEM_PADRAO;
  }
}

/** A chave do Quadro de tarefas (ou do Controle interno, na Tech) no Geral e, até 25/11/2026, dentro do Apoio. */
const QUADRO = "quadros";

/**
 * A ordem gravada antes de o Quadro de tarefas sair do Apoio (25/11/2026,
 * melhoria-842), lida no jeito novo — sem script de banco: a correção vale na
 * leitura e fica gravada no próximo "Concluir" do organizador.
 *
 * - Na ordem do Geral que não conhece o item, ele entra logo depois de
 *   Cadastros (o lugar que o Kauan pediu); sem Cadastros na lista, onde estava
 *   o Apoio, que era a casa dele. Sem nenhum dos dois, fica de fora e vai para
 *   o fim, como qualquer item novo (`pelaOrdem`).
 * - Escondido pelo olho dentro do Apoio continua escondido, agora no Geral.
 * - A posição dele dentro do Apoio sai: não há mais o que ordenar ali.
 *
 * O Apoio fica onde o setor o pôs. Ir para o fim do Geral é a ordem padrão;
 * quem gravou uma ordem a mantém até "Restaurar padrão".
 */
export function comQuadroForaDoApoio(ordem: OrdemDoMenu): OrdemDoMenu {
  const tirar = (l: readonly string[] | undefined) => (l ?? []).filter((c) => c !== QUADRO);
  const escondidoNoApoio = !!ordem.ocultasDentro?.apoio?.includes(QUADRO);
  const tinhaNoApoio = escondidoNoApoio || !!ordem.dentro?.apoio?.includes(QUADRO);
  const geralTemOItem = !!ordem.geral?.includes(QUADRO);
  if (!tinhaNoApoio && (geralTemOItem || !ordem.geral?.length)) return ordem;

  let geral = ordem.geral ? [...ordem.geral] : undefined;
  if (geral && !geralTemOItem) {
    const cadastros = geral.indexOf("cadastros");
    const apoio = geral.indexOf("apoio");
    if (cadastros >= 0) geral.splice(cadastros + 1, 0, QUADRO);
    else if (apoio >= 0) geral.splice(apoio, 0, QUADRO);
  }
  const porMenu = (x: Record<string, string[]> | undefined) => {
    if (!x) return undefined;
    const r: Record<string, string[]> = {};
    for (const [mae, l] of Object.entries(x)) {
      const sobra = mae === "apoio" ? tirar(l) : l;
      if (sobra.length) r[mae] = sobra;
    }
    return Object.keys(r).length ? r : undefined;
  };
  const dentro = porMenu(ordem.dentro);
  const ocultasDentro = porMenu(ordem.ocultasDentro);
  const ocultasGeral = escondidoNoApoio && !ordem.ocultasGeral?.includes(QUADRO) ? [...(ordem.ocultasGeral ?? []), QUADRO] : ordem.ocultasGeral;
  geral = geral?.length ? geral : undefined;

  return {
    grupos: ordem.grupos,
    telas: ordem.telas,
    ...(ordem.ocultas ? { ocultas: ordem.ocultas } : {}),
    ...(geral ? { geral } : {}),
    ...(dentro ? { dentro } : {}),
    ...(ocultasGeral?.length ? { ocultasGeral } : {}),
    ...(ocultasDentro ? { ocultasDentro } : {}),
  };
}

/**
 * A chave do grupo "Atendimento" no Geral (26/11/2026, melhoria-871). Não muda
 * com o nome: é ela que fica gravada na ordem do menu de cada setor.
 */
export const GRUPO_DO_CLIENTE = "clientes";

/**
 * O nome do grupo no menu. "Clientes", o nome da área de cor, ficava a uma
 * letra do grupo "Cliente" do menu do BPO (Pendências ao cliente, Conversa com
 * o cliente, Aprovações) — no BPO os dois apareceriam juntos. Era "Atendimento
 * ao cliente"; virou só "Atendimento" no mesmo dia (26/11/2026, pedido do
 * Kauan), igual ao nome da tela Atendimento, que fica dentro dele.
 */
export const NOME_DO_GRUPO_DO_CLIENTE = "Atendimento";

/** As telas que entraram no grupo, na ordem de sempre do menu. */
export const TELAS_DO_GRUPO_DO_CLIENTE = ["solicitacoes", "atendimento"] as const;

/** Os Arquivos no Geral: soltos desde 17/12/2026 (MEL-1418), logo depois dos Cadastros. */
const ARQUIVOS = "arquivos";

/**
 * A ordem gravada com os Arquivos dentro do grupo "Atendimento" (de 26/11 a
 * 17/12/2026), lida no jeito novo (MEL-1418): a equipe não achava a tela dentro
 * do grupo, e ela voltou a ser um item do Geral. Entra logo depois dos
 * Cadastros — sem eles, no começo —, e a escondida continua escondida.
 */
export function comArquivosForaDoAtendimento(ordem: OrdemDoMenu): OrdemDoMenu {
  const escondido = !!ordem.ocultasDentro?.[GRUPO_DO_CLIENTE]?.includes(ARQUIVOS);
  const noGrupo = escondido || !!ordem.dentro?.[GRUPO_DO_CLIENTE]?.includes(ARQUIVOS);
  const faltaNaOrdem = !!ordem.geral?.length && !ordem.geral.includes(ARQUIVOS);
  if (!noGrupo && !faltaNaOrdem) return ordem;

  const geral = ordem.geral?.length ? [...ordem.geral] : undefined;
  if (geral && faltaNaOrdem) geral.splice(geral.indexOf("cadastros") + 1, 0, ARQUIVOS);
  const semArquivos = (x: Record<string, string[]> | undefined) => {
    const lista = Object.entries(x ?? {}).map(([mae, l]) => [mae, mae === GRUPO_DO_CLIENTE ? l.filter((c) => c !== ARQUIVOS) : l] as const).filter(([, l]) => l.length > 0);
    return lista.length ? Object.fromEntries(lista) : undefined;
  };
  const { dentro: _dentro, ocultasDentro: _ocultas, ...resto } = ordem;
  const dentro = semArquivos(_dentro);
  const ocultasDentro = semArquivos(_ocultas);
  return {
    ...resto,
    ...(geral ? { geral } : {}),
    ...(dentro ? { dentro } : {}),
    ...(ocultasDentro ? { ocultasDentro } : {}),
    ...(escondido && !ordem.ocultasGeral?.includes(ARQUIVOS) ? { ocultasGeral: [...(ordem.ocultasGeral ?? []), ARQUIVOS] } : {}),
  };
}

/**
 * A ordem gravada antes de Solicitações e Atendimento (e, até 17/12/2026, os
 * Arquivos) virarem o
 * grupo "Atendimento" do Geral (26/11/2026, melhoria-871), lida no
 * jeito novo — como a `comQuadroForaDoApoio`, sem script de banco: vale na
 * leitura e fica gravada no próximo "Concluir" do organizador.
 *
 * - Na ordem do Geral, o grupo entra no lugar da primeira delas, e a outra
 *   sai. A ordem em que elas estavam vira a ordem de dentro do grupo.
 * - Sem nenhuma na ordem do Geral (os módulos estavam desligados
 *   quando o setor gravou), o grupo vai para o fim, como qualquer item novo
 *   (`pelaOrdem`) — onde as três iriam antes.
 * - Escondida pelo olho no Geral continua escondida, agora dentro do grupo.
 *
 * Sem isso a ordem gravada mandaria o grupo para o fim do Geral e as telas
 * escondidas voltariam a aparecer.
 */
export function comAtendimentoAoClienteEmGrupo(ordem: OrdemDoMenu): OrdemDoMenu {
  const doGrupo = (c: string) => (TELAS_DO_GRUPO_DO_CLIENTE as readonly string[]).includes(c);
  const naOrdem = (ordem.geral ?? []).filter(doGrupo);
  const escondidas = (ordem.ocultasGeral ?? []).filter(doGrupo);
  if (naOrdem.length === 0 && escondidas.length === 0) return ordem;

  let geral = ordem.geral ? [...ordem.geral] : undefined;
  if (geral) {
    const primeira = geral.findIndex(doGrupo);
    if (primeira >= 0 && !geral.includes(GRUPO_DO_CLIENTE)) geral.splice(primeira, 0, GRUPO_DO_CLIENTE);
    geral = geral.filter((c) => !doGrupo(c));
  }

  // A ordem de dentro: a que o setor já escolheu no grupo ou, na falta, a das três no Geral.
  const dentro = { ...(ordem.dentro ?? {}) };
  if (naOrdem.length > 1 && !dentro[GRUPO_DO_CLIENTE]?.length) dentro[GRUPO_DO_CLIENTE] = naOrdem;
  const ocultasDentro = { ...(ordem.ocultasDentro ?? {}) };
  if (escondidas.length) ocultasDentro[GRUPO_DO_CLIENTE] = [...new Set([...(ocultasDentro[GRUPO_DO_CLIENTE] ?? []), ...escondidas])];
  const ocultasGeral = (ordem.ocultasGeral ?? []).filter((c) => !doGrupo(c));

  return {
    grupos: ordem.grupos,
    telas: ordem.telas,
    ...(ordem.ocultas ? { ocultas: ordem.ocultas } : {}),
    ...(geral?.length ? { geral } : {}),
    ...(Object.keys(dentro).length ? { dentro } : {}),
    ...(ocultasGeral.length ? { ocultasGeral } : {}),
    ...(Object.keys(ocultasDentro).length ? { ocultasDentro } : {}),
  };
}

/** Ordena pela posição na lista escolhida; quem não está nela vai depois, na ordem em que veio. */
export function pelaOrdem<T>(itens: readonly T[], chave: (i: T) => string, ordem: readonly string[]): T[] {
  if (ordem.length === 0) return [...itens];
  const pos = new Map(ordem.map((c, i) => [c, i]));
  return itens
    .map((item, i) => ({ item, i, p: pos.get(chave(item)) ?? Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => a.p - b.p || a.i - b.i)
    .map((x) => x.item);
}

/**
 * Os blocos do menu do setor, na ordem dos grupos — a do setor, quando ele tem
 * uma (`ORDEM_DO_MENU_DO_SETOR`, 09/11/2026), e senão a global. Dentro de cada
 * grupo, a ordem do setor (`ORDEM_DAS_TELAS_DO_SETOR`, 06/12/2026) ou, sem
 * ela, a em que as telas chegaram (a do catálogo) — e, por cima, a que o super
 * admin escolheu (`ordem`), para os grupos, as telas e as filhas de cada tela.
 */
export function montarMenuDoSetor<T extends TelaDoMenu>(telas: readonly T[], ordem: OrdemDoMenu = ORDEM_PADRAO, setor?: string | null): BlocoDoMenu<T>[] {
  const padrao = pelaOrdem(montarNaOrdemDoCatalogo(telas), (b) => b.grupo, (setor && ORDEM_DO_MENU_DO_SETOR[setor]) || []);
  const blocos = pelaOrdem(padrao, (b) => b.grupo, ordem.grupos);
  const telasDoSetor = (setor && ORDEM_DAS_TELAS_DO_SETOR[setor]) || [];
  const ordenar = (e: EntradaDoMenu<T>): EntradaDoMenu<T> => ({ tela: e.tela, filhas: pelaOrdem(e.filhas, (f) => f.code, ordem.telas) });
  return blocos.map((b) =>
    b.tipo === "solta"
      ? { ...b, entrada: ordenar(b.entrada) }
      : { ...b, entradas: pelaOrdem(pelaOrdem(b.entradas, (e) => e.tela.code, telasDoSetor), (e) => e.tela.code, ordem.telas).map(ordenar) },
  );
}

function montarNaOrdemDoCatalogo<T extends TelaDoMenu>(telas: readonly T[]): BlocoDoMenu<T>[] {
  const presentes = new Set(telas.map((t) => t.code));
  const maeDe = (code: string) => {
    const mae = getModuleDef(code)?.telaMae;
    // Mãe fora do menu (desligada, em outro setor ou ela mesma filha): tela comum.
    return mae && mae !== code && presentes.has(mae) && !getModuleDef(mae)?.telaMae ? mae : null;
  };

  const entradas = new Map<string, EntradaDoMenu<T>>();
  for (const t of telas) if (!maeDe(t.code)) entradas.set(t.code, { tela: t, filhas: [] });
  for (const t of telas) {
    const mae = maeDe(t.code);
    // A filha de uma tela com abas (a DRE, 06/12/2026) não entra no menu: abre pela aba.
    if (mae && !MAES_COM_AS_FILHAS_NAS_ABAS.has(mae)) entradas.get(mae)!.filhas.push(t);
  }

  const porGrupo = new Map<GrupoDeModulo, EntradaDoMenu<T>[]>();
  for (const e of entradas.values()) {
    const grupo = grupoDoModulo(e.tela.code);
    const lista = porGrupo.get(grupo);
    if (lista) lista.push(e);
    else porGrupo.set(grupo, [e]);
  }

  return ORDEM_DOS_GRUPOS.filter((g) => porGrupo.has(g)).map((grupo): BlocoDoMenu<T> => {
    const lista = porGrupo.get(grupo)!;
    if (lista.length === 1) return { tipo: "solta", grupo, entrada: lista[0]! };
    return { tipo: "grupo", grupo, entradas: lista, telas: lista.reduce((n, e) => n + 1 + e.filhas.length, 0) };
  });
}

/** As telas de um bloco, a mãe antes das filhas — para a cor do grupo e para conferir o menu. */
export function telasDoBloco<T extends TelaDoMenu>(bloco: BlocoDoMenu<T>): T[] {
  const lista = bloco.tipo === "solta" ? [bloco.entrada] : bloco.entradas;
  return lista.flatMap((e) => [e.tela, ...e.filhas]);
}
