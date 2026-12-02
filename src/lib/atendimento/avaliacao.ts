// A avaliação dos atendentes sobre o Atendimento próprio (02/12/2026, MIG-967).
//
// Até aqui a Avaliação em Conversas lia as conversas do Chatwoot. A régua é a
// mesma de lá — nota 0-100 = escrita (IA, 0-50) + SLA (0-50), uma nota por
// trecho, triagem e tratativa —, mas o corte entre os trechos deixou de ser
// adivinhado: no Atendimento a passagem para o setor é um movimento gravado.
//
// Tudo aqui é cálculo puro (testado em `avaliacao.test.ts`); a leitura do
// banco e a chamada da IA ficam em `avaliacaoServidor.ts`.

export type TipoDoTrecho = "TRIAGEM" | "TRATATIVA";

/** Uma mensagem do atendimento, sem as notas internas (quem lê já as tira). */
export type MensagemAvaliavel = {
  direcao: "ENTRADA" | "SAIDA";
  /** Quem da equipe escreveu; nulo na mensagem do cliente e na automática. */
  senderUserId: string | null;
  automatica: boolean;
  body: string;
  midiaTipo: string | null;
  createdAt: Date;
};

export type MovimentoParaAvaliar = { tipo: string; paraSector: string | null; createdAt: Date };

export type Trecho = {
  tipo: TipoDoTrecho;
  mensagens: MensagemAvaliavel[];
  /** O último da equipe a escrever ao cliente no trecho: quem conduziu. */
  atendenteUserId: string;
  /** A janela do SLA: quando o relógio começa, a primeira resposta e o fim. */
  inicio: Date;
  primeiraResposta: Date | null;
  fim: Date;
};

/** Resposta ao cliente escrita por gente da equipe (não automática, não nota interna). */
export function ehDaEquipe(m: MensagemAvaliavel): boolean {
  return m.direcao === "SAIDA" && !m.automatica && m.senderUserId !== null;
}

/**
 * Quando a conversa saiu da triagem para um setor: o primeiro movimento que a
 * pôs num setor que não é o da triagem (encaminhou, aprovou um pedido, cedeu,
 * ou já começou no setor — iniciou ou reabriu). O pedido de troca (`PEDIU`)
 * não conta: só pede, quem move é a aprovação.
 *
 * Nulo: a conversa nunca saiu da triagem — foi resolvida ali.
 */
export function barreiraDoCiclo(movimentos: readonly MovimentoParaAvaliar[], triagem: string): Date | null {
  const ordenados = [...movimentos].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const saida = ordenados.find((m) => m.tipo !== "PEDIU" && m.paraSector !== null && m.paraSector !== triagem);
  return saida?.createdAt ?? null;
}

function ultimoDaEquipe(mensagens: readonly MensagemAvaliavel[]): string | null {
  for (let i = mensagens.length - 1; i >= 0; i--) {
    const m = mensagens[i]!;
    if (ehDaEquipe(m)) return m.senderUserId;
  }
  return null;
}

function trecho(tipo: TipoDoTrecho, mensagens: MensagemAvaliavel[], inicioFixo: Date | null, fim: Date): Trecho | null {
  const atendenteUserId = ultimoDaEquipe(mensagens);
  // Ninguém da equipe escreveu no trecho: não há escrita para avaliar.
  if (!atendenteUserId) return null;
  // Na triagem o relógio começa na primeira mensagem do cliente; na tratativa,
  // na hora em que a conversa chegou ao setor.
  const inicio = inicioFixo ?? (mensagens.find((m) => m.direcao === "ENTRADA") ?? mensagens[0]!).createdAt;
  const resposta = mensagens.find((m) => ehDaEquipe(m) && m.createdAt >= inicio);
  return { tipo, mensagens, atendenteUserId, inicio, primeiraResposta: resposta?.createdAt ?? null, fim };
}

