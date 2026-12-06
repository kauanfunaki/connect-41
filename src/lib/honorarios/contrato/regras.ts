// O contrato do honorário (06/12/2026, MEL-1149, alternativa A do ponto 19):
// o honorário passa a ser cadastro do Connect, com data-base, índice,
// vencimento, 13º, serviços e o histórico do valor.
//
// Arquivo puro: serve ao servidor, à carga e às telas. As datas de vigência
// são de calendário ("AAAA-MM-DD"), como o `@db.Date` do banco.

import { z } from "zod";

// ── Índice, serviços e motivo ──────────────────────────────────────

export const INDICES = ["IPCA", "IGPM", "INPC", "NENHUM"] as const;
export type IndiceDoReajuste = (typeof INDICES)[number];

export const ROTULO_INDICE: Record<IndiceDoReajuste, string> = {
  IPCA: "IPCA",
  IGPM: "IGP-M",
  INPC: "INPC",
  NENHUM: "Sem reajuste",
};

/** Os serviços que o contrato pode incluir. O código é o que fica gravado. */
export const SERVICOS_DO_CONTRATO = ["contabil", "fiscal", "dp", "societario", "bpo", "irpf"] as const;
export type ServicoDoContrato = (typeof SERVICOS_DO_CONTRATO)[number];

export const ROTULO_SERVICO: Record<ServicoDoContrato, string> = {
  contabil: "Contábil",
  fiscal: "Fiscal",
  dp: "Departamento pessoal",
  societario: "Societário",
  bpo: "BPO financeiro",
  irpf: "IRPF dos sócios",
};

export const MOTIVOS_DA_VIGENCIA = ["contrato", "aditivo", "reajuste", "correcao", "carga"] as const;
export type MotivoDaVigencia = (typeof MOTIVOS_DA_VIGENCIA)[number];

export const ROTULO_MOTIVO: Record<MotivoDaVigencia, string> = {
  contrato: "Contrato",
  aditivo: "Aditivo",
  reajuste: "Reajuste",
  correcao: "Correção",
  carga: "Valor conferido na auditoria",
};

/** Os motivos que a pessoa escolhe ao registrar um valor (reajuste e carga têm caminho próprio). */
export const MOTIVOS_A_MAO: MotivoDaVigencia[] = ["contrato", "aditivo", "correcao"];

export const MESES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
] as const;

export const nomeDoMes = (mes: number) => MESES[mes - 1] ?? "—";

// ── Entrada ────────────────────────────────────────────────────────

const dataDeCalendario = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.").refine((s) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}, "Data inválida.");

const textoOpcional = (max: number) =>
  z.string().trim().max(max).nullable().transform((s) => (s ? s : null));

export const contratoSchema = z.object({
  companyId: z.string().uuid(),
  mesDataBase: z.number().int().min(1).max(12),
  indice: z.enum(INDICES),
  diaVencimento: z.number().int().min(1).max(31).nullable(),
  decimoTerceiro: z.boolean(),
  servicos: z.array(z.enum(SERVICOS_DO_CONTRATO)).max(SERVICOS_DO_CONTRATO.length).transform((l) => [...new Set(l)]),
  funcionariosInclusos: z.number().int().min(0).max(10_000).nullable(),
  adicionalFuncionario: z.number().nonnegative().max(1_000_000).nullable(),
  inicioEm: dataDeCalendario.nullable(),
  observacao: textoOpcional(500),
});
export type ContratoDoHonorario = z.infer<typeof contratoSchema>;

export const vigenciaSchema = z.object({
  companyId: z.string().uuid(),
  valor: z.number().positive().max(1_000_000),
  desde: dataDeCalendario,
  motivo: z.enum(MOTIVOS_DA_VIGENCIA),
  documento: textoOpcional(1000),
  observacao: textoOpcional(300),
});
export type EntradaDaVigencia = z.infer<typeof vigenciaSchema>;

/** Lista de serviços gravada (JSON) → só os códigos conhecidos, sem repetir. */
export function lerServicos(json: unknown): ServicoDoContrato[] {
  if (!Array.isArray(json)) return [];
  const conhecidos = new Set<string>(SERVICOS_DO_CONTRATO);
  return [...new Set(json.filter((s): s is ServicoDoContrato => typeof s === "string" && conhecidos.has(s)))];
}

// ── Vigência ───────────────────────────────────────────────────────

