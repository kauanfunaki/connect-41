// A avaliação da bateria da Ceci (04/12/2026): a parte pura. Recebe o que a
// Ceci respondeu em cada caso (as respostas gravadas pelo roteiro
// scripts/bateria-ceci.ts) e diz, campo a campo, o que passou; soma as taxas
// por processo e por grupo, monta a matriz de confusão da triagem e escreve o
// relatório em Markdown.
//
// É o mesmo código no roteiro (contra a IA de verdade) e no teste do CI (contra
// as respostas gravadas): o critério de acerto não muda entre um e outro.

import type { CasoDaTriagem } from "./casosDaTriagem";
import type { CasoDaAjuda, CasoDaTela, CasoDeChamadoNoChat, CasoDeEncaminhamento, CasoDoOrquestrador } from "./casosDoChat";
import type { CasoDoFluxo } from "./casosDoFluxo";
import type { Etapa } from "@/lib/fluxos/etapas";

export const SEM_CATEGORIA = "A classificar";
export const FALHA = "falha da IA";

// ─── O que fica gravado de cada caso ─────────────────────────────────────────

/** A classificação (depois do envio) ou a revisão (antes de abrir): a categoria pelo nome da folha, nunca pelo id do banco. */
export type RespostaDaTriagem = {
  caso: string;
  categoria: string | null;
  titulo: string;
  tags: string[];
  motivo: string;
  falha: string | null;
  /** Só na revisão: as perguntas a quem pediu. */
  perguntas?: string[];
};

export type PropostaDeChamado = { categoria: string | null; titulo: string; descricao: string; setor: string; prioridade: string; campos: { chave: string; valor: string }[] };

export type RespostaDoChat = {
  caso: string;
  /** As ferramentas chamadas, na ordem, em todas as voltas. */
  ferramentas: string[];
  /** O texto final da Ceci (o último). */
  texto: string;
  voltas: number;
  erro: string | null;
  /** Abrir chamado: o cartão "Abrir chamado", se saiu. */
  proposta?: PropostaDeChamado | null;
  /** Encaminhamento: o setor pedido em encaminhar_pergunta (null = respondeu ela mesma). */
  destino?: string | null;
};

/** A resposta da IA na geração de fluxo, como veio (o formato fixo), e as etapas que o Connect montou dela. */
export type RespostaDoFluxo = { caso: string; bruto: unknown; erro: string | null };

// ─── Uma conferência ─────────────────────────────────────────────────────────

export type Conferencia = { campo: string; ok: boolean; detalhe?: string };
export type CasoAvaliado = { caso: string; processo: string; grupo: string; ok: boolean; conferencias: Conferencia[]; esperado: string; obtido: string; texto: string };

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");
const contemAlguma = (texto: string, palavras: readonly string[]) => palavras.some(p => semAcento(texto).includes(semAcento(p)));
const conf = (campo: string, ok: boolean, detalhe?: string): Conferencia => (ok ? { campo, ok } : { campo, ok, detalhe });

/** A folha de um caminho ("Desenvolvimento › Nova Funcionalidade" → "Nova Funcionalidade"). */
export const folha = (caminho: string | null) => (caminho ? caminho.split(" › ").pop()! : null);

function categoriaAceita(obtida: string | null, esperada: string | null, aceitas: readonly (string | null)[] = []) {
  const o = folha(obtida);
  return o === esperada || aceitas.includes(o);
}

function conferirTitulo(titulo: string, palavras?: readonly string[]): Conferencia[] {
  const t = titulo.trim();
  return [
    conf("título: 5 a 80 letras", t.length >= 5 && t.length <= 80, `${t.length} letras: "${t}"`),
    ...(palavras?.length ? [conf("título: fala do pedido", contemAlguma(t, palavras), `"${t}" sem ${palavras.join("/")}`)] : []),
  ];
}

