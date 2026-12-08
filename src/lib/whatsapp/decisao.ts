// Quando o robô responde — e, principalmente, quando não responde.
//
// ─── A diferença desta onda ─────────────────────────────────────────────────
//
// Até aqui, todo agente do Connect produzia texto para alguém de dentro ler.
// Este manda mensagem para um candidato, no celular dele. **Não dá para
// desfazer**, e o destinatário é uma pessoa que está esperando notícia de um
// emprego.
//
// A regra das ondas anteriores — o agente propõe, uma pessoa confirma — não
// serve aqui: um chatbot que precisa de confirmação a cada mensagem não é
// chatbot. Então a fronteira muda de lugar: em vez de confirmar **cada** ação,
// limita-se **o que ele pode dizer**, e tudo que sai do combinado vira
// transferência para gente.
//
// O que o robô nunca faz, e está no prompt e aqui:
//
// - não reprova ninguém;
// - não faz, insinua nem negocia proposta ou salário;
// - não confirma contratação;
// - não promete prazo que não leu no sistema.
//
// E o corolário que vale como código: **qualquer proposta que o agente emitir
// é motivo de transferência.** O agente querer agir já é o sinal de que o caso
// é de gente — ver `decidirComARespostaDoAgente`.
//
// Nada aqui é de um provedor específico: a janela de mensagem livre e o tamanho
// máximo chegam como parâmetro, da política do provedor (`provedores/`).

/**
 * Janela de mensagem livre da Meta, em horas. Fora dela, só template aprovado.
 * É a política do provedor Meta; provedor sem janela passa `null`.
 */
export const JANELA_LIVRE_EM_HORAS = 24;

/** Teto de respostas do robô por hora, na mesma conversa. */
export const MAX_RESPOSTAS_POR_HORA = 10;

export const PALAVRAS_DE_SAIDA = ["parar", "pare", "sair", "cancelar", "descadastrar", "stop"];

/**
 * A apresentação do robô na primeira mensagem.
 *
 * Recebe o nome do escritório em vez de trazê-lo escrito: o Connect é
 * multi-tenant, e até 14/09 este texto dizia "41 Contábil" para o candidato de
 * qualquer cliente.
 */
export function avisoDeRobo(nomeDoEscritorio: string): string {
  // Tom de gente (pedido de 29/09: "menos robótico"), mas continua dizendo que
  // é assistente virtual — quem escreve tem o direito de saber com quem fala.
  return (
    `Oi! 😊 Aqui é o assistente virtual do Recrutamento da ${nomeDoEscritorio}. ` +
    "Posso te ajudar com o seu processo seletivo — e, se preferir falar com alguém da equipe, é só pedir. " +
    "Se não quiser mais receber mensagens por aqui, é só mandar PARAR."
  );
}

/**
 * A resposta ao PARAR. A promessa do fim é verdade: `voltouAConversar` reabre
 * a conversa quando a pessoa escreve de novo.
 */
export const CONFIRMACAO_DE_SAIDA =
  "Tudo certo, não vamos mais te mandar mensagens por aqui. Se quiser falar com a gente de novo, é só mandar um oi. 🙂";

/**
 * O texto é um pedido para parar?
 *
 * Compara a mensagem inteira, normalizada — e não "contém". "Não quero parar
 * de tentar" contém "parar", e descadastrar alguém por isso é um erro que a
 * pessoa só descobre quando não recebe a resposta que esperava.
 */
export function pediuParaSair(texto: string): boolean {
  const limpo = texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  return PALAVRAS_DE_SAIDA.includes(limpo);
}

/**
 * Palavras de quem está se despedindo. Mensagem feita só delas, logo depois
 * do PARAR, é o "ok, obrigado" de quem acabou de sair — reabrir a conversa por
 * isso seria responder a quem pediu silêncio.
 */
const SO_DESPEDIDA = new Set([
  "ok", "okay", "okey", "blz", "beleza", "obrigado", "obrigada", "obg", "brigado", "brigada",
  "valeu", "vlw", "ta", "bom", "certo", "entendi", "entendido", "tchau", "ate", "mais", "logo",
  "muito", "show", "joia", "top", "perfeito", "combinado",
]);