export type Vigencia = {
  id: string;
  valor: number;
  /** "AAAA-MM-DD" */
  desde: string;
  motivo: MotivoDaVigencia;
  indice: IndiceDoReajuste | null;
  percentual: number | null;
  documento: string | null;
  observacao: string | null;
  registradoPor: string;
  registradoEm: Date;
};

/** "AAAA-MM-DD" de hoje no horário de Brasília. */
export function hojeEmBrasilia(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

/**
 * O valor que vale em `hoje` (a vigência mais recente que já começou) e o
 * próximo, já gravado para depois (o reajuste registrado antes da data-base).
 * `historico` vem da mais nova para a mais antiga.
 */
export function valorVigente(vigencias: Vigencia[], hoje: string): {
  atual: Vigencia | null;
  proxima: Vigencia | null;
  historico: Vigencia[];
} {
  const historico = [...vigencias].sort((a, b) => b.desde.localeCompare(a.desde));
  const atual = historico.find((v) => v.desde <= hoje) ?? null;
  const futuras = historico.filter((v) => v.desde > hoje);
  return { atual, proxima: futuras[futuras.length - 1] ?? null, historico };
}

/** Arredonda para centavos (meio para cima), sem o erro do ponto flutuante. */
export function centavos(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

// ── Carga a partir da auditoria ────────────────────────────────────

/** O que a carga precisa de cada linha da tela Honorários. */
export type LinhaParaCarga = {
  companyId: string;
  situacao: string;
  valor: number | null;
  fonte: "contrato" | "manual" | "documento" | null;
  /** Data do documento do valor ("AAAA-MM-DD"), se lida. */
  dataDoDocumento: string | null;
  caminhoDoDocumento: string | null;
  /** Data em que o valor foi informado à mão. */
  informadoEm: Date | null;
  comparacao: string;
};

export type MotivoForaDaCarga = "ja_tem_contrato" | "sem_valor" | "pede_acao" | "distrato" | "diferente_do_acessorias" | "nao_conferido";

export type PlanoDaCarga =
  | { entra: true; companyId: string; mesDataBase: number; desde: string; valor: number; documento: string | null; observacao: string }
  | { entra: false; companyId: string; motivo: MotivoForaDaCarga };

/**
 * Decide se a empresa entra na carga dos contratos e com o quê.
 *
 * Entra o valor que a auditoria já dá por conferido: situação Lido ou
 * Informado, igual ao do Acessórias. Com `incluirDiferentes`, entram também os
 * que diferem do Acessórias ou não foram conferidos (o valor do Connect passa a
 * valer). Quem pede ação, está em distrato ou já tem contrato fica de fora.
 *
 * A data-base sai do mês do documento do valor (ou da data em que foi
 * informado); o índice começa IPCA, e o vencimento fica em branco — os dois
 * para conferir na tela.
 */
export function planejarCarga(l: LinhaParaCarga, opcoes: { jaTemContrato: boolean; incluirDiferentes: boolean; hoje: string }): PlanoDaCarga {
  const fora = (motivo: MotivoForaDaCarga): PlanoDaCarga => ({ entra: false, companyId: l.companyId, motivo });
  if (opcoes.jaTemContrato) return fora("ja_tem_contrato");
  if (l.situacao === "DISTRATO") return fora("distrato");
  if (l.situacao !== "LIDO" && l.situacao !== "MANUAL") return fora("pede_acao");
  if (l.valor === null || l.valor <= 0) return fora("sem_valor");
  if (!opcoes.incluirDiferentes) {
    if (l.comparacao === "DIFERENTE" || l.comparacao === "NAO_ENCONTRADA") return fora("diferente_do_acessorias");
    if (l.comparacao !== "IGUAL") return fora("nao_conferido");
  }

  const doDocumento = l.fonte === "documento" ? l.dataDoDocumento : null;
  const desde = doDocumento ?? (l.informadoEm ? hojeEmBrasilia(l.informadoEm) : opcoes.hoje);
  return {
    entra: true,
    companyId: l.companyId,
    mesDataBase: Number(desde.slice(5, 7)),
    desde,
    valor: centavos(l.valor),
    documento: l.fonte === "documento" ? l.caminhoDoDocumento : null,
    observacao: "Carga do valor da auditoria: confira a data-base, o índice e o vencimento.",
  };
}
