// O reajuste do ano dos honorários (06/12/2026, MEL-1149, alternativa A do
// ponto 19): a prévia de todas as empresas da data-base, com o valor novo pelo
// índice do contrato, e o que entra quando a pessoa grava. Arquivo puro.
//
// O percentual de cada índice é o acumulado em 12 meses que a pessoa informa
// (o Connect não lê o IPCA, o IGP-M nem o INPC de fonte nenhuma). O valor novo
// vale a partir do dia 1º do mês da data-base.

import { z } from "zod";
import { centavos, type IndiceDoReajuste, type Vigencia } from "./regras";

export const INDICES_COM_REAJUSTE = ["IPCA", "IGPM", "INPC"] as const satisfies readonly IndiceDoReajuste[];
export type IndiceComReajuste = (typeof INDICES_COM_REAJUSTE)[number];

export type ContratoParaReajuste = {
  companyId: string;
  nome: string;
  indice: IndiceDoReajuste;
  mesDataBase: number;
  vigencias: Vigencia[];
};

export type SituacaoDoReajuste =
  /** Pronto para gravar. */
  | "reajustar"
  /** O valor atual começou há menos de 12 meses: grava só se a pessoa marcar. */
  | "recente"
  /** Já tem valor a partir da data do reajuste deste ano. */
  | "ja_reajustado"
  /** Nenhum valor antes da data do reajuste. */
  | "sem_valor"
  /** Falta o percentual do índice do contrato. */
  | "sem_percentual";

export const ROTULO_SITUACAO_DO_REAJUSTE: Record<SituacaoDoReajuste, string> = {
  reajustar: "A reajustar",
  recente: "Valor com menos de 1 ano",
  ja_reajustado: "Já reajustado",
  sem_valor: "Sem valor",
  sem_percentual: "Sem o percentual do índice",
};

export type LinhaDoReajuste = {
  companyId: string;
  nome: string;
  indice: IndiceComReajuste;
  /** O valor que vale antes da data do reajuste. */
  atual: Vigencia | null;
  /** O valor novo (ou o que já foi gravado, em "ja_reajustado"). */
  novo: number | null;
  percentual: number | null;
  situacao: SituacaoDoReajuste;
};

export type Percentuais = Partial<Record<IndiceComReajuste, number>>;

const dois = (n: number) => String(n).padStart(2, "0");

/** O primeiro dia do mês da data-base no ano: "AAAA-MM-01". */
export const dataDoReajuste = (ano: number, mes: number) => `${ano}-${dois(mes)}-01`;

/** Percentual dentro do que um índice anual pode dar (o IGP-M já foi negativo). */
export const percentualSchema = z.number().min(-50).max(100);

export const pedidoDeReajusteSchema = z.object({
  ano: z.number().int().min(2020).max(2100),
  mes: z.number().int().min(1).max(12),
  percentuais: z.object({ IPCA: percentualSchema.optional(), IGPM: percentualSchema.optional(), INPC: percentualSchema.optional() }),
  companyIds: z.array(z.string().uuid()).min(1).max(2000),
});
export type PedidoDeReajuste = z.infer<typeof pedidoDeReajusteSchema>;

/** "4,83" ou "4.83" ou "-1,2" → número; null se vazio ou inválido. */
export function lerPercentual(texto: string | undefined | null): number | null {
  const t = (texto ?? "").trim().replaceAll("%", "").replaceAll(",", ".");
  if (!t || !/^-?\d+(\.\d{1,4})?$/.test(t)) return null;
  const n = Number(t);
  return percentualSchema.safeParse(n).success ? n : null;
}

export function valorReajustado(valor: number, percentual: number): number {
  return centavos(valor * (1 + percentual / 100));
}

/**
 * A prévia do reajuste: os contratos com data-base no mês e índice com
 * reajuste, cada um com o valor atual, o novo e a situação.
 */
export function previaDoReajuste(contratos: ContratoParaReajuste[], ano: number, mes: number, percentuais: Percentuais): LinhaDoReajuste[] {
  const data = dataDoReajuste(ano, mes);
  const umAnoAntes = dataDoReajuste(ano - 1, mes);
  const anoSeguinte = dataDoReajuste(ano + 1, mes);

  return contratos
    .filter((c): c is ContratoParaReajuste & { indice: IndiceComReajuste } => c.mesDataBase === mes && c.indice !== "NENHUM")
    .map((c): LinhaDoReajuste => {
      const ordenadas = [...c.vigencias].sort((a, b) => b.desde.localeCompare(a.desde));
      const atual = ordenadas.find((v) => v.desde < data) ?? null;
      const doAno = ordenadas.find((v) => v.desde >= data && v.desde < anoSeguinte) ?? null;
      const percentual = percentuais[c.indice] ?? null;
      const base = { companyId: c.companyId, nome: c.nome, indice: c.indice, atual, percentual };
      if (doAno) return { ...base, novo: doAno.valor, percentual: doAno.percentual ?? percentual, situacao: "ja_reajustado" };
      if (!atual) return { ...base, novo: null, situacao: "sem_valor" };
      if (percentual === null) return { ...base, novo: null, situacao: "sem_percentual" };
      return { ...base, novo: valorReajustado(atual.valor, percentual), situacao: atual.desde > umAnoAntes ? "recente" : "reajustar" };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Dá para gravar: tem valor novo e ainda não foi reajustado no ano. */
export const podeGravar = (l: LinhaDoReajuste) => (l.situacao === "reajustar" || l.situacao === "recente") && l.novo !== null;
