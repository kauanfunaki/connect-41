// "Gerar com a Ceci" no Novo fluxo (02/12/2026, funcionalidade-983; decisões
// 29–37 dos Ajustes Gerais). A Ceci devolve a lista de etapas num formato fixo;
// esta regra monta o pedido (o formato, com telas e setores em lista fechada) e
// transforma a resposta numa lista que passa em `lerFluxo`: renumera os ids,
// conserta o que dá para consertar sem adivinhar (Início no topo, Fim no fim,
// decisão sem "Não", destino que não existe) e diz o que consertou.
//
// O que a Ceci preenche (decisão 34): etapas, decisões, quem executa e a tela
// do Connect. Prazo, entrada, saída, "se der erro" e a metodologia ficam com a
// pessoa — quanto menos a IA preenche, menos ela inventa.
//
// Regra pura, sem banco.

import { LIMITES_DO_FLUXO, TIPOS_DE_ETAPA, TIPOS_DE_EXECUTOR, type Etapa, type TipoDeEtapa, type TipoDeExecutor } from "./etapas";

/** O agente do catálogo (`src/lib/ia/catalogo.ts`). */
export const AGENTE_DOS_FLUXOS = "gerador_de_fluxo";

/** Gerações por pessoa por dia (decisão 32). */
export const GERACOES_POR_DIA = 10;

/** O tamanho da descrição que a pessoa escreve e do manual que vai ao modelo. */
export const LIMITE_DA_DESCRICAO = 4_000;
export const LIMITE_DO_MANUAL = 12_000;

export const FONTES_DA_GERACAO = ["texto", "manual"] as const;
export type FonteDaGeracao = (typeof FONTES_DA_GERACAO)[number];

export const SISTEMA_DA_GERACAO = [
  "Você é a Ceci, assistente de um escritório de contabilidade, e escreve o rascunho de um fluxo de processo do setor.",
  "Devolva a lista de etapas na ordem em que o processo acontece, em português do Brasil, com títulos curtos no infinitivo (ex.: \"Conferir os documentos\").",
  "Tipos: um \"inicio\" no topo, \"etapa\" para o que alguém faz, \"decisao\" para uma pergunta de sim ou não, e pelo menos um \"fim\".",
  // O gatilho (04/12/2026, bateria da Ceci): o Início vinha sempre "Início", e quem lia não sabia o que dispara o processo.
  "O título do \"inicio\" diz o que dispara o processo, o gatilho, como o texto conta (ex.: \"Cliente envia os documentos\", \"Todo dia 1º do mês\"); só \"Início\" se o texto não disser.",
  "Cada item tem um \"ref\" curto e único (ex.: \"r1\"). Destinos apontam para o ref de outro item: \"proxima\" (para onde a etapa vai; vazio = o item seguinte), \"sim\" e \"nao\" (só na decisão; o \"nao\" é obrigatório).",
  "Só crie decisão que o texto sustente; não invente ramos, prazos, valores nem nomes de clientes.",
  "Toda etapa e toda decisão têm quem executa: \"pessoa\" (com o setor da lista), \"robo\", \"integracao\" ou \"cliente\". Na dúvida, \"pessoa\" do setor do fluxo.",
  "A tela do Connect só da lista fechada; sem certeza, deixe vazio.",
  "Em \"avisos\", diga o que ficou incerto e a pessoa deve conferir.",
].join(" ");

/**
 * O texto que vai ao modelo: o setor e o nome do fluxo, as listas fechadas de
 * setores e telas e o processo. A action da tela e a bateria da Ceci
 * (scripts/bateria-ceci.ts) montam o pedido por aqui.
 */
export function pedidoDaGeracao(p: { setor: string; nome: string; labels: Record<string, string>; telas: readonly { href: string; rotulo: string }[]; fonteRotulo: string; fonte: string }): string {
  const setores = Object.keys(p.labels);
  return [
    `Setor do fluxo: ${p.labels[p.setor] ?? p.setor} (código "${p.setor}").`,
    `Nome do fluxo: ${p.nome}.`,
    `Setores do escritório (código — nome): ${setores.map((c) => `${c} — ${p.labels[c]}`).join("; ")}.`,
    `Telas do Connect (endereço — nome): ${p.telas.map((t) => `${t.href} — ${t.rotulo}`).join("; ")}.`,
    "",
    `O processo, a partir de ${p.fonteRotulo}:`,
    p.fonte,
  ].join("\n");
}

/**
 * O formato da resposta. Estrito: todo campo é obrigatório (vazio quando não
 * se aplica), e setores e telas só da lista do escritório.
 */
export function schemaDaGeracao(setores: readonly string[], telas: readonly string[]): Record<string, unknown> {
  return {
    type: "object",
    additionalProperties: false,
    required: ["etapas", "avisos"],
    properties: {
      etapas: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["ref", "tipo", "titulo", "executor", "setor", "tela", "proxima", "sim", "nao"],
          properties: {
            ref: { type: "string" },
            tipo: { type: "string", enum: [...TIPOS_DE_ETAPA] },
            titulo: { type: "string" },
            executor: { type: "string", enum: ["", ...TIPOS_DE_EXECUTOR] },
            setor: { type: "string", enum: ["", ...setores] },
            tela: { type: "string", enum: ["", ...telas] },
            proxima: { type: "string" },
            sim: { type: "string" },
            nao: { type: "string" },
          },
        },
      },
      avisos: { type: "array", items: { type: "string" } },
    },
  };
}

type ItemGerado = { ref: string; tipo: TipoDeEtapa; titulo: string; executor: TipoDeExecutor | ""; setor: string; tela: string; proxima: string; sim: string; nao: string };

