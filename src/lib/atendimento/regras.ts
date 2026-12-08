// As regras do Atendimento que não tocam o banco — testadas em `regras.test.ts`.
//
// O Atendimento é a caixa do WhatsApp oficial do escritório (10/11/2026): todo
// contato novo cai na triagem da Controladoria, que responde ou encaminha ao
// setor; o setor assume e resolve. Quem está no setor e quer passar a conversa
// a outro faz um pedido, que a triagem aprova. Toda mensagem que sai leva o
// nome e o setor de quem escreveu.

export const MODULO = "atendimento";

/** Quem assina o que o Connect manda sozinho (boas-vindas, fora do horário, PARAR), quando o escritório não escolheu outra. */
export const ASSINATURA_AUTOMATICA = "Atendimento 41";

/** Tamanho máximo da assinatura (a coluna `AtendimentoConfig.assinatura`). */
export const ASSINATURA_MAXIMA = 60;

/**
 * A assinatura das mensagens automáticas (Ajustes Gerais 6F, 02/12/2026): a
 * que o escritório escreveu em Configurações › Geral, ou "Atendimento 41".
 */
export function assinaturaAutomatica(config: { assinatura?: string | null }): string {
  return config.assinatura?.trim() || ASSINATURA_AUTOMATICA;
}

/** O que se grava: sem espaços nas pontas, até o tamanho da coluna; vazio volta ao padrão (nulo). */
export function assinaturaParaGravar(texto: string | null | undefined): string | null {
  return (texto ?? "").trim().replace(/\s+/g, " ").slice(0, ASSINATURA_MAXIMA) || null;
}

export type Situacao = "TRIAGEM" | "NO_SETOR" | "EM_ATENDIMENTO" | "AGUARDANDO_CLIENTE" | "ENCERRADO";

export const ROTULO_DA_SITUACAO: Record<Situacao, string> = {
  TRIAGEM: "Na triagem",
  NO_SETOR: "Sem responsável",
  EM_ATENDIMENTO: "Em atendimento",
  AGUARDANDO_CLIENTE: "Aguardando cliente",
  ENCERRADO: "Encerrado",
};

/** Os desfechos com que todo escritório começa. Editáveis nas configurações. */
export const DESFECHOS_PADRAO = [
  "Resolvido",
  "Dúvida respondida",
  "Documento enviado",
  "Virou solicitação no portal",
  "Cliente não respondeu",
  "Engano ou propaganda",
] as const;

/** O valor de "Outro" no seletor: a pessoa escreve o desfecho. Não mora na tabela. */
export const DESFECHO_OUTRO = "__outro__";

export const MAX_DESFECHO = 120;
export const MAX_RESUMO = 2_000;
export const MAX_NOTA = 2_000;
export const MAX_MOTIVO = 1_000;

// ─── Assinatura ──────────────────────────────────────────────────────────────

/** "Nome · Setor", o que sai em negrito na primeira linha. Sem setor, só o nome. */
export function assinaturaDe(nome: string, rotuloDoSetor: string | null): string {
  const n = nome.trim().replace(/\s+/g, " ") || "Equipe";
  const s = rotuloDoSetor?.trim();
  return (s ? `${n} · ${s}` : n).slice(0, 160);
}

/**
 * O texto exatamente como o cliente recebe: a assinatura em negrito (sintaxe
 * do WhatsApp) numa linha, e a mensagem embaixo. Asterisco no nome quebraria
 * o negrito, por isso sai.
 */
export function textoAssinado(assinatura: string, texto: string): string {
  const limpa = assinatura.replace(/\*/g, "").trim();
  return `*${limpa}*\n${texto.trim()}`;
}

// ─── Chegada de uma mensagem ─────────────────────────────────────────────────

export type CicloParaChegada = {
  id: string;
  situacao: Situacao;
  sectorCode: string | null;
  assignedToId: string | null;
  encerradoEm: Date | null;
};

export type DecisaoDaChegada =
  /** Segue no atendimento aberto; se estava aguardando o cliente, volta para "Em atendimento". */
  | { tipo: "continuar"; cicloId: string; voltaDeAguardando: boolean }
  /** Encerrado há pouco: abre um ciclo novo com o mesmo setor e a mesma pessoa. */
  | { tipo: "reabrir"; sectorCode: string; assignedToId: string | null }
  /** Primeiro contato, ou faz tempo: entra na triagem. */
  | { tipo: "novo" };

