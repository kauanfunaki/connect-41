// O lote do ano (03/11/2026): porte do passo 7 do painel contábil do motor
// (`contabil.py`, `lote_zip`). Os doze meses de uma empresa num ZIP, com um
// arquivo da Domínio por mês e por passo que gera lançamento e um resumo do
// que saiu, do que ficou pendente e do que não tinha nada. Puro: quem chama
// traz as linhas de cada mês.
//
// O que muda do motor: lá o lote levava só as entradas; aqui leva também os
// pagamentos sem nota e as saídas.

import type { LinhaDaDominio } from "@/lib/financeiro/dominio/planilha";

export type PassoDoLote = "nfe" | "cte" | "nfse" | "saidas" | "pagamentos";
export const ROTULO_DO_PASSO: Record<PassoDoLote, string> = {
  nfe: "Entradas NF-e", cte: "Entradas CT-e", nfse: "Entradas NFS-e", saidas: "Saídas", pagamentos: "Pagamentos sem nota",
};

/**
 * O que um passo deu num mês: as linhas, as pendências que ficaram de fora, ou
 * o erro. `retida`: o motivo de o arquivo ficar fora do ZIP (as entradas do
 * mês que pode duplicar na Domínio, MIG-1085).
 */
export type ResultadoDoPasso = { passo: PassoDoLote; linhas: LinhaDaDominio[]; pendencias: number; erro?: string; retida?: string };
export type MesDoLote = { competencia: string; passos: ResultadoDoPasso[] };

/** As doze competências de um ano, "AAAA-01" a "AAAA-12". */
export function competenciasDoAno(ano: number): string[] {
  return Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`);
}

/** O nome do arquivo de um passo no mês: o mesmo da exportação avulsa, para o Contábil reconhecer. */
export function nomeNoLote(passo: PassoDoLote, cnpj: string, competencia: string, formato: "xlsx" | "txt"): string {
  return `${competencia}/lancamentos_${passo}_${cnpj || "empresa"}_${competencia}.${formato}`;
}

export function situacaoDoPasso(r: ResultadoDoPasso): string {
  if (r.erro) return "ERRO";
  if (r.retida && r.linhas.length) return "fora do ZIP";
  if (!r.linhas.length) return r.pendencias ? "só pendências" : "sem lançamentos";
  return r.pendencias ? "gerado com pendências" : "gerado";
}

/** O resumo do lote, em CSV com ";" como os do motor: uma linha por mês e por passo. */
export function resumoDoLote(meses: readonly MesDoLote[]): string {
  const linhas = ["competencia;passo;situacao;lancamentos;pendencias;detalhe"];
  for (const m of meses) for (const r of m.passos) {
    const detalhe = (r.erro ?? (r.linhas.length ? r.retida : "") ?? "").replace(/[;\r\n]/g, " ");
    linhas.push([m.competencia, ROTULO_DO_PASSO[r.passo], situacaoDoPasso(r), r.linhas.length, r.pendencias, detalhe].join(";"));
  }
  return linhas.join("\r\n") + "\r\n";
}

// ─── "O ano" (passo 7, 18/12/2026, MIG-1085, desenho B) ─────────────────────

/** Um mês da tabela "O ano": o que entrou, o que a Domínio tem, o que sobe e se pode ir no ZIP. */
export type MesDoAno = {
  competencia: string;
  /** "futuro": não começou; não é calculado. */
  estado: "futuro" | "aberto" | "fechado";
  entradas: number;
  jaNaDominio: number;
  vaoSubir: number;
  naoSobem: number;
  fornecedoresSemRegra: number;
  semNota: number | null;
  diasDeSaida: number | null;
  conferivel: boolean;
  erro?: string;
};

export type SituacaoDoMes = { tom: "sucesso" | "atencao" | "perigo" | "neutro"; frase: string; foraDoZip: boolean };

/**
 * A situação do mês na tabela. As entradas do mês que pode duplicar (sem o SPED
 * da Domínio e sem o relatório de entradas, com "sobe também" desligado) ficam
 * fora do ZIP do ano; o mês ainda pode ser baixado sozinho, de propósito.
 */
export function situacaoDoMes(m: MesDoAno): SituacaoDoMes {
  if (m.estado === "futuro") return { tom: "neutro", frase: "mês por vir", foraDoZip: false };
  if (m.erro) return { tom: "perigo", frase: m.erro, foraDoZip: false };
  if (!m.conferivel && m.vaoSubir > 0) return { tom: "perigo", frase: "sem o SPED da Domínio — pode duplicar", foraDoZip: true };
  if (m.estado === "aberto") return { tom: "neutro", frase: "mês aberto", foraDoZip: false };
  if (m.fornecedoresSemRegra > 0) return { tom: "atencao", frase: `${m.fornecedoresSemRegra} fornecedor${m.fornecedoresSemRegra === 1 ? "" : "es"} sem regra`, foraDoZip: false };
  if (!m.vaoSubir && !m.semNota && !m.diasDeSaida) return { tom: "neutro", frase: "sem lançamentos", foraDoZip: false };
  return { tom: "sucesso", frase: "pode baixar", foraDoZip: false };
}

/** O estado da competência em relação ao mês de hoje ("AAAA-MM"). */
export function estadoDaCompetencia(competencia: string, mesDeHoje: string): MesDoAno["estado"] {
  return competencia > mesDeHoje ? "futuro" : competencia === mesDeHoje ? "aberto" : "fechado";
}

export const MOTIVO_DA_RETENCAO = "sem o SPED nem o relatório de entradas da Domínio: pode duplicar; baixe o mês sozinho se for mesmo para subir";
