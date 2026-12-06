"use server";

// As gravações das Questões fiscais e da procedência das regras (05/12/2026,
// MIG-1056). Ficam no Connect, não no motor: não pedem o token de escrita.
//
// Cada ação: entrada validada; o módulo da tela em `agir` (o setor que opera o
// Fiscal neste escritório); o escritório em toda consulta; a raiz no alcance
// da equipe (o mesmo das telas do motor) e o estabelecimento dentro da raiz.
// Quem pergunta, responde e anota é o usuário da sessão, nunca um campo.

import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { getPrisma } from "@/lib/prisma";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";
import { abrirMotor } from "@/lib/fiscal/motor/servidor";
import { soDigitos } from "@/lib/fiscal/motor/estabelecimentos";
import { CAMINHO_DAS_QUESTOES, MODULO_DAS_QUESTOES, lerValorDaQuestao, novaQuestaoSchema, reabrirSchema, respostaSchema } from "@/lib/fiscal/sped/questoes";
import { CAMINHO_DAS_REGRAS, ehChaveDeRegra } from "@/lib/fiscal/sped/regras";
import { CAMINHO_DO_PROGRESSO } from "@/lib/fiscal/sped/progresso";

export type ResultadoDaQuestao = { ok: true; mensagem: string } | { ok: false; mensagem: string; campos?: Record<string, string> };

const ENTREGA = "/sped-fiscal/motor/entregas";
const SEM_TABELA = "As questões fiscais ainda não estão disponíveis neste banco: falta aplicar a migration.";

const recusa = (mensagem: string, campos?: Record<string, string>): ResultadoDaQuestao => ({ ok: false, mensagem, ...(campos ? { campos } : {}) });

function camposDoErro(e: z.ZodError): Record<string, string> {
  const campos: Record<string, string> = {};
  for (const i of e.issues) { const k = String(i.path[0] ?? "geral"); campos[k] ??= i.message; }
  return campos;
}

async function preparar(modulo: string) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return null;
  if (!(await podeNoModulo(ctx, modulo, "agir"))) return null;
  return ctx;
}

/** A raiz entre as que o escritório consulta: o alcance da equipe, o mesmo das telas do motor. */
async function raizNoAlcance(tenantId: string, raiz: string): Promise<boolean> {
  const motor = await abrirMotor(tenantId);
  return !!motor && motor.raizes.includes(raiz);
}

function releituras() {
  revalidatePath(CAMINHO_DAS_QUESTOES);
  revalidatePath(CAMINHO_DO_PROGRESSO);
  revalidatePath(ENTREGA);
}

export async function criarQuestaoFiscal(entrada: unknown): Promise<ResultadoDaQuestao> {
  const e = novaQuestaoSchema.safeParse(entrada);
  if (!e.success) return recusa("Confira os campos destacados.", camposDoErro(e.error));
  const valor = lerValorDaQuestao(e.data.valor);
  if (valor === undefined) return recusa("Confira os campos destacados.", { valor: "Valor inválido: use 1.234,56." });
  const ctx = await preparar(MODULO_DAS_QUESTOES);
  if (!ctx) return recusa("Seu perfil não permite registrar questões fiscais.");
  const { raiz } = e.data;
  // 404 e não 403: raiz de fora não confirma que existe.
  if (!(await raizNoAlcance(ctx.tenantId, raiz))) return recusa("Empresa não encontrada.");
  const companyId = e.data.companyId || null;
  if (companyId) {
    const empresa = await getPrisma().company.findFirst({ where: { id: companyId, tenantId: ctx.tenantId }, select: { cnpj: true } });
    if (!empresa || !soDigitos(empresa.cnpj).startsWith(raiz)) return recusa("Estabelecimento fora das empresas que você acessa.");
  }
  try {
    const q = await getPrisma().spedFiscalQuestion.create({ data: {
      tenantId: ctx.tenantId, raiz, companyId, competence: e.data.competencia || null,
      question: e.data.pergunta, context: e.data.contexto || null, amount: valor, blocksDelivery: e.data.bloqueia,
      askedById: ctx.userId,
    }, select: { id: true } });
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "fiscal.sped.questao.criada", entityType: "SpedFiscalQuestion", entityId: q.id,
      metadata: { nome: e.data.pergunta.slice(0, 80), raiz, competencia: e.data.competencia ?? null, bloqueia: e.data.bloqueia } });
    releituras();
    return { ok: true, mensagem: "Questão registrada." };
  } catch (err) {
    if (isPrismaMissingTableError(err)) return recusa(SEM_TABELA);
    throw err;
  }
}

/** A questão do escritório, com a raiz no alcance; senão, nula. */
async function questaoDoEscritorio(tenantId: string, id: string) {
  const q = await getPrisma().spedFiscalQuestion.findFirst({ where: { id, tenantId }, select: { id: true, raiz: true, status: true, question: true } });
  if (!q || !(await raizNoAlcance(tenantId, q.raiz))) return null;
  return q;
}

