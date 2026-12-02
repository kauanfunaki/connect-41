// As contas do Meu dia (30/09) — a tela /tarefas virou a primeira do
// expediente, pedido do Kauan: "como a tela de gestão que mede todos os
// processos rodando no momento, mas numa escala reduzida para o funcionário
// (coordenadores também)".
//
// Por isso ela lê os mesmos itens de trabalho da Gestão, com a mesma
// classificação (`classificar`), recortados para a pessoa (ou para o time do
// coordenador). Aqui só se separa em blocos e se conta — puro, testado.

import { ordemDeAtencao, precisaDeAtencao, type Classificacao, type ItemLeve, type Origem } from "@/lib/gestao/regras";
import type { TaskWidgetKey } from "@/lib/taskWidgets";

/** O interruptor de cada origem das listas (10/11/2026: todas desligam). */
export const CHAVE_DA_ORIGEM: Record<Origem, TaskWidgetKey> = {
  CARD: "cards-kanban",
  PROCESSO: "processos",
  PENDENCIA: "pendencias",
  SOLICITACAO: "solicitacoes",
  TRANSFERENCIA: "transferencias",
};

type Item = { item: ItemLeve; c: Classificacao };

export type ResumoDoDia = {
  atrasados: number;
  vencendo: number;
  parados: number;
  andamento: number;
  aComecar: number;
  concluidosNaSemana: number;
};

const SEMANA = 7 * 24 * 60 * 60 * 1000;

function aberto(x: Item): boolean {
  return x.c.coluna !== "CONCLUIDO";
}

export function resumirDia(itens: readonly Item[], agora: Date): ResumoDoDia {
  const r: ResumoDoDia = { atrasados: 0, vencendo: 0, parados: 0, andamento: 0, aComecar: 0, concluidosNaSemana: 0 };
  for (const x of itens) {
    if (!aberto(x)) {
      if (x.item.concluidoEm && agora.getTime() - x.item.concluidoEm.getTime() <= SEMANA) r.concluidosNaSemana++;
      continue;
    }
    if (x.c.prazo?.situacao === "VENCIDO") r.atrasados++;
    else if (x.c.prazo?.situacao === "VENCENDO") r.vencendo++;
    if (x.c.coluna === "PARADO") r.parados++;
    else if (x.c.coluna === "ANDAMENTO") r.andamento++;
    else if (x.c.coluna === "INICIADO") r.aComecar++;
  }
  return r;
}

/** O que pede a pessoa agora: prazo vencido ou vencendo, ou parado além do limite. */
export function pedeAgora<T extends Item>(itens: readonly T[]): T[] {
  return itens.filter((x) => aberto(x) && precisaDeAtencao(x.c)).sort(ordemDeAtencao);
}

/** Andando sem alerta — o mais recente primeiro, que é onde a pessoa estava. */
export function andando<T extends Item>(itens: readonly T[]): T[] {
  return itens
    .filter((x) => aberto(x) && !precisaDeAtencao(x.c) && x.c.coluna === "ANDAMENTO")
    .sort((a, b) => b.item.ultimaMovimentacao.getTime() - a.item.ultimaMovimentacao.getTime());
}

/** Na fila para começar (e os parados de propósito, esperando alguém) — prazo mais perto primeiro. */
export function paraComecar<T extends Item>(itens: readonly T[]): T[] {
  const prazo = (x: T) => x.item.prazo?.getTime() ?? Number.POSITIVE_INFINITY;
  return itens
    .filter((x) => aberto(x) && !precisaDeAtencao(x.c) && x.c.coluna !== "ANDAMENTO")
    .sort((a, b) => prazo(a) - prazo(b) || a.item.ultimaMovimentacao.getTime() - b.item.ultimaMovimentacao.getTime());
}

// ─── Meu time: matriz pessoa × situação (02/12/2026, melhoria-947) ──────────
// As três listas com os itens de todo o time poluíam a tela do coordenador.
// No lugar, uma linha por pessoa e uma coluna por situação. Aqui cada item
// cai numa situação só (a mais urgente), para a linha somar o que a pessoa
// tem em aberto; o `resumirDia` conta prazo e coluna à parte (um atrasado
// parado entra nos dois), por isso não serve de total da matriz.

/** As situações da matriz, pela ordem da tela. */
export const SITUACOES_DO_TIME = [
  { chave: "atrasados", rotulo: "Atrasados", singular: "atrasado" },
  { chave: "parados", rotulo: "Parados", singular: "parado" },
  { chave: "vencendo", rotulo: "Vencem em breve", singular: "vence em breve" },
  { chave: "andamento", rotulo: "Em andamento", singular: "em andamento" },
  { chave: "fila", rotulo: "Para começar", singular: "para começar" },
] as const;
export type SituacaoDoTime = (typeof SITUACOES_DO_TIME)[number]["chave"];
export const ehSituacaoDoTime = (v: string | undefined): v is SituacaoDoTime => SITUACOES_DO_TIME.some((s) => s.chave === v);

