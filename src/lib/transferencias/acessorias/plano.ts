/**
 * O que cada solicitação finalizada do Acessórias vira nas Transferências
 * (17/12/2026, MIG-1440). Regra pura, sem banco: o script
 * `scripts/acessorias/importar-solicitacoes.ts` lê, pede o plano e grava.
 *
 * Decisões do Kauan (17/12/2026): entram todas, internas e externas, com as
 * mensagens e os anexos; a que não tem empresa no Connect fica de fora, com o
 * motivo no relatório.
 */
import sanitizeHtml from "sanitize-html";
import type { HandoffEventType, HandoffPriority } from "@/generated/prisma/enums";
import { normalizarTexto, type DadoDoPedido } from "@/lib/handoffTemplates";
import { ASSUNTO_MAXIMO } from "@/lib/handoffs";
import { acharEmpresa, type AnexoDeLa, type EmpresaDaqui, type PessoaDeLa, type SolicitacaoDeLa } from "./solicitacoes";

export type UsuarioDaqui = { id: string; name: string; email: string; originSectorCode: string | null; setores: string[] };

/**
 * O setor do Connect de cada departamento do Acessórias, pelo começo do nome
 * ou pela palavra. Os que são do escritório inteiro ("Solicitações internas",
 * "Dpto interno", "Sucesso do cliente") não têm setor igual aqui e ficam com a
 * Controladoria, que cuida do controle interno. `--setor=` troca qualquer um.
 */
const SETOR_DO_DEPARTAMENTO: [RegExp, string][] = [
  [/legaliza|societari/, "societario"],
  [/folha|fopag|pessoal/, "dp"],
  [/fisca/, "fiscal"],
  [/contab/, "contabil"],
  [/\bbpo\b/, "bpo"],
  [/financeir/, "financeiro"],
  [/comercial/, "comercial"],
  [/controladoria|intern|sucesso do cliente/, "controladoria"],
];

export function setorDoDepartamento(nome: string | null, trocas: ReadonlyMap<string, string> = new Map()): string | null {
  const n = normalizarTexto(nome ?? "").trim();
  return trocas.get(n) ?? SETOR_DO_DEPARTAMENTO.find(([re]) => re.test(n))?.[1] ?? null;
}