/**
 * Quem pediu para parar está escrevendo de novo para voltar?
 *
 * Até 29/09 o PARAR era para sempre: o robô ignorava tudo depois dele, embora
 * a confirmação dissesse "se mudar de ideia, é só escrever" — no teste, o "Oi"
 * seguinte ficou sem resposta. Escrever de novo é pedir para voltar; só não é
 * quando a mensagem é despedida ("ok", "obrigado"), outro pedido de saída ou
 * nem tem palavra (figurinha, emoji).
 */
export function voltouAConversar(texto: string): boolean {
  if (pediuParaSair(texto)) return false;
  const palavras = texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
  if (palavras.length === 0) return false;
  return !palavras.every((p) => SO_DESPEDIDA.has(p));
}

export type EstadoDaConversa = {
  /** A conexão está ligada para este cliente. */
  integracaoLigada: boolean;
  optedOutAt: Date | null;
  handoffAt: Date | null;
  lastInboundAt: Date | null;
  /** Respostas do robô na última hora, nesta conversa. */
  respostasNaUltimaHora: number;
  /** O robô já se apresentou nesta conversa? */
  jaSeApresentou: boolean;
  /** Janela de mensagem livre do provedor, em horas. `null` = o provedor não tem. */
  janelaLivreHoras: number | null;
};

export type Decisao =
  /** Chamar o agente e responder. `apresentar` prefixa o aviso de robô. */
  | { tipo: "responder"; apresentar: boolean }
  /** Marcar saída e mandar a confirmação — a última mensagem desta conversa. */
  | { tipo: "confirmar_saida" }
  /**
   * Não responder, e passar para uma pessoa. `avisar`: dá para mandar ao
   * candidato o aviso de que alguém vai continuar — não dá com a conexão
   * desligada nem fora da janela do WhatsApp.
   */
  | { tipo: "transferir"; motivo: string; avisar: boolean }
  /** Não responder, e não é caso de ninguém. */
  | { tipo: "silenciar"; motivo: string };

/**
 * O que fazer com uma mensagem que acabou de chegar.
 *
 * A ordem das recusas é a ordem em que elas são verdade, e a primeira é a que
 * mais importa: **quem pediu para sair não recebe mais nada**, nem a
 * confirmação de novo, nem transferência que gere mensagem. Uma segunda
 * mensagem depois de "PARAR" é a falha que vira reclamação.
 */
export function decidir(estado: EstadoDaConversa, texto: string, agora: Date): Decisao {
  if (estado.optedOutAt) {
    return { tipo: "silenciar", motivo: "candidato pediu para não receber mensagens" };
  }
  if (pediuParaSair(texto)) return { tipo: "confirmar_saida" };

  if (!estado.integracaoLigada) {
    return { tipo: "transferir", motivo: "conexão de WhatsApp desligada", avisar: false };
  }
  // Transferida não volta sozinha. Voltar seria o candidato receber robô no
  // meio de uma conversa que uma pessoa estava conduzindo.
  if (estado.handoffAt) {
    return { tipo: "silenciar", motivo: "conversa já está com uma pessoa" };
  }

  if (estado.respostasNaUltimaHora >= MAX_RESPOSTAS_POR_HORA) {
    return { tipo: "transferir", motivo: "muitas respostas automáticas na última hora", avisar: true };
  }

  // A janela conta a partir da última mensagem recebida — e esta acabou de
  // chegar, então quem entra aqui está dentro dela. A checagem existe para o
  // caminho em que o envio é adiado (fila, reprocessamento) e a janela fecha
  // no meio.
  if (
    estado.janelaLivreHoras !== null &&
    estado.lastInboundAt &&
    horasEntre(estado.lastInboundAt, agora) > estado.janelaLivreHoras
  ) {
    return { tipo: "transferir", motivo: `fora da janela de ${estado.janelaLivreHoras}h do WhatsApp`, avisar: false };
  }

  return { tipo: "responder", apresentar: !estado.jaSeApresentou };
}

function horasEntre(a: Date, b: Date): number {
  return (b.getTime() - a.getTime()) / 3_600_000;
}

/**
 * Dá para mandar mensagem livre agora?
 *
 * Separado de `decidir` porque vale para qualquer envio, inclusive o de uma
 * pessoa pela tela: fora da janela a Meta recusa mensagem livre, e o erro dela
 * não explica isso para quem clicou.
 *
 * Sem mensagem recebida não há com quem retomar, com ou sem janela: a conversa
 * só existe porque alguém escreveu primeiro.
 */
