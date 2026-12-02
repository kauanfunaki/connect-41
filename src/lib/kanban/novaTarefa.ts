// A "Nova tarefa" em modal, no modelo do ClickUp (02/12/2026, funcionalidade-954,
// escolha P3-C: A). O modal manda um objeto só, e esta é a leitura dele — a
// mesma no navegador (para o botão "Criar") e no servidor (que não confia no
// navegador). Também lê os modelos de tarefa do setor e monta o rascunho da
// descrição que a Ceci escreve.
//
// Regra pura, sem banco.

import { ehCorDaCapa, type CorDaCapa } from "@/lib/kanban/capa";

export const ABAS_DA_NOVA_TAREFA = ["TAREFA", "REUNIAO", "RECORRENTE"] as const;
export type AbaDaNovaTarefa = (typeof ABAS_DA_NOVA_TAREFA)[number];

export const ROTULO_DA_ABA: Record<AbaDaNovaTarefa, string> = {
  TAREFA: "Tarefa",
  REUNIAO: "Reunião",
  RECORRENTE: "Recorrente",
};

export const FREQUENCIAS = ["DAILY", "WEEKLY", "BIWEEKLY", "MONTHLY"] as const;
export type Frequencia = (typeof FREQUENCIAS)[number];

export const ROTULO_DA_FREQUENCIA: Record<Frequencia, string> = {
  DAILY: "Diária",
  WEEKLY: "Semanal",
  BIWEEKLY: "Quinzenal",
  MONTHLY: "Mensal",
};

export const PROVEDORES_DA_REUNIAO = ["GOOGLE", "MICROSOFT"] as const;
export type ProvedorDaReuniao = (typeof PROVEDORES_DA_REUNIAO)[number];

/** "Escrever com a Ceci": rascunhos por pessoa por dia (decisão do Kauan, 02/12/2026). */
export const LIMITE_DE_RASCUNHOS_POR_DIA = 20;

/** O agente do catálogo que escreve o rascunho (`src/lib/ia/catalogo.ts`). */
export const AGENTE_DA_DESCRICAO = "redator_de_tarefa";

export const LIMITES_DA_NOVA_TAREFA = {
  titulo: 200,
  descricao: 20_000,
  nomeDoModelo: 80,
  lista: 50,
  estimativaMin: 100_000,
} as const;

export type ReuniaoDaNovaTarefa = {
  /** "AAAA-MM-DDTHH:mm", no horário de São Paulo (o `datetime-local`). */
  inicio: string;
  fim: string;
  provedor: ProvedorDaReuniao;
};

export type DadosDaNovaTarefa = {
  aba: AbaDaNovaTarefa;
  titulo: string;
  /** HTML do editor; o servidor limpa antes de gravar. */
  descricao: string;
  stageId: string;
  responsaveis: string[];
  etiquetas: string[];
  /** "AAAA-MM-DD" ou nulo. */
  vencimento: string | null;
  prioridade: number;
  /** A empresa ou a pessoa da tarefa, conforme a lista. */
  entidadeId: string | null;
  capa: CorDaCapa | null;
  estimativaMin: number | null;
  /** Só na aba Recorrente. */
  frequencia: Frequencia | null;
  /** Só na aba Reunião. */
  reuniao: ReuniaoDaNovaTarefa | null;
};

/** O que um modelo guarda: o jeito da tarefa, sem datas, empresa nem coluna. */
export type DadosDoModelo = Pick<
  DadosDaNovaTarefa,
  "aba" | "titulo" | "descricao" | "responsaveis" | "etiquetas" | "prioridade" | "capa" | "estimativaMin" | "frequencia"
>;

export type Leitura<T> = { ok: true; dados: T } | { ok: false; erro: string };

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const DATA_E_HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