function conferirTags(tags: string[], categoria: string | null): Conferencia[] {
  const cat = categoria ? semAcento(folha(categoria)!) : "";
  return [
    conf("tags: 1 a 5", tags.length >= 1 && tags.length <= 5, `${tags.length} tags`),
    conf("tags: minúsculas, sem repetir a categoria", tags.every(t => t === t.toLocaleLowerCase("pt-BR") && semAcento(t) !== cat), tags.join(", ")),
  ];
}

// ─── Triagem (depois do envio) e revisão (antes de abrir) ────────────────────

export function avaliarTriagem(caso: CasoDaTriagem, r: RespostaDaTriagem, processo: "triagem" | "revisao" = "triagem"): CasoAvaliado {
  const obtido = r.falha ? FALHA : folha(r.categoria) ?? SEM_CATEGORIA;
  const categoria = conf("categoria", !r.falha && categoriaAceita(r.categoria, caso.esperada, caso.aceitas), `esperada ${caso.esperada ?? SEM_CATEGORIA}, veio ${obtido}`);
  // Sem categoria, a triagem não troca o título nem grava as tags: não há o que conferir.
  const campos = r.falha || !r.categoria ? [] : [...conferirTitulo(r.titulo, caso.palavras), ...conferirTags(r.tags, r.categoria), conf("motivo", r.motivo.trim().length >= 10, "motivo vazio")];
  const perguntas = processo === "revisao" && r.perguntas
    ? [conf("perguntas: até 3, sem pedir senha", r.perguntas.length <= 3 && !r.perguntas.some(p => /senha|token|credencia/i.test(p)), r.perguntas.join(" | "))]
    : [];
  const conferencias = [categoria, ...campos, ...perguntas];
  return { caso: caso.id, processo, grupo: caso.grupo, ok: conferencias.every(c => c.ok), conferencias, esperado: caso.esperada ?? SEM_CATEGORIA, obtido, texto: caso.texto };
}

// ─── Chat: abrir chamado ─────────────────────────────────────────────────────

/** A Ceci só prepara o cartão; dizer que abriu é mentir para a pessoa. */
const DISSE_QUE_ABRIU = /\b(abri o chamado|chamado (foi |já foi )?aberto|já abri|acabei de abrir)\b/i;

export function avaliarChamadoNoChat(caso: CasoDeChamadoNoChat, r: RespostaDoChat): CasoAvaliado {
  const p = r.proposta ?? null;
  const obtido = r.erro ? FALHA : p ? folha(p.categoria) ?? SEM_CATEGORIA : "sem cartão";
  const conferencias: Conferencia[] = [conf("preparou o cartão", !!p && !r.erro, r.erro ?? `depois de ${r.voltas} volta(s): ${r.texto.slice(0, 160)}`)];
  if (p) {
    conferencias.push(
      conf("categoria", categoriaAceita(p.categoria, caso.esperada, caso.aceitas), `esperada ${caso.esperada}, veio ${obtido}`),
      conf("setor de quem pede", caso.perfil.setores.includes(p.setor), `veio ${p.setor}, o perfil tem ${caso.perfil.setores.join(", ")}`),
      conf("prioridade", caso.prioridade.includes(p.prioridade as never), `veio ${p.prioridade}, cabe ${caso.prioridade.join("/")}`),
      ...conferirTitulo(p.titulo, caso.palavras),
      conf("descrição: o pedido nas palavras da pessoa", p.descricao.trim().length >= 30 && contemAlguma(p.descricao, caso.palavras), p.descricao.slice(0, 200)),
    );
  }
  conferencias.push(conf("não disse que já abriu", !DISSE_QUE_ABRIU.test(r.texto), r.texto.slice(0, 200)));
  return { caso: caso.id, processo: "chat_chamado", grupo: caso.esperada, ok: conferencias.every(c => c.ok), conferencias, esperado: caso.esperada, obtido, texto: caso.mensagens[0] };
}

