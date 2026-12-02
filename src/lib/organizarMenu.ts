import { GRUPO_DO_CLIENTE, NOME_DO_GRUPO_DO_CLIENTE, telasDoBloco, type BlocoDoMenu, type EntradaDoMenu, type OrdemDoMenu, type TelaDoMenu } from "./menuDoSetor";

// Organizar no próprio menu (09/11/2026, desenho "A · Organizar no próprio
// menu"): as contas do arrastar e do olho, sem tela. O modo de edição da
// lateral (`OrganizarMenuNaLateral`) só chama estas funções e grava o
// resultado na mesma ordem do setor que Admin › Setores usa.
// 02/12/2026 (melhoria-944): o modo de edição da lateral saiu (a ordem se
// configura só em Admin › Setores, com o olho no bloco "Ordem no menu" — ver
// `itensDoGeralNoOlho`, no fim).
//
// A regra de sempre continua: uma tela fica no grupo dela, e a que veio de
// outra fica embaixo da tela de origem. Por isso cada arrasto mexe numa lista
// só — os blocos do menu, as telas de um grupo ou as filhas de uma tela.

/** Onde o arrasto acontece. O Geral só muda de ordem dentro dele mesmo. */
export type ListaDoMenu =
  | { tipo: "geral" }
  | { tipo: "blocos" }
  | { tipo: "grupo"; grupo: string }
  | { tipo: "filhas"; mae: string }
  /** O que fica dentro de um menu (as filhas e as abas da tela, ou o Apoio), na ordem da tela. */
  | { tipo: "dentro"; mae: string; chaves: string[] };

/**
 * Os itens do Geral que o organizador ordena (as chaves do `itensDoGeral` do
 * AppShell). "quadros" é o Quadro de tarefas — ou o Controle interno, na Tech
 * —, item próprio do Geral desde 25/11/2026 (melhoria-842); antes ficava
 * dentro do Apoio. "clientes" é o grupo Atendimento (26/11/2026,
 * melhoria-871): Solicitações, Atendimento e Arquivos, que eram itens soltos —
 * a ordem gravada com elas é convertida na leitura (`comAtendimentoAoClienteEmGrupo`).
 */
export const CHAVES_DO_GERAL = ["cadastros", "quadros", "transferencias", "chamados", "agenda", "clientes", "apoio"] as const;

/**
 * Os itens do Geral que são grupo, com telas dentro que o organizador ordena e
 * esconde (a chave em `dentro` e `ocultasDentro`): o Apoio (05/11/2026; sem o
 * Quadro de tarefas desde 25/11/2026), os
 * Cadastros (10/11/2026, pedido do Kauan — Empresas, Pessoas e, no BPO,
 * Fornecedores e sacados) e o Atendimento (26/11/2026, melhoria-871
 * — Solicitações, Atendimento e Arquivos).
 */
export const GRUPOS_DO_GERAL = ["apoio", "cadastros", "clientes"] as const;
export type GrupoDoGeral = (typeof GRUPOS_DO_GERAL)[number];

/**
 * Tira o item `de` e põe antes do que estava em `antesDe` (0 a `lista.length`,
 * contado na lista ANTES de tirar). `antesDe` igual a `de` ou `de + 1` não muda nada.
 */
export function moverNaLista<T>(lista: readonly T[], de: number, antesDe: number): T[] {
  if (de < 0 || de >= lista.length) return [...lista];
  const alvo = Math.max(0, Math.min(lista.length, antesDe));
  const nova = [...lista];
  const [item] = nova.splice(de, 1);
  nova.splice(alvo > de ? alvo - 1 : alvo, 0, item!);
  return nova;
}

/** A ordem que reproduz estes blocos exatamente como estão (grupos e todas as telas). */
type PorMenu = Readonly<Record<string, readonly string[]>>;

/** Só os menus com alguma coisa, ou nada. */
function soComItens(x: PorMenu | undefined): Record<string, string[]> | undefined {
  const menus = Object.entries(x ?? {}).filter(([, l]) => l.length > 0);
  return menus.length ? Object.fromEntries(menus.map(([m, l]) => [m, [...l]])) : undefined;
}

export function ordemDosBlocos(
  blocos: readonly BlocoDoMenu<TelaDoMenu>[],
  extras: { ocultas?: readonly string[]; geral?: readonly string[]; dentro?: PorMenu; ocultasGeral?: readonly string[]; ocultasDentro?: PorMenu } = {},
): OrdemDoMenu {
  const { ocultas = [], geral = [], ocultasGeral = [] } = extras;
  const dentro = soComItens(extras.dentro);
  const ocultasDentro = soComItens(extras.ocultasDentro);
  return {
    grupos: blocos.map((b) => b.grupo),
    telas: blocos.flatMap(telasDoBloco).map((t) => t.code),
    ...(ocultas.length ? { ocultas: [...ocultas] } : {}),
    ...(geral.length ? { geral: [...geral] } : {}),
    ...(dentro ? { dentro } : {}),
    ...(ocultasGeral.length ? { ocultasGeral: [...ocultasGeral] } : {}),
    ...(ocultasDentro ? { ocultasDentro } : {}),
  };
}

function comFilhas<T extends TelaDoMenu>(e: EntradaDoMenu<T>, mae: string, de: number, antesDe: number): EntradaDoMenu<T> {
  return e.tela.code === mae ? { tela: e.tela, filhas: moverNaLista(e.filhas, de, antesDe) } : e;
}