/**
 * Corta o atendimento nos seus trechos, na barreira.
 *
 * - **[TRIAGEM, TRATATIVA]** — a triagem respondeu e passou ao setor, que respondeu.
 * - **[TRIAGEM]** — resolvido na triagem (sem barreira), ou o setor não escreveu.
 * - **[TRATATIVA]** — começou no setor, ou a triagem passou adiante sem escrever.
 * - **[]** — ninguém da equipe escreveu ao cliente.
 */
export function trechosDoCiclo(mensagens: readonly MensagemAvaliavel[], barreira: Date | null, encerradoEm: Date): Trecho[] {
  const ordenadas = [...mensagens].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  if (ordenadas.length === 0) return [];
  if (!barreira) {
    const t = trecho("TRIAGEM", ordenadas, null, encerradoEm);
    return t ? [t] : [];
  }
  const antes = ordenadas.filter((m) => m.createdAt < barreira);
  const depois = ordenadas.filter((m) => m.createdAt >= barreira);
  const saida: Trecho[] = [];
  const triagem = antes.length > 0 ? trecho("TRIAGEM", antes, null, barreira) : null;
  if (triagem) saida.push(triagem);
  const tratativa = depois.length > 0 ? trecho("TRATATIVA", depois, barreira, encerradoEm) : null;
  if (tratativa) saida.push(tratativa);
  return saida;
}

// Limiares em minutos, os mesmos da avaliação do Chatwoot (pensados para o
// horário comercial 08-18h).
const PRIMEIRA_RESPOSTA: [minutos: number, pontos: number][] = [
  [5, 25],
  [15, 20],
  [30, 15],
  [60, 10],
  [180, 5],
];
const ATE_ENCERRAR: [minutos: number, pontos: number][] = [
  [30, 25],
  [60, 20],
  [180, 15],
  [480, 10],
  [1440, 5],
];

function pontosPorLimiar(minutos: number | null, limiares: [number, number][]): number {
  if (minutos == null) return 0;
  for (const [max, pontos] of limiares) if (minutos <= max) return pontos;
  return 0;
}

/** 25 pontos pelo tempo até a primeira resposta, 25 pelo tempo até o trecho fechar. */
export function notaDeSla(janela: { inicio: Date; primeiraResposta: Date | null; fim: Date }): number {
  const minutos = (a: Date, b: Date) => (b.getTime() - a.getTime()) / 60_000;
  const ateResposta = janela.primeiraResposta ? minutos(janela.inicio, janela.primeiraResposta) : null;
  return pontosPorLimiar(ateResposta, PRIMEIRA_RESPOSTA) + pontosPorLimiar(minutos(janela.inicio, janela.fim), ATE_ENCERRAR);
}

/** O texto que a IA lê: cliente e atendentes, na ordem, com o nome de quem escreveu. */
export function transcricao(mensagens: readonly MensagemAvaliavel[], nomes: ReadonlyMap<string, string>): string {
  return mensagens
    .map((m) => {
      const texto = m.body.trim() || (m.midiaTipo ? `(${m.midiaTipo})` : "(sem texto)");
      if (m.direcao === "ENTRADA") return `[Cliente] ${texto}`;
      if (m.automatica) return `[Mensagem automática] ${texto}`;
      const nome = m.senderUserId ? nomes.get(m.senderUserId) : null;
      return `[Atendente${nome ? ` - ${nome}` : ""}] ${texto}`;
    })
    .join("\n");
}

/**
 * A chave de um card da Avaliação: o trecho mais quem atendeu. É também a chave
 * do resumo do atendente (`AgentEvaluationSummary.groupKey`). O prefixo
 * `atendimento:` separa estes cards dos resumos antigos do Chatwoot, que
 * ficam no banco e não devem aparecer sobre as notas novas.
 */
export function chaveDoCard(tipo: TipoDoTrecho, atendenteUserId: string): string {
  return `${tipo}|atendimento:${atendenteUserId}`;
}

export function lerChaveDoCard(chave: string): { tipo: TipoDoTrecho; atendenteUserId: string } | null {
  const m = chave.match(/^(TRIAGEM|TRATATIVA)\|atendimento:(.+)$/);
  return m ? { tipo: m[1] as TipoDoTrecho, atendenteUserId: m[2]! } : null;
}
