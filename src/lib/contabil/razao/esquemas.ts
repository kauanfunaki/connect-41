// Os formatos que as ações do plano único e do razão próprio aceitam
// (18/12/2026, MEL-894 e FUN-893). Puro: a tela monta o mesmo objeto.

import { z } from "zod";
import { MAX_HISTORICO, MAX_PARTIDAS } from "./partidas";

const dataKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
const natureza = z.enum(["D", "C"]);
const opcional = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => v || null);

export const contaSchema = z.object({
  empresa: z.string(),
  id: z.string().uuid().optional(),
  classificacao: z.string().trim().min(1, "Informe a classificação.").max(40),
  reduzido: z.string().trim().regex(/^\d{0,20}$/, "O código reduzido leva só números.").optional().default(""),
  descricao: z.string().trim().min(1, "Informe a descrição.").max(200),
  analitica: z.boolean(),
  natureza,
  ativa: z.boolean().default(true),
  situacaoDesde: dataKey.optional().nullable(),
  /** A conta referencial da Receita (FUN-897); ausente mantém a gravada. */
  referencial: z.string().trim().max(60).regex(/^(\d+(\.\d+)*)?$/, "A conta referencial leva só números e pontos (ex.: 1.01.01.01.01).").optional(),
});

/** A conta referencial em lote (FUN-897): vazio limpa. */
export const referencialSchema = z.object({
  empresa: z.string(),
  ids: z.array(z.string().uuid()).min(1, "Escolha as contas.").max(5000),
  referencial: z.string().trim().max(60).regex(/^(\d+(\.\d+)*)?$/, "A conta referencial leva só números e pontos (ex.: 1.01.01.01.01)."),
});

export const situacaoSchema = z.object({
  empresa: z.string(),
  ids: z.array(z.string().uuid()).min(1, "Escolha as contas.").max(5000),
  ativa: z.boolean(),
  desde: dataKey.optional().nullable(),
});

export const historicoSchema = z.object({
  empresa: z.string(),
  id: z.string().uuid().optional(),
  codigo: z.number().int("O código é um número inteiro.").min(1, "O código vai de 1 a 99999.").max(99999, "O código vai de 1 a 99999."),
  texto: z.string().trim().min(1, "Informe o texto.").max(300),
});

export const partidaSchema = z.object({
  contaId: z.string().uuid("Escolha a conta."),
  natureza,
  centavos: z.number().int().positive("O valor deve ser maior que zero.").max(99_999_999_999_99),
  historicoCodigo: z.number().int().optional().nullable(),
  historico: z.string().max(MAX_HISTORICO),
  centroCusto: opcional(40),
  filial: opcional(10),
});

export const loteSchema = z.object({
  empresa: z.string(),
  id: z.string().uuid().optional(),
  data: dataKey,
  partidas: z.array(partidaSchema).min(2, "O lote precisa de pelo menos duas partidas.").max(MAX_PARTIDAS),
});

/** No modelo, o valor é opcional: a pessoa preenche ao lançar. */
export const partidaDoPadraoSchema = z.object({
  contaId: z.string().uuid("Escolha a conta."),
  natureza,
  centavos: z.number().int().positive().nullable().default(null),
  historicoCodigo: z.number().int().optional().nullable(),
  historico: z.string().max(MAX_HISTORICO).default(""),
  centroCusto: opcional(40),
  filial: opcional(10),
});
export type PartidaDoPadrao = z.infer<typeof partidaDoPadraoSchema>;

export const padraoSchema = z.object({
  empresa: z.string(),
  id: z.string().uuid().optional(),
  nome: z.string().trim().min(1, "Dê um nome ao lançamento padrão.").max(120),
  partidas: z.array(partidaDoPadraoSchema).min(2, "O lançamento padrão precisa de pelo menos duas partidas.").max(MAX_PARTIDAS),
});

/** As partidas de um lançamento padrão gravado (JSON): o que não ler fica de fora. */
export function partidasDoPadrao(json: unknown): PartidaDoPadrao[] {
  const r = z.array(partidaDoPadraoSchema).safeParse(json);
  return r.success ? r.data : [];
}
