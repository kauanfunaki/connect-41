// Como um atendimento do WhatsApp termina.
//
// Pedido do Kauan nos testes de 29/09: não havia como encerrar uma conversa —
// para recomeçar um teste foi preciso mandar "PARAR". Encerrar é o que um
// atendimento de call center faz: fecha com um desfecho, e o próximo contato do
// candidato abre outro. O modelo está em `WhatsappAtendimento`.

export const DESFECHOS = {
  RESOLVIDO: "Resolvido",
  SEM_RETORNO: "Candidato parou de responder",
  NAO_ERA_VAGA: "Não era sobre vaga",
  TESTE: "Teste interno",
  OUTRO: "Outro",
  /** Só do próprio candidato, pelo PARAR — ninguém escolhe este na tela. */
  PEDIU_PARA_PARAR: "Pediu para parar",
} as const;

export type Desfecho = keyof typeof DESFECHOS;

/** O que uma pessoa pode escolher ao encerrar, na ordem da tela. */
export const DESFECHOS_DA_TELA: Desfecho[] = ["RESOLVIDO", "SEM_RETORNO", "NAO_ERA_VAGA", "TESTE", "OUTRO"];

export function desfechoDaTela(valor: string): valor is Desfecho {
  return (DESFECHOS_DA_TELA as string[]).includes(valor);
}

/**
 * O que se lê de um atendimento encerrado: o rótulo do código de sempre
 * ("RESOLVIDO"), ou o próprio nome do desfecho que o canal do Recrutamento
 * cadastrou (08/12/2026, MEL-1211). Código que não existe mais é "Encerrado".
 */
export function rotuloDoDesfecho(valor: string | null): string {
  if (!valor) return "Encerrado";
  if (valor in DESFECHOS) return DESFECHOS[valor as Desfecho];
  return /^[A-Z_]+$/.test(valor) ? "Encerrado" : valor;
}

// ─── Desfechos do canal (08/12/2026, MEL-1211) ──────────────────────────────
//
// Os desfechos do Recrutamento passaram a ser editáveis em Configurações ›
// Atendimento, no canal do Recrutamento (`atendimento_desfechos` com canal
// "recrutamento"), como os do escritório. O canal começa com os de sempre, na
// ordem de sempre. O que se grava no atendimento continua sendo o código para
// esses (quem lê "RESOLVIDO" segue lendo); um desfecho novo grava o nome.

/** O tamanho da coluna `whatsapp_atendimentos.desfecho`: o nome de um desfecho novo cabe nela. */
export const MAX_DESFECHO_DO_RECRUTAMENTO = 40;

/** Os desfechos com que o canal do Recrutamento começa: os de sempre, pelo nome. */
export const DESFECHOS_PADRAO_DO_RECRUTAMENTO: string[] = DESFECHOS_DA_TELA.map((d) => DESFECHOS[d]);

/** O que se grava ao encerrar com um desfecho do canal: o código de sempre, ou o nome. */
export function valorDoDesfecho(nome: string): string {
  const limpo = nome.trim();
  return DESFECHOS_DA_TELA.find((d) => DESFECHOS[d] === limpo) ?? limpo.slice(0, MAX_DESFECHO_DO_RECRUTAMENTO);
}

/** Uma opção do "Como terminou este atendimento?": o valor que vai para a action e o nome. */
export type OpcaoDeDesfecho = { valor: string; rotulo: string };

/** As opções da tela a partir dos desfechos ligados do canal, na ordem deles. */
export function opcoesDeDesfecho(nomes: readonly string[]): OpcaoDeDesfecho[] {
  return nomes.map((rotulo) => ({ valor: valorDoDesfecho(rotulo), rotulo }));
}

/** O valor que chegou na action é uma das opções do canal? */
export function desfechoDoCanal(valor: string, opcoes: readonly OpcaoDeDesfecho[]): boolean {
  return opcoes.some((o) => o.valor === valor);
}

/**
 * O que a conversa perde quando o atendimento fecha — pelo botão ou pelo
 * PARAR. Volta ao assistente, sem responsável, e uma confirmação de nome pela
 * metade é abandonada: o próximo atendimento pergunta de novo, se precisar.
 * O vínculo com a candidatura fica — a pessoa continua sendo quem é.
 */
export const LIMPEZA_AO_ENCERRAR = {
  handoffAt: null,
  handoffReason: null,
  assignedToId: null,
  assignedAt: null,
  linkPendingPersonId: null,
  linkAttempts: 0,
} as const;