/**
 * A situação de um item aberto na régua do `resumirDia` e da antiga Carga do
 * time: prazo vencido; senão parado (sem movimento ou esperando); senão vence
 * em breve; senão em andamento; senão para começar. Concluído não entra.
 */
export function situacaoDoTime(c: Classificacao): SituacaoDoTime | null {
  if (c.coluna === "CONCLUIDO") return null;
  if (c.prazo?.situacao === "VENCIDO") return "atrasados";
  if (c.coluna === "PARADO") return "parados";
  if (c.prazo?.situacao === "VENCENDO") return "vencendo";
  if (c.coluna === "ANDAMENTO") return "andamento";
  return "fila";
}

/** Quem é a linha: uma pessoa (o id), "sem" (sem responsável) ou "time" (os totais). */
export type LinhaDoTime = { chave: string; n: Record<SituacaoDoTime, number>; abertos: number; feitosNaSemana: number };

const linhaVazia = (chave: string): LinhaDoTime => ({
  chave,
  n: { atrasados: 0, parados: 0, vencendo: 0, andamento: 0, fila: 0 },
  abertos: 0,
  feitosNaSemana: 0,
});

/** O item está nesta linha? Item com dois responsáveis entra nas duas (como na Carga). */
function daLinha(x: Item, chave: string): boolean {
  if (chave === "time") return true;
  if (chave === "sem") return x.item.responsaveis.length === 0;
  return x.item.responsaveis.includes(chave);
}

/**
 * A matriz do time: a linha "Time" (itens distintos, não a soma das linhas),
 * uma por pessoa — mais atrasados primeiro, depois quem tem mais em aberto —
 * e a "Sem responsável", só quando há item aberto sem ninguém.
 */
export function matrizDoTime(
  itens: readonly Item[],
  agora: Date,
  nomeDe: (id: string) => string
): { time: LinhaDoTime; pessoas: LinhaDoTime[]; semResponsavel: LinhaDoTime | null } {
  const time = linhaVazia("time");
  const sem = linhaVazia("sem");
  const porPessoa = new Map<string, LinhaDoTime>();
  for (const x of itens) {
    const linhas = [time, ...(x.item.responsaveis.length === 0 ? [sem] : [])];
    for (const id of x.item.responsaveis) {
      if (!porPessoa.has(id)) porPessoa.set(id, linhaVazia(id));
      linhas.push(porPessoa.get(id)!);
    }
    const s = situacaoDoTime(x.c);
    if (s === null) {
      if (x.item.concluidoEm && agora.getTime() - x.item.concluidoEm.getTime() <= SEMANA) for (const l of linhas) l.feitosNaSemana++;
      continue;
    }
    for (const l of linhas) {
      l.n[s]++;
      l.abertos++;
    }
  }
  const pessoas = [...porPessoa.values()].sort(
    (a, b) => b.n.atrasados - a.n.atrasados || b.abertos - a.abertos || nomeDe(a.chave).localeCompare(nomeDe(b.chave), "pt-BR")
  );
  return { time, pessoas, semResponsavel: sem.abertos > 0 ? sem : null };
}

/**
 * A célula aberta quando a URL não escolhe uma: a da situação mais urgente
 * que tem item, na pessoa (ou no "Sem responsável") com mais itens nela.
 */
export function celulaMaisUrgente(linhas: readonly LinhaDoTime[]): { pessoa: string; situacao: SituacaoDoTime } | null {
  for (const { chave: situacao } of SITUACOES_DO_TIME) {
    let melhor: LinhaDoTime | null = null;
    for (const l of linhas) if (l.n[situacao] > 0 && (!melhor || l.n[situacao] > melhor.n[situacao])) melhor = l;
    if (melhor) return { pessoa: melhor.chave, situacao };
  }
  return null;
}

/**
 * Os itens de uma célula, na ordem das listas do Meu dia: o que pede atenção
 * pela `ordemDeAtencao`, o em andamento mais recente primeiro e a fila pelo
 * prazo mais perto.
 */
export function itensDaCelula<T extends Item>(itens: readonly T[], pessoa: string, situacao: SituacaoDoTime): T[] {
  const da = itens.filter((x) => daLinha(x, pessoa) && situacaoDoTime(x.c) === situacao);
  if (situacao === "andamento") return da.sort((a, b) => b.item.ultimaMovimentacao.getTime() - a.item.ultimaMovimentacao.getTime());
  if (situacao === "fila") {
    const prazo = (x: T) => x.item.prazo?.getTime() ?? Number.POSITIVE_INFINITY;
    return da.sort((a, b) => prazo(a) - prazo(b) || a.item.ultimaMovimentacao.getTime() - b.item.ultimaMovimentacao.getTime());
  }
  return da.sort(ordemDeAtencao);
}

/**
 * Os em aberto na ordem da tela Meu dia — pede agora, em andamento, para
 * começar. O "Meu dia" do Início mostra os primeiros (02/12/2026, decisão 62).
 */
export function abertosNaOrdemDoDia<T extends Item>(itens: readonly T[]): T[] {
  return [...pedeAgora(itens), ...andando(itens), ...paraComecar(itens)];
}
