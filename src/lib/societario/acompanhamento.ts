// O acompanhamento dos processos para sócios e diretoria (06/12/2026, MEL-1147
// — escolha A do ponto 17 da página de opções): uma tela só de leitura, com os
// números do topo, os filtros e uma linha por processo com a barra do prazo em
// dias úteis, a etapa de agora e a situação. Este arquivo é a regra, pura e
// testada; a leitura do banco está em ./acompanhamentoServidor.ts.
//
// Não há conta nova de prazo: o prazo é o do tipo (`prazoDoProcesso`) e a
// situação é a da fila (`situacaoDoProcesso`). Aqui só se decide o que o sócio
// lê primeiro.

import type { Prazo, SituacaoDoProcesso } from "./processo";
import type { TomDoSelo } from "@/components/ui/Selo";

export type SituacaoNoAcompanhamento = "fora_do_prazo" | "em_exigencia" | "no_limite" | "no_prazo" | "sem_previsao" | "aguardando_cliente" | "suspenso";

/**
 * A situação que a linha mostra. "Fora do prazo" vem antes de tudo — é a
 * pergunta do sócio —; depois a exigência (o órgão devolveu), a pausa marcada
 * pela equipe e, por fim, o prazo do tipo.
 */
export function situacaoNoAcompanhamento(situacao: SituacaoDoProcesso, prazo: Prazo): SituacaoNoAcompanhamento {
  if (prazo.situacao === "estourado") return "fora_do_prazo";
  if (situacao === "EM_EXIGENCIA") return "em_exigencia";
  if (situacao === "AGUARDANDO_CLIENTE") return "aguardando_cliente";
  if (situacao === "SUSPENSO") return "suspenso";
  if (prazo.situacao === "no_limite") return "no_limite";
  if (prazo.situacao === "dentro") return "no_prazo";
  return "sem_previsao";
}

export const SITUACAO_NO_ACOMPANHAMENTO: Record<SituacaoNoAcompanhamento, { rotulo: string; tom: TomDoSelo; ordem: number }> = {
  fora_do_prazo: { rotulo: "Fora do prazo", tom: "perigo", ordem: 0 },
  em_exigencia: { rotulo: "Em exigência", tom: "atencao", ordem: 1 },
  no_limite: { rotulo: "No limite", tom: "atencao", ordem: 2 },
  aguardando_cliente: { rotulo: "Aguardando o cliente", tom: "neutro", ordem: 3 },
  suspenso: { rotulo: "Suspenso", tom: "neutro", ordem: 4 },
  no_prazo: { rotulo: "No prazo", tom: "sucesso", ordem: 5 },
  sem_previsao: { rotulo: "Sem previsão", tom: "neutro", ordem: 6 },
};

/** "9 de 4–7", "5 de 10", "12 dias úteis" (tipo sem previsão). */
export function textoDoPrazo(prazo: Prazo): string {
  const { dias, previstoMin, previstoMax } = prazo;
  if (previstoMax === null || prazo.situacao === "sem_previsao") return `${dias} ${dias === 1 ? "dia útil" : "dias úteis"}`;
  const previsto = previstoMin !== null && previstoMin !== previstoMax ? `${previstoMin}–${previstoMax}` : `${previstoMax}`;
  return `${dias} de ${previsto}`;
}

/**
 * A barra do prazo: quanto do previsto máximo já foi usado (0 a 100). Nula
 * quando o tipo não tem previsão. Passou do previsto, a barra fica cheia e a
 * situação diz "Fora do prazo" — a cor nunca é a única pista.
 */
export function usoDoPrazo(prazo: Prazo): number | null {
  if (prazo.previstoMax === null || prazo.situacao === "sem_previsao") return null;
  if (prazo.previstoMax <= 0) return prazo.dias > 0 ? 100 : 0;
  return Math.min(100, Math.round((prazo.dias / prazo.previstoMax) * 100));
}

/** O que a ordem e os números leem de cada processo aberto. */
export type LinhaDoAcompanhamento = {
  situacaoNoAcompanhamento: SituacaoNoAcompanhamento;
  /** A situação da fila: o número "Em exigência" conta por ela. */
  situacao: SituacaoDoProcesso;
  prazo: Prazo;
  iniciadoEm: Date;
};

/** Fora do prazo primeiro; dentro da mesma situação, o que mais passou do previsto, depois o mais antigo. */
export function ordenarAcompanhamento<T extends LinhaDoAcompanhamento>(linhas: readonly T[]): T[] {
  const excesso = (l: T) => l.prazo.dias - (l.prazo.previstoMax ?? l.prazo.dias);
  const ordem = (l: T) => SITUACAO_NO_ACOMPANHAMENTO[l.situacaoNoAcompanhamento].ordem;
  return [...linhas].sort((a, b) => ordem(a) - ordem(b) || excesso(b) - excesso(a) || a.iniciadoEm.getTime() - b.iniciadoEm.getTime());
}

export type NumerosDoAcompanhamento = {
  abertos: number;
  foraDoPrazo: number;
  emExigencia: number;
  concluidosNoMes: number;
  /** Média de dias úteis dos concluídos no mês; nula sem concluído. */
  tempoMedio: number | null;
};

export function numerosDoAcompanhamento(abertos: readonly LinhaDoAcompanhamento[], diasDosConcluidos: readonly number[]): NumerosDoAcompanhamento {
  return {
    abertos: abertos.length,
    foraDoPrazo: abertos.filter((l) => l.situacaoNoAcompanhamento === "fora_do_prazo").length,
    // Pela situação da fila, mesmo quando o prazo também estourou: o processo conta nos dois números.
    emExigencia: abertos.filter((l) => l.situacao === "EM_EXIGENCIA").length,
    concluidosNoMes: diasDosConcluidos.length,
    tempoMedio: diasDosConcluidos.length ? Math.round((diasDosConcluidos.reduce((s, d) => s + d, 0) / diasDosConcluidos.length) * 10) / 10 : null,
  };
}