export async function responderQuestaoFiscal(entrada: unknown): Promise<ResultadoDaQuestao> {
  const e = respostaSchema.safeParse(entrada);
  if (!e.success) return recusa("Confira os campos destacados.", camposDoErro(e.error));
  const ctx = await preparar(MODULO_DAS_QUESTOES);
  if (!ctx) return recusa("Seu perfil não permite responder questões fiscais.");
  try {
    const q = await questaoDoEscritorio(ctx.tenantId, e.data.id);
    if (!q) return recusa("Questão não encontrada.");
    if (q.status === "respondida") return recusa("A questão já está respondida. Reabra antes de responder de novo.");
    await getPrisma().spedFiscalQuestion.updateMany({ where: { id: q.id, tenantId: ctx.tenantId },
      data: { status: "respondida", answer: e.data.resposta, answeredById: ctx.userId, answeredAt: new Date() } });
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "fiscal.sped.questao.respondida", entityType: "SpedFiscalQuestion", entityId: q.id,
      metadata: { nome: q.question.slice(0, 80), raiz: q.raiz } });
    releituras();
    return { ok: true, mensagem: "Resposta registrada." };
  } catch (err) {
    if (isPrismaMissingTableError(err)) return recusa(SEM_TABELA);
    throw err;
  }
}

/** Volta a questão para aberta. A resposta anterior fica guardada: quem reabre diz que ela não bastou. */
export async function reabrirQuestaoFiscal(entrada: unknown): Promise<ResultadoDaQuestao> {
  const e = reabrirSchema.safeParse(entrada);
  if (!e.success) return recusa("Pedido inválido.");
  const ctx = await preparar(MODULO_DAS_QUESTOES);
  if (!ctx) return recusa("Seu perfil não permite reabrir questões fiscais.");
  try {
    const q = await questaoDoEscritorio(ctx.tenantId, e.data.id);
    if (!q) return recusa("Questão não encontrada.");
    if (q.status !== "respondida") return recusa("A questão já está aberta.");
    await getPrisma().spedFiscalQuestion.updateMany({ where: { id: q.id, tenantId: ctx.tenantId }, data: { status: "aberta" } });
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "fiscal.sped.questao.reaberta", entityType: "SpedFiscalQuestion", entityId: q.id,
      metadata: { nome: q.question.slice(0, 80), raiz: q.raiz } });
    releituras();
    return { ok: true, mensagem: "Questão reaberta." };
  } catch (err) {
    if (isPrismaMissingTableError(err)) return recusa(SEM_TABELA);
    throw err;
  }
}

// ─── Procedência das regras (aba Regras) ─────────────────────────────────────

const MODULO_DAS_REGRAS = "fiscal_configuracoes";

/**
 * Grava (ou, com a fonte em branco, tira) a procedência de uma regra do
 * escritório. Só a anotação: o que a regra faz continua no de-para e no
 * desempate da escrituração.
 */
export async function anotarProcedenciaDaRegra(entrada: unknown): Promise<ResultadoDaQuestao> {
  const bruto = (entrada ?? {}) as { chave?: unknown; fonte?: unknown; observacao?: unknown };
  const chave = typeof bruto.chave === "string" ? bruto.chave : "";
  const fonte = typeof bruto.fonte === "string" ? bruto.fonte.trim() : "";
  const observacao = typeof bruto.observacao === "string" ? bruto.observacao.trim() : "";
  if (!chave || chave.length > 160 || !ehChaveDeRegra(chave)) return recusa("Regra não encontrada.");
  if (fonte.length > 2000) return recusa("Confira os campos destacados.", { fonte: "A procedência vai até 2.000 caracteres." });
  if (observacao.length > 500) return recusa("Confira os campos destacados.", { observacao: "A observação vai até 500 caracteres." });
  const ctx = await preparar(MODULO_DAS_REGRAS);
  if (!ctx) return recusa("Seu perfil não permite anotar a procedência das regras.");
  try {
    const db = getPrisma();
    if (!fonte) {
      const { count } = await db.spedFiscalRuleSource.deleteMany({ where: { tenantId: ctx.tenantId, ruleKey: chave } });
      if (count) await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "fiscal.sped.procedencia.removida", entityType: "SpedFiscalRuleSource", entityId: chave, metadata: { nome: chave } });
      revalidatePath(CAMINHO_DAS_REGRAS);
      return { ok: true, mensagem: "Procedência removida: a regra volta a aparecer sem procedência." };
    }
    await db.spedFiscalRuleSource.upsert({
      where: { tenantId_ruleKey: { tenantId: ctx.tenantId, ruleKey: chave } },
      create: { tenantId: ctx.tenantId, ruleKey: chave, source: fonte, note: observacao || null, updatedById: ctx.userId },
      update: { source: fonte, note: observacao || null, updatedById: ctx.userId },
    });
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "fiscal.sped.procedencia.anotada", entityType: "SpedFiscalRuleSource", entityId: chave, metadata: { nome: chave } });
    revalidatePath(CAMINHO_DAS_REGRAS);
    return { ok: true, mensagem: "Procedência anotada." };
  } catch (err) {
    if (isPrismaMissingTableError(err)) return recusa("A procedência das regras ainda não está disponível neste banco: falta aplicar a migration.");
    throw err;
  }
}
