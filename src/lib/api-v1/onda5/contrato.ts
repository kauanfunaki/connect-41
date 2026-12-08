import { z } from "zod";
import { consultaDaPaginacao } from "../paginacao";
import { saidaDaTarefa } from "../onda2/contrato";

// O contrato da leitura da fase 5 (08/12/2026, FUN-1220): tarefas, pendências ao
// cliente, guias e os colaboradores do DP. Os parâmetros de cada lista e o
// formato do que sai; a rota confere a consulta com estes esquemas e o OpenAPI
// é gerado deles. Puro, sem banco.

const empresa = z.string().max(64).optional().describe("O id da empresa (de /api/v1/empresas).");
const data = z.string().nullable().describe("AAAA-MM-DD.");

// ── Tarefas ────────────────────────────────────────────────────────────────

export const TIPOS_DE_COLUNA = ["NOT_STARTED", "IN_PROGRESS", "PENDING", "DONE"] as const;

export const consultaDeTarefas = {
  ...consultaDaPaginacao,
  lista: z.string().max(64).optional().describe("O id da lista (quadro)."),
  empresa,
  situacao: z.enum(TIPOS_DE_COLUNA).optional().describe("O tipo da coluna: NOT_STARTED, IN_PROGRESS, PENDING ou DONE."),
};

export const saidaDaTarefaLida = saidaDaTarefa.extend({
  priority: z.number().describe("0 = sem prioridade; quanto maior, mais urgente."),
  startDate: data, dueDate: data,
  parentItemId: z.string().nullable().describe("A tarefa mãe, quando é subtarefa."),
  companyId: z.string().nullable().describe("A empresa da tarefa, quando há."),
  createdAt: z.string(),
});
export const saidaDaTarefaDetalhada = saidaDaTarefaLida.extend({ description: z.string().nullable() });

// ── Pendências ao cliente ──────────────────────────────────────────────────

export const SITUACOES_DA_PENDENCIA = ["ABERTA", "RESPONDIDA", "RESOLVIDA", "CANCELADA"] as const;
export const TIPOS_DE_PENDENCIA = ["DOCUMENTO", "INFORMACAO", "CONFIRMACAO"] as const;

export const consultaDePendencias = {
  ...consultaDaPaginacao,
  empresa,
  situacao: z.enum(SITUACOES_DA_PENDENCIA).optional().describe("ABERTA, RESPONDIDA, RESOLVIDA ou CANCELADA."),
  tipo: z.enum(TIPOS_DE_PENDENCIA).optional().describe("DOCUMENTO, INFORMACAO ou CONFIRMACAO."),
};

export const saidaDaPendencia = z.object({
  id: z.string(), number: z.number().describe("O número no escritório (PEN-12)."), shortId: z.string(), companyId: z.string(),
  kind: z.enum(TIPOS_DE_PENDENCIA), title: z.string(), status: z.enum(SITUACOES_DA_PENDENCIA), dueDate: data,
  sector: z.string().nullable(), createdAt: z.string(), updatedAt: z.string(), resolvedAt: z.string().nullable(),
});
export const saidaDaPendenciaDetalhada = saidaDaPendencia.extend({ description: z.string().nullable() });

// ── Guias ──────────────────────────────────────────────────────────────────

export const consultaDeGuias = {
  ...consultaDaPaginacao,
  empresa,
  competencia: z.string().regex(/^\d{4}-\d{2}$/, "Use AAAA-MM.").optional().describe("A competência, AAAA-MM."),
  tipo: z.string().max(20).optional().describe("DAS, DAS_MEI, DCTFWEB, DARF ou PARCELA."),
  situacao: z.enum(["aberta", "paga"]).optional().describe("aberta (sem pagamento registrado) ou paga."),
};

export const saidaDaGuia = z.object({
  id: z.string(), companyId: z.string(), type: z.string(), description: z.string(),
  competence: z.string().nullable().describe("AAAA-MM."), dueDate: data, validUntil: data,
  amount: z.string().nullable().describe("Em reais, com ponto decimal."), documentNumber: z.string().nullable(),
  barcode: z.string().nullable().describe("A linha digitável."), origin: z.string(), paidAt: z.string().nullable(),
  fileId: z.string().nullable().describe("O PDF nos Arquivos: baixe em /api/v1/arquivos/{id}/conteudo."),
  createdAt: z.string(), updatedAt: z.string(),
});

// ── DP: os colaboradores ───────────────────────────────────────────────────

export const consultaDeColaboradores = { ...consultaDaPaginacao, empresa };

export const saidaDoColaborador = z.object({
  id: z.string().describe("O id do vínculo no DP."), personId: z.string(), companyId: z.string(), name: z.string(),
  cpf: z.string().nullable().describe("Mascarado (***.456.789-**) sem o escopo dados-pessoais:ler; inteiro, só os dígitos, com ele."),
  birthDate: z.string().nullable().describe("Só com o escopo dados-pessoais:ler."),
  registration: z.string().nullable().describe("A matrícula do eSocial."), category: z.string().describe("A categoria do eSocial (101, 103…)."),
  role: z.object({ id: z.string(), name: z.string(), cbo: z.string() }).nullable().describe("A função."),
  admissionDate: data, department: z.string().nullable(), apprentice: z.boolean(),
  createdAt: z.string(), updatedAt: z.string().describe("Quando o vínculo mudou: é a ordem da lista e do cursor."),
  dismissalDate: data.describe("AAAA-MM-DD: o desligamento gravado pela rescisão; nulo, não desligado."),
  employmentStatus: z
    .enum(["ADMISSAO_EM_ANDAMENTO", "ATIVO", "EM_FERIAS", "AFASTADO", "DESLIGADO"])
    .describe("A situação no dia da consulta: as férias em gozo e o afastamento (S-2230) aberto vêm do DP."),
  personUpdatedAt: z.string().describe("Quando a pessoa mudou (nome, desligamento). O `updated_since` olha este e o `updatedAt`."),
});