const ENTIDADES: Record<string, string> = { nbsp: " ", lt: "<", gt: ">", quot: '"', apos: "'", amp: "&", ndash: "–", mdash: "—", hellip: "…", bull: "•", ordm: "º", ordf: "ª", deg: "°", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”" };
/** "&atilde;" é a letra com o acento depois: junta os dois. */
const ACENTOS: Record<string, string> = { acute: "\u0301", grave: "\u0300", circ: "\u0302", tilde: "\u0303", uml: "\u0308", cedil: "\u0327" };
function entidade(nome: string): string | null {
  const acento = /^([a-z])(acute|grave|circ|tilde|uml|cedil)$/i.exec(nome);
  return acento ? (acento[1] + ACENTOS[acento[2].toLowerCase()]).normalize("NFC") : (ENTIDADES[nome.toLowerCase()] ?? null);
}

/** O texto de uma mensagem que pode vir em HTML, só com as quebras de linha. */
export function textoSimples(html: string): string {
  const comQuebras = html.replace(/<br\s*\/?>|<\/(p|div|li|tr|h[1-6])>/gi, "\n");
  // Quem tira as tags é o sanitize-html, e não uma expressão regular: ele lê a
  // tag malformada como o navegador, e o conteúdo de script e de estilo sai junto.
  return sanitizeHtml(comQuebras, { allowedTags: [], allowedAttributes: {} })
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (tudo, dec, hex, nome) => {
      if (nome) return entidade(nome) ?? tudo;
      const codigo = dec ? Number(dec) : Number.parseInt(hex, 16);
      return codigo > 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : "";
    })
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Cabe na coluna TEXT (64 KB) mesmo só com letras de quatro bytes. */
const TEXTO_MAXIMO = 16_000;
const caber = (t: string) => (t.length > TEXTO_MAXIMO ? `${t.slice(0, TEXTO_MAXIMO)}\n[o texto era maior no Acessórias]` : t);
const NOME_MAXIMO = 160;

/** Quem agiu: o usuário do Connect, ou só o nome de lá. */
export type Autor = { userId: string | null; nome: string | null };
export type EventoPlanejado = { tipo: HandoffEventType; autor: Autor; texto: string | null; em: Date; doSetor: boolean };
export type AnexoPlanejado = AnexoDeLa & { em: Date; autorId: string | null };

export type TransferenciaPlanejada = {
  originId: string;
  companyId: string;
  assunto: string | null;
  descricao: string | null;
  detalhes: DadoDoPedido[];
  prioridade: HandoffPriority;
  deSetor: string;
  paraSetor: string;
  quemPediu: Autor;
  responsaveis: string[];
  abertaEm: Date;
  finalizadaEm: Date;
  eventos: EventoPlanejado[];
  anexos: AnexoPlanejado[];
};

export type MotivoDeFora = "Empresa não está no Connect" | "Sem data de abertura ou de finalização" | "Departamento sem setor no Connect" | "Pulada a pedido" | "Não está mais finalizada";
export type Planejada = { ok: true; transferencia: TransferenciaPlanejada } | { ok: false; motivo: MotivoDeFora };

export type ContextoDoPlano = {
  empresas: readonly EmpresaDaqui[];
  usuarios: readonly UsuarioDaqui[];
  /** Os setores que existem no escritório. */
  setores: ReadonlySet<string>;
  /** As pessoas que aparecem na leitura: dão o e-mail de quem só vem pelo nome. */
  pessoas: readonly PessoaDeLa[];
  trocasDeSetor?: ReadonlyMap<string, string>;
  pular?: ReadonlySet<string>;
};

const PRIORIDADE: Record<string, HandoffPriority> = { "muito alta": "URGENT", alta: "HIGH", media: "MEDIUM", baixa: "LOW" };

/**
 * Acha o usuário pelo e-mail; quem só vem pelo nome (o responsável e o autor da
 * mensagem), pelo e-mail que o mesmo nome tem na leitura e, por último, pelo
 * nome completo, se for de uma pessoa só.
 */
function acharUsuario(usuarios: readonly UsuarioDaqui[], pessoas: readonly PessoaDeLa[]): (p: PessoaDeLa) => UsuarioDaqui | null {
  const chave = (n: string | null) => normalizarTexto(n ?? "").replace(/\s+/g, " ").trim();
  const porEmail = new Map(usuarios.map((u) => [u.email.trim().toLowerCase(), u]));
  const porNome = new Map<string, UsuarioDaqui | null>();
  for (const u of usuarios) porNome.set(chave(u.name), porNome.has(chave(u.name)) ? null : u);
  const emailsDoNome = new Map<string, Set<string>>();
  for (const p of pessoas) {
    if (!p.nome || !p.email) continue;
    const k = chave(p.nome);
    emailsDoNome.set(k, (emailsDoNome.get(k) ?? new Set()).add(p.email));
  }
  return (p) => {
    if (p.email) return porEmail.get(p.email) ?? null;
    const k = chave(p.nome);
    if (!k) return null;
    const emails = emailsDoNome.get(k);
    if (emails) return emails.size === 1 ? (porEmail.get([...emails][0]) ?? null) : null;
    return k.includes(" ") ? (porNome.get(k) ?? null) : null;
  };
}

type Lida = { tipo: HandoffEventType; texto: string };
/** Só pontuação ("."): é o que se digita lá para poder anexar. */
const semNada = (t: string) => !/[\p{L}\p{N}]/u.test(t);

/**
 * O Acessórias guarda na mesma lista o que a pessoa escreveu ("Comentário: …") e
 * o que o sistema registrou ("Mudou o Status: de 'Nova' para 'Resolvendo'", com o
 * comentário embaixo). Começar, finalizar e reabrir viram o evento do Connect; as
 * outras mudanças de status ficam como comentário, com a frase de lá.
 */
export function lerMensagem(mensagem: string): Lida {
  const status = /^Mudou o Status: de '([^'\n]*)' para '([^'\n]*)'[^\S\n]*(?:\n|$)/i.exec(mensagem);
  const escrito = mensagem.slice(status?.[0].length ?? 0).replace(/^\s*Comentário:\s*/i, "").trim();
  const texto = semNada(escrito) ? "" : escrito;
  if (status) {
    const [de, para] = [status[1], status[2]].map((s) => normalizarTexto(s).trim());
    if (para.startsWith("finaliz")) return { tipo: "DONE", texto };
    if (de.startsWith("finaliz")) return { tipo: "REOPENED", texto };
    if (de === "nova" && para === "resolvendo") return { tipo: "STARTED", texto };
    return { tipo: "COMMENT", texto: [`Mudou o status de ${status[1]} para ${status[2]}.`, texto].filter(Boolean).join("\n") };
  }
  if (/^Responsável alterado/i.test(mensagem)) return { tipo: "ASSIGNEES_CHANGED", texto };
  if (/^(Prazo|Assunto|Departamento|Prioridade) alterad[oa]/i.test(mensagem)) return { tipo: "EDITED", texto };
  return { tipo: "COMMENT", texto };
}
const DO_SETOR: ReadonlySet<HandoffEventType> = new Set(["STARTED", "DONE", "REOPENED", "ASSIGNEES_CHANGED"]);

/** Prepara as buscas uma vez e devolve o plano de cada solicitação. */
export function criarPlanejador(ctx: ContextoDoPlano): (s: SolicitacaoDeLa) => Planejada {
  const empresaDe = acharEmpresa(ctx.empresas);
  const usuarioDe = acharUsuario(ctx.usuarios, ctx.pessoas);
  const autor = (p: PessoaDeLa): Autor => {
    const u = usuarioDe(p);
    return u ? { userId: u.id, nome: null } : { userId: null, nome: (p.nome ?? "Pessoa sem nome no Acessórias").slice(0, NOME_MAXIMO) };
  };

  return (s) => {
    if (ctx.pular?.has(s.id)) return { ok: false, motivo: "Pulada a pedido" };
    const companyId = empresaDe(s.empresa);
    if (!companyId) return { ok: false, motivo: "Empresa não está no Connect" };
    const { abertaEm, finalizadaEm } = s;
    if (!abertaEm || !finalizadaEm) return { ok: false, motivo: "Sem data de abertura ou de finalização" };
    const paraSetor = setorDoDepartamento(s.departamento.nome, ctx.trocasDeSetor);
    if (!paraSetor || !ctx.setores.has(paraSetor)) return { ok: false, motivo: "Departamento sem setor no Connect" };

    const quemAbriu = usuarioDe(s.quemAbriu);
    const setorDeQuemAbriu = quemAbriu && [quemAbriu.originSectorCode, ...quemAbriu.setores].find((c): c is string => !!c && ctx.setores.has(c));
    const quemPediu = autor(s.quemAbriu);

    // A mensagem sem data fica logo depois da anterior (ou da abertura).
    let ultima = abertaEm;
    const mensagens = s.interacoes
      .map((i) => ({ ...i, ...lerMensagem(textoSimples(i.texto)), em: (ultima = i.em ?? ultima) }))
      .sort((a, b) => a.em.getTime() - b.em.getTime());
    // A primeira, escrita por quem abriu junto com a abertura, é a descrição do pedido.
    const [primeira] = mensagens;
    const ehDescricao = primeira?.tipo === "COMMENT" && primeira.em.getTime() - abertaEm.getTime() <= 5 * 60_000;
    const conversa = ehDescricao ? mensagens.slice(1) : mensagens;

    const eventos: EventoPlanejado[] = [{ tipo: "CREATED", autor: quemPediu, texto: null, em: abertaEm, doSetor: false }];
    for (const m of conversa) {
      const nomes = m.anexos.map((a) => a.nome).join(", ");
      const comentario = m.tipo === "COMMENT";
      if (comentario && !m.texto && !nomes) continue;
      eventos.push({ tipo: comentario && !m.texto ? "ATTACHED" : m.tipo, autor: autor({ nome: m.autor, email: null }), texto: caber(m.texto || nomes) || null, em: m.em, doSetor: DO_SETOR.has(m.tipo) });
    }
    // A finalização costuma vir na conversa, com o comentário de quem finalizou. Quando não vem, entra por
    // aqui; e sem quem finalizou, a tela deduz pela data, como nas transferências antigas.
    const naConversa = eventos.some((e) => e.tipo === "DONE" && e.em.getTime() >= finalizadaEm.getTime() - 5 * 60_000);
    if (!naConversa && (s.quemFinalizou.nome || s.quemFinalizou.email)) eventos.push({ tipo: "DONE", autor: autor(s.quemFinalizou), texto: null, em: finalizadaEm, doSetor: true });

    const detalhes: DadoDoPedido[] = (
      [
        ["Nº no Acessórias", s.id],
        ["Tipo", s.tipo === "EXTERNA" ? `Externa, aberta ${s.abertaPeloCliente ? "pelo cliente" : "pelo escritório"}` : s.tipo === "INTERNA" ? "Interna" : null],
        ["Departamento", s.departamento.nome],
        ["Responsáveis", s.responsaveis.join(", ")],
        ["Contatos do cliente", s.contatosDoCliente.join(", ")],
        ["Prazo", s.prazo],
        ["Avaliação", s.avaliacao],
        ["Justificativa", s.justificativa],
      ] as [string, string | null][]
    ).flatMap(([rotulo, valor]) => (valor ? [{ rotulo, valor: textoSimples(valor).slice(0, 2000) }] : []));

    return {
      ok: true,
      transferencia: {
        originId: s.id,
        companyId,
        assunto: textoSimples(s.assunto).replace(/\s+/g, " ").slice(0, ASSUNTO_MAXIMO) || null,
        descricao: ehDescricao && primeira.texto ? caber(primeira.texto) : null,
        detalhes,
        prioridade: PRIORIDADE[normalizarTexto(s.prioridade ?? "").trim()] ?? "MEDIUM",
        deSetor: setorDeQuemAbriu || (s.abertaPeloCliente ? "cliente" : "acessorias"),
        paraSetor,
        quemPediu,
        responsaveis: [...new Set(s.responsaveis.flatMap((nome) => usuarioDe({ nome, email: null })?.id ?? []))],
        abertaEm,
        finalizadaEm,
        eventos,
        anexos: mensagens.flatMap((m) => m.anexos.map((a) => ({ ...a, em: m.em, autorId: usuarioDe({ nome: m.autor, email: null })?.id ?? null }))),
      },
    };
  };
}

export type Separadas = {
  jaEstavam: SolicitacaoDeLa[];
  fora: { solicitacao: SolicitacaoDeLa; motivo: MotivoDeFora }[];
  entram: { solicitacao: SolicitacaoDeLa; setor: string }[];
};

/**
 * Separa a leitura entre o que já veio numa rodada anterior, o que fica de fora
 * e o que entra, da mais antiga para a mais nova: os números das transferências
 * seguem a ordem em que foram abertas.
 */
export function separar(lista: readonly SolicitacaoDeLa[], planejar: (s: SolicitacaoDeLa) => Planejada, jaVieram: { has(id: string): boolean }): Separadas {
  const r: Separadas = { jaEstavam: [], fora: [], entram: [] };
  const vistas = new Set<string>();
  for (const solicitacao of [...lista].sort((a, b) => (a.abertaEm?.getTime() ?? 0) - (b.abertaEm?.getTime() ?? 0) || Number(a.id) - Number(b.id))) {
    if (vistas.has(solicitacao.id)) continue;
    vistas.add(solicitacao.id);
    if (jaVieram.has(solicitacao.id)) {
      r.jaEstavam.push(solicitacao);
      continue;
    }
    const p = planejar(solicitacao);
    if (p.ok) r.entram.push({ solicitacao, setor: p.transferencia.paraSetor });
    else r.fora.push({ solicitacao, motivo: p.motivo });
  }
  return r;
}
