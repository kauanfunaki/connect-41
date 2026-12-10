// Os Relatórios de pessoas da Gestão (09/12/2026, MEL-1280, D-IRH-1 escolha A):
// Férias · Treinamentos · Pendências · Distorções numa tela só, com abas. Aqui
// mora o que a tela e a exportação dividem — o recorte (busca e situação), as
// situações de cada relatório e as colunas da planilha. Puro, sem banco: as
// linhas vêm de `src/lib/relatoriosRH.ts`.

import type { DistorcaoRow, FeriasRow, FeriasSituacao, PendenciaRow, TreinamentoRow } from "@/lib/relatoriosRH";
import type { CelulaDaTabela, ColunaDaTabela } from "@/lib/planilha/tabelaDoExcel";
import type { SituacaoDoPrazo } from "@/components/shared/PrazoDaLinha";
import { normalizar } from "@/lib/buscaDeTelas";
import { PRAZOS_DA_PARTICIPACAO, filtrarParticipacoes } from "./participacoes";

export const RELATORIOS_DE_PESSOAS = ["ferias", "treinamentos", "pendencias", "distorcoes"] as const;
export type RelatorioDePessoas = (typeof RELATORIOS_DE_PESSOAS)[number];

export const NOME_DO_RELATORIO: Record<RelatorioDePessoas, string> = {
  ferias: "Férias",
  treinamentos: "Treinamentos",
  pendencias: "Pendências",
  distorcoes: "Distorções salariais",
};

export function relatorioPedido(valor: string | string[] | undefined): RelatorioDePessoas {
  const v = Array.isArray(valor) ? (valor[0] ?? "") : (valor ?? "");
  return (RELATORIOS_DE_PESSOAS as readonly string[]).includes(v) ? (v as RelatorioDePessoas) : "ferias";
}

/** Quantos dias antes o prazo vira "perto de vencer" em cada relatório (a janela de cada módulo). */
export const DIAS_DE_ATENCAO = { ferias: 60, pendencias: 30 } as const;

const contem = (texto: string | null | undefined, termo: string) => !termo || normalizar(texto ?? "").includes(termo);

// ─── Férias ──────────────────────────────────────────────────────────────────

export const SITUACOES_DAS_FERIAS: readonly { value: string; label: string; situacao: FeriasSituacao }[] = [
  { value: "vencidas", label: "Vencidas", situacao: "VENCIDA" },
  { value: "a-vencer", label: "A vencer (60 dias)", situacao: "A_VENCER" },
  { value: "programadas", label: "Programadas", situacao: "PROGRAMADA" },
  { value: "em-dia", label: "Em dia", situacao: "EM_DIA" },
];

export function filtrarFerias(linhas: readonly FeriasRow[], r: { busca?: string; situacao?: string }): FeriasRow[] {
  const termo = normalizar(r.busca?.trim() ?? "");
  const situacao = SITUACOES_DAS_FERIAS.find((s) => s.value === r.situacao)?.situacao ?? null;
  return linhas.filter((l) => contem(l.personName, termo) && (!situacao || l.situacao === situacao));
}

/** O prazo do limite para o gozo: vencida em selo, a vencer em 60 dias em selo com os dias, o resto apagado. */
export function prazoDasFerias(l: Pick<FeriasRow, "diasParaVencer">): SituacaoDoPrazo | null {
  if (l.diasParaVencer == null) return null;
  if (l.diasParaVencer < 0) return { tipo: "vencido" };
  if (l.diasParaVencer <= DIAS_DE_ATENCAO.ferias) return { tipo: "perto", dias: l.diasParaVencer };
  return { tipo: "longe" };
}

// ─── Treinamentos ────────────────────────────────────────────────────────────

export { PRAZOS_DA_PARTICIPACAO };
export function filtrarTreinamentos(linhas: readonly TreinamentoRow[], r: { busca?: string; situacao?: string }): TreinamentoRow[] {
  return filtrarParticipacoes(linhas, { busca: r.busca, prazo: r.situacao });
}

// ─── Pendências ──────────────────────────────────────────────────────────────

