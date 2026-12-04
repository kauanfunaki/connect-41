// O que a tela `/admin/ia` tira do painel do orquestrador (04/12/2026,
// MEL-1064): os números de cada Ceci no cartão da aba Agentes e as linhas
// "por IA" da aba Respostas do chat.
//
// Puro, sem Prisma: a consulta é a de `painel.ts` (`painelDoOrquestrador`), a
// mesma que a aba Respostas já fazia — os cartões só leem o resultado dela.
// O `import type` some no build, então isto pode ir para componente cliente.

import { agenteDoCatalogo, O_QUE_RESPONDE_NO_CHAT } from "@/lib/ia/catalogo";
import type { PainelDoOrquestrador } from "./painel";

/** Acima disto (20% de "não ajudou"), a taxa aparece em vermelho. */
export const TAXA_RUIM_ALTA = 0.2;

/** "Fiscal", "BPO", "Ajuda do Connect" — sem o "Ceci · " e sem o "(chat)". */
export function nomeCurtoDaIa(code: string): string {
  const label = agenteDoCatalogo(code)?.label;
  if (!label) return code;
  return label.replace(/^Ceci · /, "").replace(/ \(chat\)$/, "");
}

/** O que o agente do chat responde, numa linha — a constante do catálogo, ou a descrição inteira. */
export function oQueRespondeNoChat(code: string): string {
  return O_QUE_RESPONDE_NO_CHAT[code] ?? agenteDoCatalogo(code)?.description ?? "";
}

/** O destino de um encaminhamento, por extenso. */
export const NOME_DO_DESTINO: Readonly<Record<string, string>> = {
  societario: "Societário",
  recrutamento: "Recrutamento",
  fiscal: "Fiscal",
  bpo: "BPO",
  contabil: "Contábil",
  dp: "DP",
  ajuda: "Ajuda do Connect",
  outro: "nenhum setor",
};

export type NumerosDaIa = {
  perguntas: number;
  falhas: number;
  /** 👍 */
  boas: number;
  /** 👎 */
  ruins: number;
};

/** Perguntas, falhas e avaliações de uma IA nos últimos 30 dias; zeros quando não houve nada. */
export function numerosDaIa(painel: PainelDoOrquestrador | null, code: string): NumerosDaIa {
  const p = painel?.perguntas.find((x) => x.agentCode === code);
  const a = painel?.avaliacoes.find((x) => x.agentCode === code);
  return { perguntas: p?.perguntas ?? 0, falhas: p?.falhas ?? 0, boas: a?.boas ?? 0, ruins: a?.ruins ?? 0 };
}

/** Quanto acharam útil, de 0 a 1 — `null` sem nenhuma avaliação (e não 0%, que seria uma afirmação). */
export function fracaoUtil(n: { boas: number; ruins: number }): number | null {
  const total = n.boas + n.ruins;
  return total === 0 ? null : n.boas / total;
}

/** "84%" ou "—". */
export function porcento(fracao: number | null): string {
  return fracao === null ? "—" : `${Math.round(fracao * 100)}%`;
}

export type LinhaPorIa = NumerosDaIa & {
  agentCode: string;
  nome: string;
  /** "Não ajudou", de 0 a 1; `null` quando ninguém avaliou. */
  taxaRuim: number | null;
};

/**
 * As IAs da aba Respostas do chat: **a pior taxa primeiro** (empate: mais 👎
 * primeiro), como a lista de antes. As que tiveram pergunta e nenhuma
 * avaliação vêm depois, da que mais recebeu pergunta para a que menos — a
 * lista "Perguntas por IA" que saiu da tela continua inteira aqui.
 */
export function linhasPorIa(painel: PainelDoOrquestrador): LinhaPorIa[] {
  const codigos = new Set([...painel.avaliacoes.map((a) => a.agentCode), ...painel.perguntas.map((p) => p.agentCode)]);
  const linhas = [...codigos].map((agentCode): LinhaPorIa => {
    const n = numerosDaIa(painel, agentCode);
    const avaliadas = n.boas + n.ruins;
    return { ...n, agentCode, nome: nomeCurtoDaIa(agentCode), taxaRuim: avaliadas === 0 ? null : n.ruins / avaliadas };
  });
  return linhas.sort((a, b) => {
    if (a.taxaRuim === null || b.taxaRuim === null) {
      if (a.taxaRuim !== b.taxaRuim) return a.taxaRuim === null ? 1 : -1;
      return b.perguntas - a.perguntas;
    }
    return b.taxaRuim - a.taxaRuim || b.ruins - a.ruins || b.perguntas - a.perguntas;
  });
}
