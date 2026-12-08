// Atestados e faltas do colaborador no DP (08/12/2026, decisão do Kauan no DP
// único, MIG-1173) — regra pura, sem banco.
//
// "É feito dentro do DP, precisa ter uma forma de verificar isso por lá." O
// DP 2 não tinha registro por dia: a falta entrava só como quantidade de dias
// na rubrica de faltas da competência, e o atestado só como anexo da ficha.
// Com o DP atual saindo (as tabelas `absences`/`vacations` caem na migration
// 20261208013000), a Academia e o "Minha equipe hoje" perdiam o atestado e a
// falta abonada. Agora o DP lança em DP › Colaboradores › Atestados e faltas
// (`Dp2Ausencia`):
//
// - **atestado**: período (um dia ou mais), CID e arquivo opcionais. Conta como
//   ausência e não desconta (os primeiros 15 dias são do empregador; o que
//   passar disso é afastamento, o S-2230 de DP › eSocial);
// - **falta**: um dia, justificada/abonada ou não, com o motivo. A abonada
//   conta como ausência e não desconta; a injustificada não conta como
//   ausência (quebra a sequência da Academia) e vira 1 dia na rubrica de
//   faltas da competência do mês (`Dp2Evento`, origem "AUSENCIA"). O DSR da
//   falta continua com o DP (quantos descansos a pessoa perdeu depende da
//   semana), lançado à mão na competência.

import { diasNoMes } from "@/lib/datas/calendario";

export type TipoDaAusenciaDoDp = "ATESTADO" | "FALTA";

/** A origem do lançamento na competência que veio de uma falta injustificada. */
export const ORIGEM_DA_AUSENCIA = "AUSENCIA";

/**
 * Teto do arquivo do atestado: vai junto do formulário (Server Action), que
 * aceita até 10 MB no total (next.config.ts, `bodySizeLimit`).
 */
export const TETO_DO_ARQUIVO_DO_ATESTADO_MB = 8;

/** Teto do atestado lançado de uma vez: passou disso, é afastamento (S-2230). */
export const MAXIMO_DE_DIAS_DO_ATESTADO = 60;

export type AusenciaLida = {
  tipo: TipoDaAusenciaDoDp;
  inicio: string;
  fim: string;
  abonada: boolean;
  cid: string | null;
  motivo: string | null;
};

const ehData = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** Dias corridos de `inicio` a `fim`, os dois incluídos. */
export function diasDoPeriodo(inicio: string, fim: string): number {
  return Math.round((Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / 86_400_000) + 1;
}

/** CID-10: uma letra, dois dígitos e, se vier, o ponto e mais um ou dois (J11, J11.1, M54.5). */
export function lerCid(texto: string): string | null | false {
  const t = texto.trim().toUpperCase().replace(/\s+/g, "");
  if (!t) return null;
  return /^[A-Z]\d{2}(\.?\d{1,2})?$/.test(t) ? t : false;
}

/** O que veio do formulário, conferido. */
export function lerAusencia(e: { tipo: string; inicio: string; fim: string; abonada: boolean; cid: string; motivo: string }): { ok: true; ausencia: AusenciaLida } | { ok: false; erro: string } {
  const tipo = e.tipo === "ATESTADO" ? "ATESTADO" : e.tipo === "FALTA" ? "FALTA" : null;
  if (!tipo) return { ok: false, erro: "Escolha atestado ou falta." };
  if (!ehData(e.inicio)) return { ok: false, erro: tipo === "FALTA" ? "Informe o dia da falta." : "Informe o primeiro dia do atestado." };
  const motivo = e.motivo.trim().slice(0, 300) || null;
  if (tipo === "FALTA") {
    if (!motivo) return { ok: false, erro: "Informe o motivo da falta: ele fica na ficha e explica o abono (ou o desconto)." };
    return { ok: true, ausencia: { tipo, inicio: e.inicio, fim: e.inicio, abonada: e.abonada, cid: null, motivo } };
  }
  const fim = e.fim.trim() ? e.fim : e.inicio;
  if (!ehData(fim)) return { ok: false, erro: "Informe o último dia do atestado (ou deixe em branco para um dia só)." };
  if (fim < e.inicio) return { ok: false, erro: "O último dia do atestado vem antes do primeiro." };
  if (diasDoPeriodo(e.inicio, fim) > MAXIMO_DE_DIAS_DO_ATESTADO) {
    return { ok: false, erro: `O atestado passa de ${MAXIMO_DE_DIAS_DO_ATESTADO} dias: lance o afastamento em DP › eSocial (S-2230).` };
  }
  const cid = lerCid(e.cid);
  if (cid === false) return { ok: false, erro: "O CID tem uma letra e dois números, com o ponto e o detalhe se vier (J11 ou M54.5)." };
  return { ok: true, ausencia: { tipo, inicio: e.inicio, fim, abonada: true, cid, motivo } };
}

/** Se a ausência conta como ausência (Academia, Meu dia): o atestado e a falta abonada; a injustificada não. */
export function contaComoAusencia(a: { tipo: string; abonada: boolean }): boolean {
  return a.tipo === "ATESTADO" || (a.tipo === "FALTA" && a.abonada);
}

/** Se a falta desconta na folha: só a injustificada. */
export function descontaNaFolha(a: { tipo: string; abonada: boolean }): boolean {
  return a.tipo === "FALTA" && !a.abonada;
}

/** O período "AAAA-MM-DD" da ausência que conta, ou null (falta injustificada, registro torto). */
export function periodoDaAusenciaDoDp(a: { tipo: string; abonada: boolean; inicio: Date; fim: Date }): { inicio: string; fim: string } | null {
  if (!contaComoAusencia(a)) return null;
  const inicio = a.inicio.toISOString().slice(0, 10);
  const fim = a.fim.toISOString().slice(0, 10);
  return { inicio, fim: fim >= inicio ? fim : inicio };
}

/** O mês da competência em que a falta desconta. */
export function mesDaFalta(dia: Date): { ano: number; mes: number } {
  return { ano: dia.getUTCFullYear(), mes: dia.getUTCMonth() + 1 };
}

const br = (iso: string) => iso.split("-").reverse().join("/");

/** Como a ausência se lê na lista: "Atestado · 3 dias", "Falta abonada", "Falta injustificada". */
export function rotuloDaAusencia(a: { tipo: string; abonada: boolean; inicio: string; fim: string }): string {
  if (a.tipo === "ATESTADO") {
    const n = diasDoPeriodo(a.inicio, a.fim);
    return n === 1 ? "Atestado · 1 dia" : `Atestado · ${n} dias`;
  }
  return a.abonada ? "Falta abonada" : "Falta injustificada";
}

/** "08/12/2026" ou "08/12/2026 a 10/12/2026". */
export function periodoPorExtensoDaAusencia(inicio: string, fim: string): string {
  return inicio === fim ? br(inicio) : `${br(inicio)} a ${br(fim)}`;
}

/** O período padrão da lista: o mês de hoje. */
export function periodoPadraoDaLista(hoje: string): { de: string; ate: string } {
  const ano = Number(hoje.slice(0, 4));
  const mes = Number(hoje.slice(5, 7));
  return { de: `${hoje.slice(0, 7)}-01`, ate: `${hoje.slice(0, 7)}-${String(diasNoMes(ano, mes)).padStart(2, "0")}` };
}