export const TIPOS_DE_PENDENCIA: readonly { value: string; label: string; tipo: PendenciaRow["tipo"] }[] = [
  { value: "documento-vencido", label: "Documento vencido", tipo: "DOCUMENTO_VENCIDO" },
  { value: "aso", label: "ASO periódico", tipo: "EXAME_PENDENTE" },
  { value: "admissao", label: "Admissão incompleta", tipo: "ADMISSAO_INCOMPLETA" },
  { value: "documento-vencendo", label: "Documento vencendo", tipo: "DOCUMENTO_VENCENDO" },
];
export const NOME_DA_PENDENCIA = Object.fromEntries(TIPOS_DE_PENDENCIA.map((t) => [t.tipo, t.label])) as Record<PendenciaRow["tipo"], string>;

export function filtrarPendencias(linhas: readonly PendenciaRow[], r: { busca?: string; situacao?: string }): PendenciaRow[] {
  const termo = normalizar(r.busca?.trim() ?? "");
  const tipo = TIPOS_DE_PENDENCIA.find((t) => t.value === r.situacao)?.tipo ?? null;
  return linhas.filter((l) => (contem(l.personName, termo) || contem(l.descricao, termo)) && (!tipo || l.tipo === tipo));
}

export function prazoDaPendencia(l: Pick<PendenciaRow, "diasParaVencer">): SituacaoDoPrazo | null {
  if (l.diasParaVencer == null) return null;
  if (l.diasParaVencer < 0) return { tipo: "vencido" };
  if (l.diasParaVencer <= DIAS_DE_ATENCAO.pendencias) return { tipo: "perto", dias: l.diasParaVencer };
  return { tipo: "longe" };
}

// ─── Distorções ──────────────────────────────────────────────────────────────

export const SITUACOES_DAS_DISTORCOES = [
  { value: "abaixo", label: "Abaixo da faixa", tipo: "ABAIXO_FAIXA" },
  { value: "acima", label: "Acima da faixa", tipo: "ACIMA_FAIXA" },
] as const;

export function filtrarDistorcoes(linhas: readonly DistorcaoRow[], r: { busca?: string; situacao?: string }): DistorcaoRow[] {
  const termo = normalizar(r.busca?.trim() ?? "");
  const tipo = SITUACOES_DAS_DISTORCOES.find((s) => s.value === r.situacao)?.tipo ?? null;
  return linhas.filter((l) => (contem(l.personName, termo) || contem(l.cargoName, termo)) && (!tipo || l.tipo === tipo));
}

// ─── Planilha ────────────────────────────────────────────────────────────────

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const NOME_DAS_FERIAS: Record<FeriasSituacao, string> = { VENCIDA: "Vencida", A_VENCER: "A vencer", PROGRAMADA: "Programada", EM_DIA: "Em dia" };
const NA_TURMA: Record<string, string> = { PLANEJADO: "Planejado", CONVOCADO: "Convocado", REALIZADO: "Realizado", AUSENTE: "Ausente", REPROVADO: "Reprovado", CONCLUIDO: "Concluído", VENCIDO: "Vencido" };
const NOME_DO_TREINAMENTO = Object.fromEntries(PRAZOS_DA_PARTICIPACAO.map((p) => [p.situacao, p.label])) as Record<TreinamentoRow["situacao"], string>;

export type TabelaDoRelatorio = { colunas: ColunaDaTabela[]; linhas: CelulaDaTabela[][] };

export function tabelaDasFerias(linhas: readonly FeriasRow[]): TabelaDoRelatorio {
  return {
    colunas: [
      { nome: "Colaborador", tipo: "texto", largura: 32 },
      { nome: "Empresa", tipo: "texto", largura: 32 },
      { nome: "Situação", tipo: "texto" },
      { nome: "Período aquisitivo", tipo: "texto" },
      { nome: "Limite para o gozo", tipo: "data" },
      { nome: "Dias até o limite", tipo: "inteiro" },
      { nome: "Início marcado", tipo: "data" },
    ],
    linhas: linhas.map((l) => [l.personName, l.companyName, NOME_DAS_FERIAS[l.situacao], l.acquisitiveLabel, dia(l.concessiveEnd), l.diasParaVencer, dia(l.startDate)]),
  };
}