/**
 * O que fazer com uma mensagem que chegou, dado o último ciclo da conversa.
 *
 * Reabrir no mesmo setor só vale quando o ciclo encerrado tinha setor: o que
 * foi encerrado na própria triagem volta para a triagem, que é quem o conhecia.
 */
export function decidirChegada(ultimo: CicloParaChegada | null, agora: Date, diasParaReabrir: number): DecisaoDaChegada {
  if (!ultimo) return { tipo: "novo" };
  if (ultimo.situacao !== "ENCERRADO") {
    return { tipo: "continuar", cicloId: ultimo.id, voltaDeAguardando: ultimo.situacao === "AGUARDANDO_CLIENTE" };
  }
  if (!ultimo.sectorCode || !ultimo.encerradoEm || diasParaReabrir <= 0) return { tipo: "novo" };
  const limite = ultimo.encerradoEm.getTime() + diasParaReabrir * 24 * 60 * 60 * 1000;
  if (agora.getTime() > limite) return { tipo: "novo" };
  return { tipo: "reabrir", sectorCode: ultimo.sectorCode, assignedToId: ultimo.assignedToId };
}

/** A situação de um ciclo reaberto: com pessoa, segue com ela; sem, espera alguém do setor. */
export function situacaoAoReabrir(assignedToId: string | null): Situacao {
  return assignedToId ? "EM_ATENDIMENTO" : "NO_SETOR";
}

// ─── Horário ─────────────────────────────────────────────────────────────────

export type Horario = { diasDaSemana: string; abreAs: string; fechaAs: string };

const FUSO = "America/Sao_Paulo";