function texto(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function ids(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const vistos = new Set<string>();
  for (const x of v) {
    if (typeof x === "string" && x.trim() && x.length <= 191) vistos.add(x.trim());
    if (vistos.size >= LIMITES_DA_NOVA_TAREFA.lista) break;
  }
  return [...vistos];
}

function dataValida(v: string): boolean {
  if (!DATA.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function prioridade(v: unknown): number {
  return v === 1 || v === 2 ? v : 0;
}

function estimativa(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isInteger(v) || v <= 0 || v > LIMITES_DA_NOVA_TAREFA.estimativaMin) return null;
  return v;
}

function aba(v: unknown): AbaDaNovaTarefa {
  return (ABAS_DA_NOVA_TAREFA as readonly unknown[]).includes(v) ? (v as AbaDaNovaTarefa) : "TAREFA";
}

function frequencia(v: unknown): Frequencia | null {
  return (FREQUENCIAS as readonly unknown[]).includes(v) ? (v as Frequencia) : null;
}

/** A descrição do editor está vazia de verdade? O editor manda "<p></p>" sem nada. */
export function descricaoVazia(html: string): boolean {
  return html.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim() === "";
}

/**
 * Lê o que o modal mandou. Recusa o que não dá para gravar, com a frase que a
 * tela mostra; o resto (lista repetida, prioridade fora da escala, estimativa
 * estranha) é acertado sem barrar.
 */
export function lerNovaTarefa(v: unknown, { temEntidade }: { temEntidade: boolean }): Leitura<DadosDaNovaTarefa> {
  if (typeof v !== "object" || v === null) return { ok: false, erro: "Não deu para ler a tarefa. Tente de novo." };
  const o = v as Record<string, unknown>;

  const titulo = texto(o.titulo);
  const entidadeId = temEntidade ? texto(o.entidadeId) || null : null;
  if (!titulo && !entidadeId) return { ok: false, erro: "Dê um nome à tarefa." };
  if (titulo.length > LIMITES_DA_NOVA_TAREFA.titulo) return { ok: false, erro: `O nome passa de ${LIMITES_DA_NOVA_TAREFA.titulo} caracteres.` };

  const stageId = texto(o.stageId);
  if (!stageId) return { ok: false, erro: "Escolha a situação da tarefa." };

  const descricaoBruta = typeof o.descricao === "string" ? o.descricao : "";
  if (descricaoBruta.length > LIMITES_DA_NOVA_TAREFA.descricao) return { ok: false, erro: "A descrição ficou longa demais." };

  const vencimento = texto(o.vencimento) || null;
  if (vencimento && !dataValida(vencimento)) return { ok: false, erro: "O vencimento não é uma data válida." };

  const capaBruta = o.capa ?? null;
  const capa = ehCorDaCapa(capaBruta) ? capaBruta : null;

  const qualAba = aba(o.aba);
  let freq: Frequencia | null = null;
  let reuniao: ReuniaoDaNovaTarefa | null = null;

  if (qualAba === "RECORRENTE") {
    freq = frequencia(o.frequencia);
    if (!freq) return { ok: false, erro: "Escolha de quanto em quanto tempo a tarefa se repete." };
  }

  if (qualAba === "REUNIAO") {
    const r = (typeof o.reuniao === "object" && o.reuniao !== null ? o.reuniao : {}) as Record<string, unknown>;
    const inicio = texto(r.inicio);
    const fim = texto(r.fim);
    const provedor = (PROVEDORES_DA_REUNIAO as readonly unknown[]).includes(r.provedor) ? (r.provedor as ProvedorDaReuniao) : null;
    if (!DATA_E_HORA.test(inicio) || !DATA_E_HORA.test(fim)) return { ok: false, erro: "Informe o início e o fim da reunião." };
    if (fim <= inicio) return { ok: false, erro: "O fim da reunião precisa ser depois do início." };
    if (!provedor) return { ok: false, erro: "Escolha onde a reunião acontece: Google Meet ou Teams." };
    reuniao = { inicio, fim, provedor };
  }

  return {
    ok: true,
    dados: {
      aba: qualAba,
      titulo,
      descricao: descricaoVazia(descricaoBruta) ? "" : descricaoBruta,
      stageId,
      responsaveis: ids(o.responsaveis),
      etiquetas: ids(o.etiquetas),
      vencimento,
      prioridade: prioridade(o.prioridade),
      entidadeId,
      capa,
      estimativaMin: estimativa(o.estimativaMin),
      frequencia: freq,
      reuniao,
    },
  };
}

/**
 * O modelo gravado, lido com folga: o que não serve mais (uma cor fora da
 * paleta, uma aba desconhecida) cai no vazio em vez de quebrar o modal.
 * Etiquetas e responsáveis que saíram do setor são filtrados na tela.
 */
export function lerDadosDoModelo(v: unknown): DadosDoModelo {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const capaBruta = o.capa ?? null;
  return {
    aba: aba(o.aba),
    titulo: texto(o.titulo).slice(0, LIMITES_DA_NOVA_TAREFA.titulo),
    descricao: typeof o.descricao === "string" ? o.descricao.slice(0, LIMITES_DA_NOVA_TAREFA.descricao) : "",
    responsaveis: ids(o.responsaveis),
    etiquetas: ids(o.etiquetas),
    prioridade: prioridade(o.prioridade),
    capa: ehCorDaCapa(capaBruta) ? capaBruta : null,
    estimativaMin: estimativa(o.estimativaMin),
    frequencia: frequencia(o.frequencia),
  };
}

/** O que vai para o modelo, a partir do que está no modal. */
export function modeloDaTarefa(d: Partial<DadosDaNovaTarefa>): DadosDoModelo {
  return lerDadosDoModelo(d);
}

export function lerNomeDoModelo(v: unknown): Leitura<string> {
  const nome = texto(v);
  if (!nome) return { ok: false, erro: "Dê um nome ao modelo." };
  if (nome.length > LIMITES_DA_NOVA_TAREFA.nomeDoModelo) return { ok: false, erro: `O nome do modelo passa de ${LIMITES_DA_NOVA_TAREFA.nomeDoModelo} caracteres.` };
  return { ok: true, dados: nome };
}

// ── Rascunho da Ceci ────────────────────────────────────────────────────────

/** O que a Ceci devolve: um parágrafo de contexto e os passos, em texto puro. */
export type RascunhoDaCeci = { resumo: string; passos: string[] };

export const SCHEMA_DO_RASCUNHO = {
  type: "object",
  additionalProperties: false,
  required: ["resumo", "passos"],
  properties: {
    resumo: { type: "string", description: "Uma ou duas frases: o que é a tarefa e para que serve." },
    passos: {
      type: "array",
      description: "De 2 a 8 passos curtos, no infinitivo, na ordem em que se fazem.",
      items: { type: "string" },
    },
  },
} as const;

export function lerRascunhoDaCeci(v: unknown): RascunhoDaCeci | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  const resumo = texto(o.resumo).slice(0, 600);
  const passos = Array.isArray(o.passos)
    ? o.passos.map(texto).filter(Boolean).slice(0, 12).map((p) => p.slice(0, 300))
    : [];
  if (!resumo && passos.length === 0) return null;
  return { resumo, passos };
}

function escapar(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** O rascunho no HTML do editor: o resumo num parágrafo e os passos numa lista. */
export function htmlDoRascunho(r: RascunhoDaCeci): string {
  const partes: string[] = [];
  if (r.resumo) partes.push(`<p>${escapar(r.resumo)}</p>`);
  if (r.passos.length > 0) partes.push(`<ul>${r.passos.map((p) => `<li>${escapar(p)}</li>`).join("")}</ul>`);
  return partes.join("");
}