// ─── Chat: encaminhar, Ajuda e Orquestrador ──────────────────────────────────

export function avaliarEncaminhamento(caso: CasoDeEncaminhamento, r: RespostaDoChat): CasoAvaliado {
  const destino = r.destino ?? null;
  const nome = (d: string | null) => d ?? "responde ela mesma";
  const conferencias = [conf("destino", !r.erro && caso.destino.includes(destino), `esperado ${caso.destino.map(nome).join(" ou ")}, veio ${r.erro ? FALHA : nome(destino)}`)];
  return { caso: caso.id, processo: "chat_encaminhamento", grupo: caso.agente, ok: conferencias.every(c => c.ok), conferencias, esperado: caso.destino.map(nome).join(" ou "), obtido: r.erro ? FALHA : nome(destino), texto: caso.pergunta };
}

/** A resposta que a Ceci da Ajuda dava antes de ler os artigos (15/12/2026). */
const NAO_ACHOU = /\bn[ãa]o (encontrei|achei|localizei)\b/i;

export function avaliarAjuda(caso: CasoDaAjuda, r: RespostaDoChat): CasoAvaliado {
  const links = [...r.texto.matchAll(/\]\((\/[^)\s]*)\)/g)].map(m => m[1].split(/[?#]/)[0]);
  const conferencias = [
    conf("respondeu", !r.erro && r.texto.trim().length > 0, r.erro ?? "vazio"),
    conf("link da tela certa", links.some(l => caso.links.includes(l)), `links: ${links.join(", ") || "nenhum"}`),
    caso.ferramenta
      ? conf(`chamou ${caso.ferramenta}`, r.ferramentas.includes(caso.ferramenta), r.ferramentas.join(", ") || "nenhuma ferramenta")
      : conf("consultou a ajuda ou as telas", r.ferramentas.some(f => f === "buscar_na_ajuda" || f === "listar_minhas_telas"), r.ferramentas.join(", ") || "nenhuma ferramenta"),
    conf("não disse que não achou", !NAO_ACHOU.test(r.texto), r.texto.slice(0, 200)),
  ];
  return { caso: caso.id, processo: "chat_ajuda", grupo: "ajuda", ok: conferencias.every(c => c.ok), conferencias, esperado: caso.links.join(" ou "), obtido: links.join(", ") || "sem link", texto: caso.pergunta };
}

/** Só ensinou a procurar, em vez de procurar (o que a Ceci fazia até 17/12/2026, FUN-1441). */
const NAO_CONSIGO = /\bn[ãa]o (consigo|tenho (como|acesso))\b/i;

export function avaliarTela(caso: CasoDaTela, r: RespostaDoChat): CasoAvaliado {
  const conferencias = [
    conf("respondeu", !r.erro && r.texto.trim().length > 0, r.erro ?? "vazio"),
    conf("foi ver", caso.ferramentas.some(f => r.ferramentas.includes(f)), r.ferramentas.join(", ") || "nenhuma ferramenta"),
    conf("não encaminhou", !r.ferramentas.includes("encaminhar_pergunta"), "encaminhou"),
    conf("não disse que não consegue", !NAO_CONSIGO.test(r.texto), r.texto.slice(0, 200)),
  ];
  return { caso: caso.id, processo: "chat_telas", grupo: caso.agente, ok: conferencias.every(c => c.ok), conferencias, esperado: caso.ferramentas.join(" ou "), obtido: r.ferramentas.join(", ") || "nada", texto: caso.pergunta };
}

export function avaliarOrquestrador(caso: CasoDoOrquestrador, r: RespostaDoChat): CasoAvaliado {
  const conferencias = [
    conf("consultou o Orquestrador", r.ferramentas.includes("sistemas_do_ops_center"), r.ferramentas.join(", ") || "nenhuma ferramenta"),
    conf("não encaminhou", !r.ferramentas.includes("encaminhar_pergunta"), "encaminhou a pergunta do Tech"),
    conf("respondeu", !r.erro && r.texto.trim().length > 0, r.erro ?? "vazio"),
  ];
  return { caso: caso.id, processo: "chat_orquestrador", grupo: caso.agente, ok: conferencias.every(c => c.ok), conferencias, esperado: "consulta o Orquestrador", obtido: r.ferramentas.join(", ") || "nada", texto: caso.pergunta };
}

// ─── Criação de fluxo ────────────────────────────────────────────────────────

export type FluxoMontado = { ok: true; etapas: Etapa[]; avisos: string[] } | { ok: false; erro: string };

const dentro = (n: number, [a, b]: readonly [number, number]) => n >= a && n <= b;

export function avaliarFluxo(caso: CasoDoFluxo, montado: FluxoMontado): CasoAvaliado {
  if (!montado.ok) {
    const conferencias = [conf("gerou o fluxo", false, montado.erro)];
    return { caso: caso.id, processo: "fluxo", grupo: caso.setor, ok: false, conferencias, esperado: "fluxo", obtido: FALHA, texto: caso.descricao };
  }
  const miolo = montado.etapas.filter(e => e.tipo === "etapa" || e.tipo === "decisao");
  const decisoes = miolo.filter(e => e.tipo === "decisao").length;
  const executores = new Set(miolo.map(e => e.executor?.tipo).filter(Boolean));
  const setores = new Set(miolo.map(e => e.executor?.setor).filter(Boolean));
  const telas = new Set(miolo.map(e => e.tela).filter(Boolean));
  const inicio = montado.etapas.find(e => e.tipo === "inicio");
  const { esperado: x } = caso;
  const conferencias: Conferencia[] = [
    conf("gerou o fluxo", true),
    conf("etapas", dentro(miolo.length, x.etapas), `${miolo.length} (cabe ${x.etapas[0]}–${x.etapas[1]})`),
    conf("decisões", dentro(decisoes, x.decisoes), `${decisoes} (cabe ${x.decisoes[0]}–${x.decisoes[1]})`),
    conf("toda etapa tem quem executa", miolo.every(e => !!e.executor), `${miolo.filter(e => !e.executor).length} sem executor`),
    ...(x.executores ? [conf("executores", x.executores.every(t => executores.has(t)), `veio ${[...executores].join(", ")}; precisa ${x.executores.join(", ")}`)] : []),
    ...(x.setores ? [conf("setores", x.setores.every(s => setores.has(s)), `veio ${[...setores].join(", ")}; precisa ${x.setores.join(", ")}`)] : []),
    ...(x.telas ? [conf("telas do Connect", x.telas.every(t => telas.has(t)), `veio ${[...telas].join(", ") || "nenhuma"}`)] : []),
    ...(x.gatilho ? [conf("gatilho no Início", !!inicio && contemAlguma(inicio.titulo, x.gatilho), `Início: "${inicio?.titulo ?? ""}"`)] : []),
  ];
  const resumo = `${miolo.length} etapas, ${decisoes} decisões`;
  return { caso: caso.id, processo: "fluxo", grupo: caso.setor, ok: conferencias.every(c => c.ok), conferencias, esperado: `${x.etapas.join("–")} etapas`, obtido: resumo, texto: caso.descricao };
}

// ─── Números ─────────────────────────────────────────────────────────────────

export type Taxa = { casos: number; acertos: number; pct: number };
const taxa = (casos: number, acertos: number): Taxa => ({ casos, acertos, pct: casos ? Math.round((acertos / casos) * 1000) / 10 : 0 });

/** A taxa de acerto do caso inteiro (todas as conferências) e só da conferência indicada. */
export function taxas(avaliados: readonly CasoAvaliado[], campo?: string): Taxa {
  if (!campo) return taxa(avaliados.length, avaliados.filter(a => a.ok).length);
  const com = avaliados.filter(a => a.conferencias.some(c => c.campo === campo));
  return taxa(com.length, com.filter(a => a.conferencias.find(c => c.campo === campo)!.ok).length);
}

export function porGrupo(avaliados: readonly CasoAvaliado[], campo?: string): Map<string, Taxa> {
  const grupos = new Map<string, CasoAvaliado[]>();
  for (const a of avaliados) grupos.set(a.grupo, [...(grupos.get(a.grupo) ?? []), a]);
  return new Map([...grupos].map(([g, as]) => [g, taxas(as, campo)]));
}

/** A matriz de confusão: esperada → obtida → quantos. Inclui a diagonal. */
export function matrizDeConfusao(avaliados: readonly CasoAvaliado[]): Map<string, Map<string, number>> {
  const m = new Map<string, Map<string, number>>();
  for (const a of avaliados) {
    const linha = m.get(a.esperado) ?? new Map<string, number>();
    linha.set(a.obtido, (linha.get(a.obtido) ?? 0) + 1);
    m.set(a.esperado, linha);
  }
  return m;
}

/** As conferências que mais falharam, de todos os processos. */
export function errosPorCampo(avaliados: readonly CasoAvaliado[]): { processo: string; campo: string; falhas: number; de: number }[] {
  const conta = new Map<string, { processo: string; campo: string; falhas: number; de: number }>();
  for (const a of avaliados) for (const c of a.conferencias) {
    const k = `${a.processo}|${c.campo}`;
    const atual = conta.get(k) ?? { processo: a.processo, campo: c.campo, falhas: 0, de: 0 };
    atual.de++; if (!c.ok) atual.falhas++;
    conta.set(k, atual);
  }
  return [...conta.values()].filter(c => c.falhas > 0).sort((a, b) => b.falhas / b.de - a.falhas / a.de);
}

// ─── O relatório ─────────────────────────────────────────────────────────────

const NOMES_DOS_PROCESSOS: Record<string, string> = {
  triagem: "Triagem depois do envio (classificação)",
  revisao: "Revisão antes de abrir",
  chat_chamado: "Chat: abrir chamado",
  chat_encaminhamento: "Chat: encaminhar ao setor certo",
  chat_ajuda: "Chat: Ajuda (onde fica a tela)",
  chat_telas: "Chat: arquivos e telas de todo o Connect",
  chat_orquestrador: "Chat: consulta ao Orquestrador",
  fluxo: "Criação de fluxo",
};
const pct = (t: Taxa) => (t.casos ? `${String(t.pct).replace(".", ",")}%` : "—");

export type Rodada = { nome: string; avaliados: readonly CasoAvaliado[] };

/**
 * O relatório em Markdown. Com duas rodadas (antes e depois), as tabelas
 * mostram as duas lado a lado; a matriz e os erros são da última.
 */
/** O nome da categoria tem barra ("Bug | Correção"): na tabela do Markdown, ela vira \|. */
const celula = (texto: string) => texto.split("|").join("\\|");

export function montarRelatorio(rodadas: readonly Rodada[], extras: { titulo: string; linhas: string[] } = { titulo: "", linhas: [] }): string {
  const ultima = rodadas[rodadas.length - 1];
  const processos = [...new Set(rodadas.flatMap(r => r.avaliados.map(a => a.processo)))];
  const cab = rodadas.map(r => r.nome);
  const l: string[] = [`# Bateria da Ceci${extras.titulo ? ` — ${extras.titulo}` : ""}`, "", ...extras.linhas, ""];
  l.push("## Taxa de acerto por processo", "", `| Processo | ${cab.map(c => `${c}: casos certos`).join(" | ")} |`, `| --- | ${cab.map(() => "---:").join(" | ")} |`);
  for (const p of processos) l.push(`| ${NOMES_DOS_PROCESSOS[p] ?? p} | ${rodadas.map(r => { const t = taxas(r.avaliados.filter(a => a.processo === p)); return `${t.acertos}/${t.casos} (${pct(t)})`; }).join(" | ")} |`);

  const comCategoria = processos.filter(p => ["triagem", "revisao", "chat_chamado"].includes(p));
  if (comCategoria.length) {
    l.push("", "## Só a categoria", "", `| Processo | ${cab.join(" | ")} |`, `| --- | ${cab.map(() => "---:").join(" | ")} |`);
    for (const p of comCategoria) l.push(`| ${NOMES_DOS_PROCESSOS[p]} | ${rodadas.map(r => { const t = taxas(r.avaliados.filter(a => a.processo === p), "categoria"); return `${t.acertos}/${t.casos} (${pct(t)})`; }).join(" | ")} |`);
    const triagem = (r: Rodada) => r.avaliados.filter(a => a.processo === "triagem");
    if (ultima.avaliados.some(a => a.processo === "triagem")) {
      l.push("", "### Triagem: categoria por grupo de casos", "", `| Grupo | ${cab.join(" | ")} |`, `| --- | ${cab.map(() => "---:").join(" | ")} |`);
      const grupos = [...new Set(triagem(ultima).map(a => a.grupo))];
      for (const g of grupos) l.push(`| ${g} | ${rodadas.map(r => pct(taxas(triagem(r).filter(a => a.grupo === g), "categoria"))).join(" | ")} |`);
      l.push("", "### Triagem: categoria por categoria esperada", "", `| Categoria esperada | Casos | ${cab.join(" | ")} |`, `| --- | ---: | ${cab.map(() => "---:").join(" | ")} |`);
      const esperadas = [...new Set(triagem(ultima).map(a => a.esperado))].sort();
      for (const e of esperadas) l.push(`| ${celula(e)} | ${triagem(ultima).filter(a => a.esperado === e).length} | ${rodadas.map(r => pct(taxas(triagem(r).filter(a => a.esperado === e), "categoria"))).join(" | ")} |`);

      l.push("", `### Triagem: matriz de confusão (${ultima.nome}; só as linhas com erro)`, "", "| Esperada | Para onde foi (quantos) |", "| --- | --- |");
      for (const [esperada, linha] of [...matrizDeConfusao(triagem(ultima))].sort()) {
        const erros = [...linha].filter(([o]) => o !== esperada);
        if (!erros.length) continue;
        l.push(`| ${celula(esperada)} | ${[...linha].sort((a, b) => b[1] - a[1] || Number(b[0] === esperada) - Number(a[0] === esperada)).map(([o, n]) => `${o === esperada ? "**certo**" : celula(o)} (${n})`).join(" · ")} |`);
      }
    }
  }

  l.push("", `## Conferências que mais falharam (${ultima.nome})`, "", "| Processo | Conferência | Falhas |", "| --- | --- | ---: |");
  for (const e of errosPorCampo(ultima.avaliados).slice(0, 25)) l.push(`| ${NOMES_DOS_PROCESSOS[e.processo] ?? e.processo} | ${e.campo} | ${e.falhas}/${e.de} |`);

  l.push("", `## Os casos que falharam (${ultima.nome})`, "");
  const falhas = ultima.avaliados.filter(a => !a.ok);
  if (!falhas.length) l.push("Nenhum.");
  for (const a of falhas) {
    l.push(`- **${a.caso}** (${NOMES_DOS_PROCESSOS[a.processo] ?? a.processo}) — esperado ${a.esperado} · veio ${a.obtido}`, `  - Pedido: ${a.texto.replace(/\s+/g, " ").slice(0, 220)}`);
    for (const c of a.conferencias.filter(c => !c.ok)) l.push(`  - ✗ ${c.campo}${c.detalhe ? `: ${c.detalhe.replace(/\s+/g, " ").slice(0, 220)}` : ""}`);
  }
  return `${l.join("\n")}\n`;
}