function texto(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function lerItem(v: unknown): ItemGerado | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  const tipo = (TIPOS_DE_ETAPA as readonly unknown[]).includes(o.tipo) ? (o.tipo as TipoDeEtapa) : null;
  if (!tipo) return null;
  const executor = (TIPOS_DE_EXECUTOR as readonly unknown[]).includes(o.executor) ? (o.executor as TipoDeExecutor) : "";
  return {
    ref: texto(o.ref, 40),
    tipo,
    titulo: texto(o.titulo, LIMITES_DO_FLUXO.titulo),
    executor,
    setor: texto(o.setor, LIMITES_DO_FLUXO.setor),
    tela: texto(o.tela, LIMITES_DO_FLUXO.tela),
    proxima: texto(o.proxima, 40),
    sim: texto(o.sim, 40),
    nao: texto(o.nao, 40),
  };
}

export type RascunhoGerado = { ok: true; etapas: Etapa[]; avisos: string[] } | { ok: false; erro: string };

const TITULO_PADRAO: Record<TipoDeEtapa, string> = { inicio: "Início", etapa: "Etapa", decisao: "Decisão", fim: "Fim" };

/**
 * A resposta da Ceci como lista de etapas: ids `e1..eN` (os do modelo não são
 * confiáveis), destinos remapeados, setor e tela só da lista, e os consertos
 * sem adivinhação. Quem chama ainda passa o resultado em `lerFluxo`.
 */
export function etapasDaGeracao(valor: unknown, opcoes: { setores: ReadonlySet<string>; telas: ReadonlySet<string>; setorDoFluxo: string }): RascunhoGerado {
  const o = (typeof valor === "object" && valor !== null ? valor : {}) as Record<string, unknown>;
  const brutos = Array.isArray(o.etapas) ? o.etapas : [];
  const avisos = (Array.isArray(o.avisos) ? o.avisos : []).map((a) => texto(a, 300)).filter(Boolean).slice(0, 10);
  let itens = brutos.map(lerItem).filter((i): i is ItemGerado => i !== null).slice(0, LIMITES_DO_FLUXO.etapas - 2);
  if (itens.filter((i) => i.tipo !== "inicio" && i.tipo !== "fim").length === 0) return { ok: false, erro: "A Ceci não achou etapas no que foi descrito. Descreva o processo com mais detalhes." };

  // Um Início só, no topo.
  const inicio = itens.find((i) => i.tipo === "inicio");
  itens = itens.filter((i) => i.tipo !== "inicio");
  itens.unshift(inicio ?? { ref: "__inicio", tipo: "inicio", titulo: "Início", executor: "", setor: "", tela: "", proxima: "", sim: "", nao: "" });
  if (!inicio) avisos.push("A Ceci não marcou o Início: ele foi posto no topo.");

  // Pelo menos um Fim, e a lista termina num Fim.
  if (itens[itens.length - 1].tipo !== "fim") {
    itens.push({ ref: "__fim", tipo: "fim", titulo: "Fim", executor: "", setor: "", tela: "", proxima: "", sim: "", nao: "" });
    if (!brutos.some((b) => (b as { tipo?: unknown })?.tipo === "fim")) avisos.push("A Ceci não marcou o Fim: ele foi posto no fim da lista.");
  }

  // Ids novos; refs repetidos ficam com o primeiro.
  const idDoRef = new Map<string, string>();
  itens.forEach((it, i) => {
    if (it.ref && !idDoRef.has(it.ref)) idDoRef.set(it.ref, `e${i + 1}`);
  });
  const ultimoFim = `e${itens.length}`;
  const destino = (ref: string, proprio: string) => {
    const id = ref ? idDoRef.get(ref) : undefined;
    return id && id !== proprio ? id : undefined;
  };

  let decisoesConsertadas = 0, semExecutor = 0;
  const etapas: Etapa[] = itens.map((it, i) => {
    const id = `e${i + 1}`;
    const e: Etapa = { id, tipo: it.tipo, titulo: it.titulo || TITULO_PADRAO[it.tipo] };
    if (it.tipo === "etapa" || it.tipo === "decisao") {
      if (it.executor === "pessoa") e.executor = { tipo: "pessoa", setor: opcoes.setores.has(it.setor) ? it.setor : opcoes.setorDoFluxo };
      else if (it.executor) e.executor = { tipo: it.executor };
      // A regra do prompt ("na dúvida, pessoa do setor do fluxo") vale também quando o modelo deixa vazio.
      else { e.executor = { tipo: "pessoa", setor: opcoes.setorDoFluxo }; semExecutor++; }
      if (it.tela && opcoes.telas.has(it.tela)) e.tela = it.tela;
    }
    if (it.tipo === "inicio" || it.tipo === "etapa") {
      const p = destino(it.proxima, id);
      if (p) e.proxima = p;
    }
    if (it.tipo === "decisao") {
      const sim = destino(it.sim, id);
      let nao = destino(it.nao, id);
      if (!nao || nao === sim) {
        nao = ultimoFim !== sim ? ultimoFim : undefined;
        decisoesConsertadas++;
      }
      if (sim) e.sim = sim;
      if (nao) e.nao = nao;
    }
    return e;
  });
  if (semExecutor > 0) avisos.push(`${semExecutor === 1 ? "Uma etapa veio" : `${semExecutor} etapas vieram`} sem quem executa: ficou a pessoa do setor do fluxo. Confira.`);
  if (decisoesConsertadas > 0) avisos.push(`${decisoesConsertadas === 1 ? "Uma decisão veio" : `${decisoesConsertadas} decisões vieram`} sem o caminho do "Não": ligado ao Fim. Confira.`);
  return { ok: true, etapas, avisos };
}
