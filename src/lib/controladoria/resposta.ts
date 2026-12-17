// O tempo de resposta por setor nos quatro canais (17/12/2026, FUN-1431).
// Arquivo puro. Os tempos são de relógio corrido e saem em mediana: um caso
// esquecido não distorce o setor inteiro.

import { mediana } from "@/lib/atendimento/metricas";

export const CANAIS = ["solicitacao", "whatsapp", "chamado", "transferencia"] as const;
export type Canal = (typeof CANAIS)[number];
export const ROTULO_DO_CANAL: Record<Canal, string> = {
  solicitacao: "Solicitações do portal",
  whatsapp: "WhatsApp",
  chamado: "Chamados",
  transferencia: "Transferências",
};
export const ehCanal = (v: unknown): v is Canal => typeof v === "string" && (CANAIS as readonly string[]).includes(v);

export type Contato = {
  canal: Canal;
  setor: string | null;
  abertoEm: Date;
  respondidoEm: Date | null;
  resolvidoEm: Date | null;
  /** O prazo da primeira resposta, nos canais que prometem um. */
  responderAte: Date | null;
};

export type LinhaDaResposta = {
  chave: string | null;
  total: number;
  semResposta: number;
  /** Medianas, em minutos. */
  ateResponder: number | null;
  ateResolver: number | null;
  comPrazo: number;
  foraDoPrazo: number;
};

const minutos = (de: Date, ate: Date | null) => (ate ? Math.max(0, (ate.getTime() - de.getTime()) / 60_000) : null);
const semNulos = (l: (number | null)[]) => l.filter((x): x is number => x !== null);

export function resumirContatos(chave: string | null, lista: readonly Contato[], agora: Date): LinhaDaResposta {
  // Resolver sem responder antes também é resposta.
  const resposta = (c: Contato) => c.respondidoEm ?? c.resolvidoEm;
  const comPrazo = lista.filter((c) => c.responderAte);
  return {
    chave,
    total: lista.length,
    semResposta: lista.filter((c) => !resposta(c)).length,
    ateResponder: mediana(semNulos(lista.map((c) => minutos(c.abertoEm, resposta(c))))),
    ateResolver: mediana(semNulos(lista.map((c) => minutos(c.abertoEm, c.resolvidoEm)))),
    comPrazo: comPrazo.length,
    foraDoPrazo: comPrazo.filter((c) => (resposta(c) ?? agora) > c.responderAte!).length,
  };
}

export function respostaPor<K extends string | null>(lista: readonly Contato[], chaveDe: (c: Contato) => K, agora: Date): LinhaDaResposta[] {
  const grupos = new Map<K, Contato[]>();
  for (const c of lista) grupos.set(chaveDe(c), [...(grupos.get(chaveDe(c)) ?? []), c]);
  return [...grupos.entries()].map(([k, l]) => resumirContatos(k, l, agora)).sort((a, b) => b.total - a.total);
}
