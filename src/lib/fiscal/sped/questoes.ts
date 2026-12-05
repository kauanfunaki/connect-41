// Questões fiscais do Fiscal (05/12/2026, MIG-1056): as perguntas ao fiscal,
// cada uma com a situação (aberta ou respondida), a resposta, quem perguntou e
// quem respondeu. Puro, sem Prisma: a leitura e a gravação estão em
// `questoesServidor.ts`.
//
// No SPED Generator era a aba Questões fiscais (`questoes_fiscais`, por raiz de
// CNPJ), que substituiu os formulários de perguntas em arquivo. A API do motor
// não expõe as questões, e por isso elas moram numa tabela do Connect. Aqui a
// questão ganha o estabelecimento (nulo = a raiz toda) e a competência (nula =
// qualquer uma), para a tela seguir o filtro do alto como as outras do SPED.

import { z } from "zod";

export const CAMINHO_DAS_QUESTOES = "/sped-fiscal/questoes";
/** O módulo da tela: Questões fiscais fica no grupo Operação, com o Executar. */
export const MODULO_DAS_QUESTOES = "fiscal_operacao";

export const SITUACOES_DA_QUESTAO = ["aberta", "respondida"] as const;
export type SituacaoDaQuestao = (typeof SITUACOES_DA_QUESTAO)[number];

/** O recorte da faixa de totais: as abertas, as respondidas ou as que bloqueiam a entrega. */
export const RECORTES_DAS_QUESTOES = ["abertas", "respondidas", "bloqueiam"] as const;
export type RecorteDasQuestoes = (typeof RECORTES_DAS_QUESTOES)[number];

export function recorteDasQuestoes(pedido: string | null | undefined): RecorteDasQuestoes | null {
  return RECORTES_DAS_QUESTOES.includes(pedido as RecorteDasQuestoes) ? (pedido as RecorteDasQuestoes) : null;
}

export type QuestaoFiscal = {
  id: string;
  pergunta: string;
  contexto: string | null;
  /** Em reais; nulo é "não se sabe", diferente de zero. */
  valor: number | null;
  bloqueia: boolean;
  situacao: SituacaoDaQuestao;
  resposta: string | null;
  /** O estabelecimento (nome da empresa), ou nulo quando a questão é da raiz toda. */
  empresa: string | null;
  /** AAAA-MM, ou nula quando vale para qualquer competência. */
  competencia: string | null;
  perguntadoPor: string;
  perguntadoEm: string;
  respondidoPor: string | null;
  respondidoEm: string | null;
};

export function resumoDasQuestoes(questoes: readonly Pick<QuestaoFiscal, "situacao" | "bloqueia">[]) {
  const abertas = questoes.filter((q) => q.situacao === "aberta");
  return {
    abertas: abertas.length,
    respondidas: questoes.length - abertas.length,
    bloqueiam: abertas.filter((q) => q.bloqueia).length,
  };
}

/** Só a "bloqueia a entrega" que ainda está aberta segura a entrega: respondida, deixa de bloquear. */
export function bloqueiaAEntrega(q: Pick<QuestaoFiscal, "situacao" | "bloqueia">): boolean {
  return q.situacao === "aberta" && q.bloqueia;
}

export function filtrarQuestoes<T extends Pick<QuestaoFiscal, "situacao" | "bloqueia">>(questoes: readonly T[], recorte: RecorteDasQuestoes | null): T[] {
  if (recorte === "abertas") return questoes.filter((q) => q.situacao === "aberta");
  if (recorte === "respondidas") return questoes.filter((q) => q.situacao === "respondida");
  if (recorte === "bloqueiam") return questoes.filter(bloqueiaAEntrega);
  return [...questoes];
}

/**
 * A ordem em que alguém precisa olhar (a do SPED Generator): as abertas que
 * bloqueiam a entrega, depois as outras abertas, depois as respondidas; dentro
 * de cada grupo, a mais nova primeiro.
 */
export function ordenarQuestoes<T extends Pick<QuestaoFiscal, "situacao" | "bloqueia" | "perguntadoEm">>(questoes: readonly T[]): T[] {
  const peso = (q: T) => (q.situacao === "respondida" ? 2 : q.bloqueia ? 0 : 1);
  return [...questoes].sort((a, b) => peso(a) - peso(b) || b.perguntadoEm.localeCompare(a.perguntadoEm));
}

/** "1.234,56", "1234.56", "R$ 10" ou vazio. Vazio é "não se sabe" (nulo); texto que não é número, `undefined`. */
export function lerValorDaQuestao(texto: string | null | undefined): number | null | undefined {
  const limpo = (texto ?? "").replace("R$", "").trim();
  if (!limpo) return null;
  const normal = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  if (!/^-?\d+(\.\d+)?$/.test(normal)) return undefined;
  const n = Math.round(Number(normal) * 100) / 100;
  return Number.isFinite(n) && Math.abs(n) < 1e13 ? n : undefined;
}

export const COMPETENCIA_DA_QUESTAO = /^\d{4}-(0[1-9]|1[0-2])$/;

export const novaQuestaoSchema = z.object({
  raiz: z.string().regex(/^\d{8}$/),
  /** O id da empresa (Company) do estabelecimento; ausente: a raiz toda. */
  companyId: z.string().min(1).max(191).nullable().optional(),
  competencia: z.string().regex(COMPETENCIA_DA_QUESTAO, "Competência inválida (AAAA-MM).").nullable().optional(),
  pergunta: z.string().trim().min(5, "Escreva a pergunta (ao menos 5 caracteres).").max(500, "A pergunta vai até 500 caracteres."),
  contexto: z.string().trim().max(5000, "O contexto vai até 5.000 caracteres.").optional(),
  valor: z.string().trim().max(30).optional(),
  bloqueia: z.boolean().default(false),
});

export const respostaSchema = z.object({
  id: z.string().min(1).max(36),
  resposta: z.string().trim().min(2, "Escreva a resposta.").max(5000, "A resposta vai até 5.000 caracteres."),
});

export const reabrirSchema = z.object({ id: z.string().min(1).max(36) });