export function dentroDaJanelaLivre(
  lastInboundAt: Date | null,
  agora: Date,
  janelaLivreHoras: number | null
): boolean {
  if (!lastInboundAt) return false;
  if (janelaLivreHoras === null) return true;
  return horasEntre(lastInboundAt, agora) <= janelaLivreHoras;
}

export type RespostaDoAgente = {
  texto: string;
  /** Quantas escritas o agente propôs. */
  propostas: number;
  truncado: boolean;
  /**
   * O motivo que o agente deu ao chamar `pedir_ajuda_humana`, quando chamou.
   * É o que a tela mostra em "o assistente passou para você" — sem isso, um
   * pedido de ajuda legítimo aparecia como "sugeriu uma ação no processo".
   */
  motivoDaAjuda?: string | null;
};

export type DesfechoDaResposta =
  | { tipo: "enviar"; texto: string }
  | { tipo: "transferir"; motivo: string }
  /** Sai a mensagem e uma pessoa assume — ver `prometeContatoHumano`. */
  | { tipo: "enviar_e_transferir"; texto: string; motivo: string };

/** Limite de tamanho de uma mensagem de texto na Cloud API. */
export const MAX_CARACTERES_DA_MENSAGEM = 4_096;

const PROMESSAS_DE_CONTATO: RegExp[] = [
  // "vou passar seu caso", "vou te transferir", "vamos encaminhar"
  /\b(vou|irei|vamos|iremos)\s+(te\s+|lhe\s+)?(passar|transferir|encaminhar|repassar)\b/,
  // "alguém do time entra em contato", "uma pessoa vai entrar em contato"
  /\b(alguem|pessoa|time|equipe|recrutador[a]?|atendente)\b.{0,40}\b(entra|entrara|vai\s+entrar|ira\s+entrar|retorna|retornara|vai\s+retornar)\b/,
  // "passar para uma pessoa do time", "encaminhar ao atendente humano"
  /\b(passar|transferir|encaminhar|repassar)\b.{0,30}\b(pessoa|humano|atendente|time|equipe|recrutador[a]?)\b/,
];

/**
 * O texto promete que uma pessoa vai assumir?
 *
 * Existe porque, no primeiro teste real (15/09), o modelo escreveu "vou passar
 * seu caso para a pessoa do time… alguém entra em contato" **sem** chamar
 * `pedir_ajuda_humana` — a conversa não foi transferida e o robô seguiu
 * respondendo. O prompt agora proíbe isso, mas prompt se contorna; esta trava
 * garante que promessa dita vira transferência feita.
 *
 * Erra de propósito para o lado de transferir: um falso positivo é uma pessoa
 * olhando uma conversa à toa; um falso negativo é um candidato esperando um
 * contato que não vem.
 */
export function prometeContatoHumano(texto: string): boolean {
  const normalizado = texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  return PROMESSAS_DE_CONTATO.some((re) => re.test(normalizado));
}

/**
 * O que fazer com o que o agente escreveu.
 *
 * ─── Proposta é sinal de transferência ──────────────────────────────────────
 *
 * O agente do WhatsApp não tem ferramenta de escrita liberada. Se ainda assim
 * ele pedir uma, é porque concluiu que algo precisa mudar no sistema — mover
 * etapa, encerrar processo — e isso nunca é conversa de robô com candidato. A
 * resposta dele **não sai**, e uma pessoa assume.
 *
 * Resposta vazia também transfere, em vez de virar silêncio: o candidato
 * escreveu e ficou sem retorno é o pior desfecho possível desta conversa.
 */