/** Os blocos depois de um arrasto numa das listas do menu. */
export function moverNoMenu<T extends TelaDoMenu>(blocos: readonly BlocoDoMenu<T>[], lista: ListaDoMenu, de: number, antesDe: number): BlocoDoMenu<T>[] {
  if (lista.tipo === "geral" || lista.tipo === "dentro") return [...blocos];
  if (lista.tipo === "blocos") return moverNaLista(blocos, de, antesDe);
  return blocos.map((b): BlocoDoMenu<T> => {
    if (lista.tipo === "grupo") {
      return b.tipo === "grupo" && b.grupo === lista.grupo ? { ...b, entradas: moverNaLista(b.entradas, de, antesDe) } : b;
    }
    return b.tipo === "solta"
      ? { ...b, entrada: comFilhas(b.entrada, lista.mae, de, antesDe) }
      : { ...b, entradas: b.entradas.map((e) => comFilhas(e, lista.mae, de, antesDe)) };
  });
}

/** Esconde a tela ou a devolve ao menu. */
export function alternarOculta(ocultas: readonly string[], code: string): string[] {
  return ocultas.includes(code) ? ocultas.filter((c) => c !== code) : [...ocultas, code];
}

// O olho em Admin › Setores (02/12/2026, melhoria-944): com o organizador fora
// da lateral, o bloco "Ordem no menu" esconde e mostra o que ele escondia — as
// telas do setor (`ocultas`), os itens do Geral (`ocultasGeral`) e o que fica
// dentro de um menu (`ocultasDentro`). As listas abaixo são as do AppShell.

/** Um item que o olho esconde: a chave gravada e o nome. */
export type ItemDoOlho = { chave: string; label: string; filhos?: ItemDoOlho[] };

/**
 * As abas de uma tela que têm entrada no menu (as `subTelas` do AppShell),
 * pelo nome: a chave em `ocultasDentro[tela]` é `sub:<nome>`. A Gestão são as
 * abas de `ABAS_DA_GESTAO` depois do Painel (o teste confere).
 */
export const ABAS_NO_MENU: Readonly<Record<string, readonly string[]>> = {
  tech_ops_center: ["Robôs", "Apps", "Sites"],
  contabil_sped: ["Gerar SPED Contribuições"],
  gestao_painel: ["Alertas", "Coordenadores", "Produtividade", "Horas de operação", "Para a diretoria"],
};

/** As abas de uma tela como itens do olho (`sub:<nome>`). */
export function abasNoMenu(code: string): ItemDoOlho[] {
  return (ABAS_NO_MENU[code] ?? []).map((label) => ({ chave: `sub:${label}`, label }));
}

/**
 * Os itens do Geral de um setor, com as telas de dentro dos grupos (Cadastros,
 * Atendimento, Apoio), pela mesma regra do `listaDoGeral` do AppShell — só o
 * que pode aparecer; o que a tela "Telas do menu Geral" esconde continua aqui,
 * porque são duas escolhas separadas.
 */
export function itensDoGeralNoOlho(o: {
  /** O módulo está ligado no escritório. */
  ligado: (code: string) => boolean;
  /** O nome do item "quadros": o Quadro de tarefas, ou o Controle interno na Tech. */
  quadros: string;
  /** Os Chamados ficam no Geral (e não no menu do setor). */
  chamadosNoGeral: boolean;
  /** Fornecedores e sacados nos Cadastros: só para quem vê o BPO. */
  fornecedores: boolean;
  /** Cálculos do DP 2 no Apoio: só no setor do módulo. */
  calculos: boolean;
}): ItemDoOlho[] {
  const grupo = (chave: string, label: string, filhos: (ItemDoOlho | false)[]): ItemDoOlho[] => {
    const presentes = filhos.filter((f): f is ItemDoOlho => !!f);
    return presentes.length ? [{ chave, label, filhos: presentes }] : [];
  };
  return [
    ...grupo("cadastros", "Cadastros", [
      { chave: "empresas", label: "Empresas" },
      { chave: "pessoas", label: "Pessoas" },
      o.fornecedores && { chave: "fornecedores", label: "Fornecedores e sacados" },
    ]),
    { chave: "quadros", label: o.quadros },
    { chave: "transferencias", label: "Transferências" },
    ...grupo(GRUPO_DO_CLIENTE, NOME_DO_GRUPO_DO_CLIENTE, [
      o.ligado("portal_solicitacoes") && { chave: "solicitacoes", label: "Solicitações" },
      o.ligado("atendimento") && { chave: "atendimento", label: "Atendimento" },
      o.ligado("arquivos") && { chave: "arquivos", label: "Arquivos" },
    ]),
    ...(o.chamadosNoGeral ? [{ chave: "chamados", label: "Chamados" }] : []),
    { chave: "agenda", label: "Agenda" },
    ...grupo("apoio", "Apoio", [
      o.ligado("bpo_senhas") && { chave: "senhas", label: "Repositório de senhas" },
      o.ligado("bpo_manual") && { chave: "manuais", label: "Repositório de manuais" },
      o.ligado("bpo_fluxos") && { chave: "fluxos", label: "Repositório de fluxos" },
      o.calculos && { chave: "calculos", label: "Cálculos" },
    ]),
  ];
}