function minutosDe(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** Os dias marcados, 0 = domingo. Lixo é ignorado. */
export function diasDoHorario(diasDaSemana: string): number[] {
  return [...new Set(diasDaSemana.split(",").map((d) => Number(d.trim())).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
}

/** O escritório está atendendo agora, no horário de Brasília? */
export function dentroDoHorario(h: Horario, agora: Date): boolean {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: FUSO,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(agora);
  const pega = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  const dia = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(pega("weekday"));
  const agoraMin = Number(pega("hour")) * 60 + Number(pega("minute"));
  const abre = minutosDe(h.abreAs);
  const fecha = minutosDe(h.fechaAs);
  if (dia < 0 || abre === null || fecha === null) return true;
  if (!diasDoHorario(h.diasDaSemana).includes(dia)) return false;
  return agoraMin >= abre && agoraMin < fecha;
}

/** A mensagem automática de quem escreve pela primeira vez neste ciclo, ou nada. */
export function mensagemDeChegada(
  h: Horario & { boasVindas: string | null; foraDoHorario: string | null },
  agora: Date
): string | null {
  const texto = dentroDoHorario(h, agora) ? h.boasVindas : h.foraDoHorario;
  const limpo = texto?.trim();
  return limpo ? limpo : null;
}

// ─── Mensagens padrão ────────────────────────────────────────────────────────

export type CamposDaMensagem = { nomeDoContato: string | null; empresa: string | null; seuNome: string; seuSetor: string | null };

/**
 * Troca os campos de uma mensagem padrão. Campo sem valor vira vazio, sem
 * deixar "{empresa}" no texto que o cliente lê.
 */
export function preencherCampos(texto: string, c: CamposDaMensagem): string {
  const primeiroNome = (n: string | null) => (n ?? "").trim().split(/\s+/)[0] ?? "";
  return texto
    .replace(/\{nome do contato\}/gi, primeiroNome(c.nomeDoContato))
    .replace(/\{empresa\}/gi, c.empresa ?? "")
    .replace(/\{seu nome\}/gi, primeiroNome(c.seuNome))
    .replace(/\{seu setor\}/gi, c.seuSetor ?? "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

// ─── Modelos da Meta ─────────────────────────────────────────────────────────

/** Quantas variáveis o modelo tem: o maior {{n}} do texto. */
export function variaveisDoModelo(texto: string): number {
  let maior = 0;
  for (const m of texto.matchAll(/\{\{\s*(\d{1,2})\s*\}\}/g)) maior = Math.max(maior, Number(m[1]));
  return maior;
}

/** O nome do modelo na Meta: minúsculas, números e sublinhado. */
export function nomeDeModeloValido(nome: string): boolean {
  return /^[a-z0-9_]{1,120}$/.test(nome);
}

/**
 * Os parâmetros que vão à Meta: o {{1}} é sempre a assinatura de quem manda
 * (a regra de toda mensagem sair assinada vale também no modelo), e os outros,
 * na ordem, o que a pessoa preencheu. Variável sem valor vai como "-": a Meta
 * recusa parâmetro vazio.
 */
export function parametrosDoModelo(texto: string, assinatura: string, preenchidos: readonly string[]): string[] {
  const total = variaveisDoModelo(texto);
  if (total === 0) return [];
  const valores = [assinatura, ...preenchidos.map((v) => v.replace(/\s+/g, " ").trim())];
  return Array.from({ length: total }, (_, i) => (valores[i] ?? "").trim() || "-");
}

/** O texto como o cliente lê, para guardar na conversa. */
export function textoDoModelo(texto: string, parametros: readonly string[]): string {
  return texto.replace(/\{\{\s*(\d{1,2})\s*\}\}/g, (_, n: string) => parametros[Number(n) - 1] ?? "");
}

// ─── Recortes da lista ───────────────────────────────────────────────────────

export const RECORTES_DA_TRIAGEM = ["triagem", "pedidos", "minhas", "todas"] as const;
export const RECORTES_DO_SETOR = ["sem_responsavel", "minhas", "aguardando", "do_setor", "encerradas"] as const;
export type Recorte = (typeof RECORTES_DA_TRIAGEM)[number] | (typeof RECORTES_DO_SETOR)[number];

export const ROTULO_DO_RECORTE: Record<Recorte, string> = {
  // "Triagem" até 07/12/2026: na pílula do topo (MEL-1190) é a conversa que
  // ainda não tem setor, a do filete cinza. A chave na URL segue a mesma.
  triagem: "Sem setor",
  pedidos: "Pedidos",
  minhas: "Minhas",
  todas: "Todas",
  sem_responsavel: "Sem responsável",
  aguardando: "Aguardando",
  do_setor: "Do setor",
  encerradas: "Encerradas",
};

/** Quantos dias as encerradas ficam na aba "Encerradas". */
export const DIAS_DAS_ENCERRADAS = 30;

/**
 * Os recortes da lista para uma pessoa: "Todas" primeiro (o padrão, como no
 * WhatsApp do Recrutamento), depois os da triagem, os do setor, ou só
 * "Minhas". "Todas" é o que a pessoa já vê aberto: o servidor só manda as
 * conversas dela, da fila e dos setores dela.
 *
 * Até 07/12/2026 a primeira era a fila de quem vê ("Triagem" ou "Sem
 * responsável") e "Todas" só existia para a triagem e para quem vê tudo; com
 * as pílulas Todas / Sem setor / Minhas no topo (MEL-1190, escolha 13 · A),
 * "Todas" vale para todo mundo e abre a tela.
 */
export function recortesDe(e: { triagem: boolean; meus: readonly string[]; geridos: readonly string[]; veTudo?: boolean }): Recorte[] {
  const lista: Recorte[] = ["todas"];
  const incluir = (r: Recorte) => {
    if (!lista.includes(r)) lista.push(r);
  };
  if (e.triagem) RECORTES_DA_TRIAGEM.forEach(incluir);
  if (e.meus.length > 0) {
    for (const r of RECORTES_DO_SETOR) {
      if (r === "do_setor" && e.geridos.length === 0) continue;
      incluir(r);
    }
  } else if (e.triagem) {
    incluir("aguardando");
    incluir("encerradas");
  }
  if (lista.length === 1) ["minhas", "aguardando", "encerradas"].forEach((r) => incluir(r as Recorte));
  return lista;
}

/**
 * As pílulas do topo da lista (07/12/2026, Notion 07/12, ponto 10, MEL-1190):
 * Todas, a fila sem dono (para quem vê a triagem, "Sem setor"; no setor, "Sem
 * responsável") e Minhas — o desenho do WhatsApp do Recrutamento. Os outros
 * recortes da pessoa (Pedidos, Aguardando, Do setor, Encerradas) vão no
 * seletor ao lado da busca (`outrosRecortes`).
 */
export function pilulasDaCaixa(recortes: readonly Recorte[], geral: boolean): Recorte[] {
  const fila: Recorte = geral && recortes.includes("triagem") ? "triagem" : "sem_responsavel";
  return (["todas", fila, "minhas"] as Recorte[]).filter((r) => recortes.includes(r));
}

/** Os recortes que não viraram pílula, na ordem da pessoa. */
export function outrosRecortes(recortes: readonly Recorte[], geral: boolean): Recorte[] {
  const pilulas = pilulasDaCaixa(recortes, geral);
  return recortes.filter((r) => !pilulas.includes(r));
}

export type CartaoParaRecorte = {
  situacao: Situacao;
  sectorCode: string | null;
  assignedToId: string | null;
  pedidoPendente: boolean;
  /** Transferida para alguém que ainda não assumiu. */
  transferidaParaId?: string | null;
};

/** O cartão entra neste recorte? É o mesmo corte do servidor, feito no navegador. */
export function noRecorte(
  c: CartaoParaRecorte,
  r: Recorte,
  quem: { userId: string; meus: readonly string[]; geridos: readonly string[]; triagem: boolean; veTudo?: boolean }
): boolean {
  const geral = quem.triagem || !!quem.veTudo;
  const aberto = c.situacao !== "ENCERRADO";
  const meuSetor = !!c.sectorCode && quem.meus.includes(c.sectorCode);
  const minha = c.assignedToId === quem.userId;
  switch (r) {
    case "triagem":
      return c.situacao === "TRIAGEM";
    case "pedidos":
      return aberto && c.pedidoPendente;
    case "todas":
      return aberto;
    case "minhas":
      // A transferida para a pessoa, esperando ela assumir, também é dela.
      return aberto && (minha || (!!c.transferidaParaId && c.transferidaParaId === quem.userId));
    case "sem_responsavel":
      return c.situacao === "NO_SETOR" && meuSetor;
    case "aguardando":
      return c.situacao === "AGUARDANDO_CLIENTE" && (minha || meuSetor || geral);
    case "do_setor":
      return aberto && !!c.sectorCode && quem.geridos.includes(c.sectorCode);
    case "encerradas":
      return !aberto && (minha || meuSetor || geral);
  }
}

/** O recorte pedido na URL, se a pessoa pode vê-lo; senão, o primeiro dela. */
export function recorteValido(pedido: string | null | undefined, disponiveis: readonly Recorte[]): Recorte {
  return (disponiveis as readonly string[]).includes(pedido ?? "") ? (pedido as Recorte) : disponiveis[0]!;
}

/** Texto curto para a lista, numa linha. */
export function previa(texto: string, max = 90): string {
  const t = texto.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

// ─── Quem vê todos os atendimentos (12/11/2026) ──────────────────────────────

/**
 * Pessoas ou setores inteiros que veem todos os atendimentos, sem ser da
 * triagem: só olham (assumir e responder seguem as regras de sempre). Cada um
 * escolhe se recebe o aviso de conversa nova — vem desligado.
 */
export type QuemVeTudo = { tipo: "PESSOA" | "SETOR"; id: string; avisos: boolean };

/** Lê a lista guardada na configuração; o que não tiver o formato certo fica de fora. */
export function lerQuemVeTudo(guardado: unknown): QuemVeTudo[] {
  if (!Array.isArray(guardado)) return [];
  const vistos = new Set<string>();
  const lista: QuemVeTudo[] = [];
  for (const x of guardado) {
    if (!x || typeof x !== "object") continue;
    const { tipo, id, avisos } = x as Record<string, unknown>;
    if ((tipo !== "PESSOA" && tipo !== "SETOR") || typeof id !== "string" || !id.trim()) continue;
    const chave = `${tipo}:${id}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    lista.push({ tipo, id: id.trim().slice(0, 64), avisos: avisos === true });
  }
  return lista.slice(0, 100);
}

/** A pessoa está na lista, por nome ou por um dos setores dela? */
export function estaEmQuemVeTudo(lista: readonly QuemVeTudo[], userId: string, setores: readonly string[], soQuemRecebeAvisos = false): boolean {
  return lista.some((q) => (!soQuemRecebeAvisos || q.avisos) && (q.tipo === "PESSOA" ? q.id === userId : setores.includes(q.id)));
}

/**
 * Quem recebe o aviso quando o cliente escreve de novo: só quem está com a
 * conversa. Sem responsável, o setor dela; na triagem sem responsável, ninguém
 * (a triagem já foi avisada quando a conversa chegou).
 */
export function quemAvisarNaResposta(c: { situacao: Situacao; sectorCode: string | null; assignedToId: string | null; transferidaParaId?: string | null }):
  | { pessoa: string }
  | { setor: string }
  | null {
  if (c.assignedToId) return { pessoa: c.assignedToId };
  // Transferida e ainda não assumida: quem recebeu a transferência.
  if (c.transferidaParaId) return { pessoa: c.transferidaParaId };
  if (c.situacao === "TRIAGEM" || !c.sectorCode) return null;
  return { setor: c.sectorCode };
}

/**
 * A situação depois de transferir para uma pessoa, que ainda vai assumir: na
 * triagem continua na triagem; em atendimento volta a esperar alguém do setor;
 * aguardando o cliente continua aguardando.
 */
export function situacaoAoTransferir(s: Situacao): Situacao {
  return s === "EM_ATENDIMENTO" ? "NO_SETOR" : s;
}

// ─── A nota do cliente (12/11/2026) ─────────────────────────────────────────

/** A pergunta que sai ao encerrar, quando quem encerra deixa marcado. */
export const PERGUNTA_DA_NOTA = "De 1 a 5, como você avalia este atendimento? Responda só com o número (5 é ótimo).";

/** Por quantas horas depois de encerrar a resposta ainda vale como nota. */
export const HORAS_PARA_A_NOTA = 72;

/**
 * A resposta é a nota? Só o número de 1 a 5, com no máximo uma palavra como
 * "estrelas" ou pontuação — "5", "5!", "4 estrelas", "nota 3". Qualquer outra
 * coisa é conversa nova e segue o caminho de sempre.
 */
export function notaDaResposta(texto: string): number | null {
  const t = texto.trim().toLowerCase().replace(/[.!]+$/, "").trim();
  const m = /^(?:nota\s*)?([1-5])(?:\s*(?:estrelas?|⭐+))?$/.exec(t);
  return m ? Number(m[1]) : null;
}

/** O último atendimento espera a nota e a resposta chegou a tempo? */
export function esperaNota(c: { situacao: Situacao; notaPedidaEm: Date | null; nota: number | null }, agora: Date): boolean {
  return c.situacao === "ENCERRADO" && !!c.notaPedidaEm && c.nota === null && agora.getTime() - c.notaPedidaEm.getTime() <= HORAS_PARA_A_NOTA * 3600_000;
}

// ─── Iniciar conversa e pedir para assumir (13/11/2026) ──────────────────────

/** Onde está a conversa de um contato, para quem quer falar com ele. */
export type SituacaoDoContato =
  | { tipo: "livre" }
  | { tipo: "comigo"; cicloId: string }
  | { tipo: "com_outro"; cicloId: string; userId: string }
  | { tipo: "sem_responsavel"; cicloId: string; situacao: Situacao; sectorCode: string | null };

/**
 * O atendimento aberto do contato decide o que a pessoa pode fazer: livre,
 * começa; com ela, abre; com outra pessoa, só pedindo para assumir; sem
 * responsável, assume se puder.
 */
export function situacaoDoContato(aberto: { id: string; situacao: Situacao; sectorCode: string | null; assignedToId: string | null } | null, eu: string): SituacaoDoContato {
  if (!aberto || aberto.situacao === "ENCERRADO") return { tipo: "livre" };
  if (aberto.assignedToId === eu) return { tipo: "comigo", cicloId: aberto.id };
  if (aberto.assignedToId) return { tipo: "com_outro", cicloId: aberto.id, userId: aberto.assignedToId };
  return { tipo: "sem_responsavel", cicloId: aberto.id, situacao: aberto.situacao, sectorCode: aberto.sectorCode };
}

/**
 * O setor da conversa quando ela passa para outra pessoa a pedido: fica no
 * mesmo setor se a pessoa é dele; senão, vai para o primeiro setor em que ela
 * atende; sem nenhum, continua onde estava.
 */
export function setorAoCeder(setorAtual: string | null, setoresDaPessoa: readonly string[]): string | null {
  if (setorAtual && setoresDaPessoa.includes(setorAtual)) return setorAtual;
  return setoresDaPessoa[0] ?? setorAtual;
}