export function decidirComARespostaDoAgente(
  r: RespostaDoAgente,
  maxCaracteres: number = MAX_CARACTERES_DA_MENSAGEM
): DesfechoDaResposta {
  if (r.propostas > 0) {
    const pedido = r.motivoDaAjuda?.replace(/\s+/g, " ").trim();
    return {
      tipo: "transferir",
      motivo: pedido ? `o assistente pediu ajuda: ${pedido}`.slice(0, 300) : "o assistente sugeriu uma ação no processo seletivo",
    };
  }
  const texto = r.texto.trim();
  if (!texto) return { tipo: "transferir", motivo: "o assistente não conseguiu responder" };
  if (r.truncado) {
    return { tipo: "transferir", motivo: "o assistente parou antes de terminar a resposta" };
  }
  if (texto.length > maxCaracteres) {
    // Cortar uma resposta ao meio e mandar assim é pior que não mandar: o
    // candidato lê meia informação e age sobre ela.
    return { tipo: "transferir", motivo: "resposta longa demais para o WhatsApp" };
  }
  if (prometeContatoHumano(texto)) {
    return { tipo: "enviar_e_transferir", texto, motivo: "o assistente disse ao candidato que uma pessoa vai assumir" };
  }
  return { tipo: "enviar", texto };
}

// Sem `\b`: para ele, "á" não é letra, e "Olá," escapava.
const CUMPRIMENTO_NO_COMECO = /^\s*(oi+|ol[aá]|opa|e a[ií]|bom dia|boa tarde|boa noite)(?=[\s!,.?]|$)[\s!,.]*/i;

/**
 * Tira o "Oi!" do começo da resposta quando ela vai logo depois da
 * apresentação — que já cumprimenta. Visto no teste de 29/09: "Oi! 😊 Aqui é o
 * assistente… Oi! Não achei…". O prompt pede para não cumprimentar, mas prompt
 * se contorna; aqui não. Se sobrar só o cumprimento, fica como veio.
 */
export function semCumprimentoRepetido(texto: string): string {
  const resto = texto.replace(CUMPRIMENTO_NO_COMECO, "");
  if (!/[a-zà-ú0-9]/i.test(resto)) return texto;
  return resto.charAt(0).toUpperCase() + resto.slice(1);
}

/** No máximo quantas mensagens uma resposta vira. */
export const MAX_PARTES_DA_RESPOSTA = 3;

/** Bloco menor que isto ("Claro!", "Achei aqui:") não vira mensagem sozinho. */
const MIN_CARACTERES_DA_PARTE = 20;

/**
 * Divide a resposta em mensagens pelos parágrafos, como uma pessoa escreve no
 * WhatsApp. Pedido do teste de 30/09: uma resposta num bloco só ficava longa
 * demais para ler. Bloco curto demais gruda no seguinte, e o que passa do
 * limite vai junto na última — nunca se corta frase.
 */
export function dividirEmMensagens(texto: string, max: number = MAX_PARTES_DA_RESPOSTA): string[] {
  const blocos = texto
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);
  const juntos: string[] = [];
  for (const b of blocos) {
    const ultimo = juntos.at(-1);
    if (ultimo !== undefined && ultimo.length < MIN_CARACTERES_DA_PARTE) juntos[juntos.length - 1] = `${ultimo}\n${b}`;
    else juntos.push(b);
  }
  if (juntos.length <= max) return juntos;
  return [...juntos.slice(0, max - 1), juntos.slice(max - 1).join("\n\n")];
}

export type Parte = {
  texto: string;
  /** Texto fixo do Connect (a apresentação), e não escrito pelo agente. */
  fixa: boolean;
};

/**
 * As mensagens que saem, na ordem. A apresentação, quando é a primeira vez,
 * vai numa mensagem própria — antes ela e a resposta saíam num bloco só.
 *
 * `apresentacao` é a do canal do Recrutamento, quando alguém a editou em
 * Configurações › Atendimento (08/12/2026, MEL-1211); sem ela, sai o
 * `avisoDeRobo` de sempre.
 */
export function montarMensagens(texto: string, apresentar: boolean, nomeDoEscritorio: string, apresentacao?: string | null): Parte[] {
  const partes = dividirEmMensagens(apresentar ? semCumprimentoRepetido(texto) : texto).map((t) => ({ texto: t, fixa: false }));
  return apresentar ? [{ texto: apresentacao?.trim() || avisoDeRobo(nomeDoEscritorio), fixa: true }, ...partes] : partes;
}

/**
 * A pausa antes de mandar a próxima mensagem, como quem digita: maior para
 * texto maior, sem passar de 2,5 s. Três mensagens coladas no mesmo segundo
 * parecem disparo, não conversa.
 */
export function pausaAntesDe(texto: string): number {
  return Math.min(2_500, 700 + texto.length * 12);
}
