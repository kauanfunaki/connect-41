// O descarte de um evento que ainda não foi enviado (15/12/2026, BUG-1365).
//
// Gerar de novo só troca o evento de mesma referência (CPF e data), então o que
// saiu com a data errada ficava "Pronto" e ia no próximo envio do grupo.
//
// Só Pendência e Pronto se descartam. O Pronto que acabou de ser entregue ao
// Assinador (`enviadoEm` marcado no preparo do lote, sem protocolo) espera: ele
// pode já estar no eSocial, com a resposta a caminho.
//
// Puro, sem banco; a gravação está em servidor.ts (`descartarEvento`).

export const SITUACOES_QUE_SE_DESCARTAM = ["PENDENCIA", "PRONTO"] as const;

/** Quanto tempo o evento entregue ao Assinador espera a resposta antes de poder ser descartado. */
export const ESPERA_DO_ENVIO_MS = 30 * 60_000;

/** O evento entregue ao Assinador há pouco, sem resposta registrada. */
export const emEnvio = (enviadoEm: Date | null, agora: Date) => !!enviadoEm && agora.getTime() - enviadoEm.getTime() < ESPERA_DO_ENVIO_MS;

/** Por que o evento não se descarta, ou nulo se pode. */
export function motivoParaNaoDescartar(ev: { situacao: string; enviadoEm: Date | null }, agora: Date): string | null {
  if (!(SITUACOES_QUE_SE_DESCARTAM as readonly string[]).includes(ev.situacao)) {
    return ev.situacao === "ACEITO" ? "Este evento já foi aceito: a exclusão sai pelo S-3000." : "Só evento com pendência ou pronto, que ainda não foi enviado, pode ser descartado.";
  }
  if (emEnvio(ev.enviadoEm, agora)) return "Este evento acabou de sair para o Assinador, e o Connect ainda não recebeu a resposta. Espere 30 minutos e confira no eSocial se ele chegou.";
  return null;
}

/** Eventos que o DP lê como registro: descartar muda o que a folha ou os documentos leem. */
const TAMBEM_E_REGISTRO: Record<string, string> = {
  "S-2230": "O afastamento também deixa de contar na folha: recalcule o mês.",
  "S-2220": "O exame também sai dos avisos e dos documentos do DP.",
  "S-2240": "As condições ambientais também saem do PPP.",
};

/** O texto da confirmação. */
export function avisoDoDescarte(tipo: string, saiuParaEnvio: boolean): string {
  return [
    "Ele sai da fila e não vai no próximo envio. Dá para gerar outro com os dados certos.",
    TAMBEM_E_REGISTRO[tipo],
    saiuParaEnvio ? "Este evento já saiu para o Assinador e ficou sem resposta no Connect: confira antes no eSocial se ele chegou." : null,
  ]
    .filter(Boolean)
    .join(" ");
}