export function tabelaDosTreinamentos(linhas: readonly TreinamentoRow[]): TabelaDoRelatorio {
  return {
    colunas: [
      { nome: "Colaborador", tipo: "texto", largura: 32 },
      { nome: "Empresa", tipo: "texto", largura: 32 },
      { nome: "Treinamento", tipo: "texto", largura: 32 },
      { nome: "Turma em", tipo: "data" },
      { nome: "Situação na turma", tipo: "texto" },
      { nome: "Prazo", tipo: "texto" },
      { nome: "Válido até", tipo: "data" },
      { nome: "Dias até vencer", tipo: "inteiro" },
    ],
    linhas: linhas.map((l) => [l.personName, l.companyName, l.trainingName, dia(l.classDate), NA_TURMA[l.status] ?? l.status, NOME_DO_TREINAMENTO[l.situacao], dia(l.validadeAte), l.diasParaVencer]),
  };
}

export function tabelaDasPendencias(linhas: readonly PendenciaRow[]): TabelaDoRelatorio {
  return {
    colunas: [
      { nome: "Colaborador", tipo: "texto", largura: 32 },
      { nome: "Pendência", tipo: "texto" },
      { nome: "Detalhe", tipo: "texto", largura: 40 },
      { nome: "Referência", tipo: "data" },
      { nome: "Dias", tipo: "inteiro" },
    ],
    linhas: linhas.map((l) => [l.personName, NOME_DA_PENDENCIA[l.tipo], l.descricao, dia(l.referencia), l.diasParaVencer]),
  };
}

export function tabelaDasDistorcoes(linhas: readonly DistorcaoRow[]): TabelaDoRelatorio {
  return {
    colunas: [
      { nome: "Colaborador", tipo: "texto", largura: 32 },
      { nome: "Cargo", tipo: "texto", largura: 28 },
      { nome: "Empresa", tipo: "texto", largura: 32 },
      { nome: "Situação", tipo: "texto" },
      { nome: "Salário", tipo: "reais" },
      { nome: "Faixa mínima", tipo: "reais" },
      { nome: "Faixa máxima", tipo: "reais" },
      { nome: "Desvio (%)", tipo: "decimal" },
    ],
    linhas: linhas.map((l) => {
      const centavos = (v: number | null) => (v === null ? null : Math.round(v * 100));
      return [l.personName, l.cargoName, l.companyName, l.tipo === "ABAIXO_FAIXA" ? "Abaixo da faixa" : "Acima da faixa", centavos(l.salary), centavos(l.rangeMin), centavos(l.rangeMax), l.desvioPct];
    }),
  };
}

/**
 * O CSV das tabelas: ";" entre as colunas, BOM para o Excel abrir com acento,
 * data em dd/mm/aaaa e reais com vírgula. Texto que começa com "=", "+", "-"
 * ou "@" ganha um apóstrofo: o Excel não o roda como fórmula.
 */
export function csvDaTabela(t: TabelaDoRelatorio): string {
  const campo = (v: CelulaDaTabela, tipo: ColunaDaTabela["tipo"]): string => {
    if (v === null || v === "") return "";
    let texto: string;
    if (typeof v === "number") texto = tipo === "reais" ? (v / 100).toFixed(2).replace(".", ",") : String(v).replace(".", ",");
    else if (tipo === "data" && v.length >= 10) texto = `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;
    else texto = v;
    if (typeof v === "string" && "=+-@".includes(texto.charAt(0))) texto = `'${texto}`;
    return texto.includes(";") || texto.includes('"') || texto.includes("\n") || texto.includes("\r") ? `"${texto.split('"').join('""')}"` : texto;
  };
  const cabecalho = t.colunas.map((c) => campo(c.nome, "texto")).join(";");
  return "﻿" + [cabecalho, ...t.linhas.map((l) => l.map((v, i) => campo(v, t.colunas[i]?.tipo ?? "texto")).join(";"))].join("\r\n");
}
