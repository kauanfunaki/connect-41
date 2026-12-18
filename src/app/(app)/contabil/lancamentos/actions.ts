"use server";

// As ações do plano único e do razão próprio (18/12/2026, MEL-894 e FUN-893).
// Cada uma confere o módulo "Lançamentos contábeis" no nível `agir` e que a
// empresa é do escritório (empresaContabilVisivel) — 404 de fora, nunca 403.
// Plano, históricos e lançamentos padrão gravam na empresa base (a matriz);
// os lotes, na empresa escolhida.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { canManageSector, podeExcluir, SO_ADMIN_EXCLUI } from "@/lib/auth/papeis";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { empresaContabilVisivel, type EmpresaDoContabil } from "@/lib/contabil/servidor";
import { lerPlanoDeContas } from "@/lib/contabil/plano";
import { linhasDaPlanilha } from "@/lib/contabil/planilhaLida";
import { conferirClassificacao, mascaraValida, MASCARA_PADRAO } from "@/lib/contabil/razao/plano";
import { conferirLote, type ContaParaLancar } from "@/lib/contabil/razao/partidas";
import { dataDoKey, dataKeyDe, importarPlanoDaDominio, saldosAntes, valorDeCentavos } from "@/lib/contabil/razao/servidor";
import { contaSchema, historicoSchema, loteSchema, padraoSchema, referencialSchema, situacaoSchema } from "@/lib/contabil/razao/esquemas";
import { copiaDoReferencial, PLANOS_REFERENCIAIS } from "@/lib/contabil/razao/referencial";
import { competenciaDaData, gruposDeResultado, mesFechadoNoLote, ORIGEM_DO_ZERAMENTO, previaDoZeramento as montarPrevia, type PreviaDoZeramento } from "@/lib/contabil/razao/encerramento";
import { mesesFechados, saldosParaZerar } from "@/lib/contabil/razao/encerramentoServidor";
import { conferirContasDoCmv, ORIGEM_DO_CMV, previaDoCmv as montarPreviaDoCmv, type PreviaDoCmv } from "@/lib/contabil/razao/cmv";
import type { Prisma } from "@/generated/prisma/client";

const MODULO = "contabil_lancamentos";
const CAMINHO = "/contabil/lancamentos";
const LIMITE_DO_PLANO = 5 * 1024 * 1024;

export type ResultadoDoRazao = { ok: true; mensagem: string; id?: string } | { ok: false; erro: string };
const falha = (erro: string): ResultadoDoRazao => ({ ok: false, erro });

type Aberto = { ctx: AuthContext & { userId: string }; empresa: EmpresaDoContabil };
async function abrir(companyId: unknown): Promise<Aberto | ResultadoDoRazao> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return falha("Não autenticado.");
  if (!(await podeNoModulo(ctx, MODULO, "agir"))) return falha("Seu perfil não permite esta ação.");
  const id = z.string().uuid().safeParse(companyId);
  const empresa = id.success ? await empresaContabilVisivel(ctx, id.data) : null;
  if (!empresa) return falha("Empresa não encontrada.");
  return { ctx: ctx as AuthContext & { userId: string }, empresa };
}
const recusou = (a: Aberto | ResultadoDoRazao): a is ResultadoDoRazao => "ok" in a;
const revalidar = () => { revalidatePath(CAMINHO); revalidatePath("/contabil/razao"); };

// ─── Plano de contas (MEL-894) ──────────────────────────────────────────────

/** Carrega o plano exportado da Domínio no plano único (e no do de-para). */
export async function importarPlano(formData: FormData): Promise<ResultadoDoRazao> {
  const a = await abrir(formData.get("empresa"));
  if (recusou(a)) return a;
  const arquivo = formData.get("arquivo");
  if (!(arquivo instanceof File) || !arquivo.size) return falha("Escolha a planilha do plano de contas.");
  if (arquivo.size > LIMITE_DO_PLANO) return falha("A planilha deve ter até 5 MB.");
  if (/\.xls$/i.test(arquivo.name)) return falha("Abra o .xls da Domínio no Excel e salve como .xlsx ou .csv antes de enviar.");
  if (!/\.(xlsx|csv|txt)$/i.test(arquivo.name)) return falha("Envie o plano em .xlsx ou .csv.");
  let leitura;
  try {
    leitura = lerPlanoDeContas(await linhasDaPlanilha(arquivo));
  } catch {
    return falha("Não foi possível ler a planilha. Confira se o arquivo abre no Excel.");
  }
  if (!leitura.ok) return falha(leitura.erro);
  const r = await importarPlanoDaDominio(a.ctx.tenantId, a.empresa.baseId, a.ctx.userId, leitura.contas);
  await logAudit({
    tenantId: a.ctx.tenantId, userId: a.ctx.userId, action: "contabil.razao.plano.importado", entityType: "ContabilPlano", entityId: a.empresa.baseId,
    metadata: { arquivo: arquivo.name, criadas: r.criadas, atualizadas: r.atualizadas, recusadas: r.recusadas.length, ignoradas: leitura.ignoradas },
  });
  revalidar();
  revalidatePath("/sped-contabil");
  const partes = [`${r.total} contas no plano (${r.criadas} novas, ${r.atualizadas} atualizadas)`];
  if (r.recusadas.length) partes.push(`${r.recusadas.length} fora da máscara ${r.mascara} ficaram de fora`);
  if (r.reduzidosRepetidos.length) partes.push(`${r.reduzidosRepetidos.length} com código reduzido repetido ficaram sem código`);
  return { ok: true, mensagem: partes.join("; ") + "." };
}

/** A máscara do plano. Só muda se todas as contas que já existem couberem na nova. */
export async function salvarMascara(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = z.object({ empresa: z.string(), mascara: z.string().trim().max(40) }).safeParse(entrada);
  if (!e.success) return falha("Confira a máscara.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  const mascara = e.data.mascara || MASCARA_PADRAO;
  if (!mascaraValida(mascara)) return falha("A máscara leva grupos de 9 separados por ponto, como 9.9.9.99.9999.");
  const { tenantId } = a.ctx;
  const companyId = a.empresa.baseId;
  const contas = await getPrisma().contabilPlanoConta.findMany({ where: { tenantId, companyId }, select: { classificacao: true } });
  const fora = contas.filter((c) => !conferirClassificacao(c.classificacao, mascara).ok);
  if (fora.length) return falha(`${fora.length} conta${fora.length > 1 ? "s" : ""} do plano não cabe${fora.length > 1 ? "m" : ""} nesta máscara (ex.: ${fora[0].classificacao}).`);
  await getPrisma().contabilPlano.upsert({ where: { companyId }, create: { tenantId, companyId, mascara, updatedById: a.ctx.userId }, update: { mascara, updatedById: a.ctx.userId } });
  await logAudit({ tenantId, userId: a.ctx.userId, action: "contabil.razao.plano.mascara", entityType: "ContabilPlano", entityId: companyId, metadata: { mascara } });
  revalidar();
  return { ok: true, mensagem: "Máscara salva." };
}

/** Cria ou edita uma conta do plano único. */
export async function salvarConta(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = contaSchema.safeParse(entrada);
  if (!e.success) return falha(e.error.issues[0]?.message ?? "Confira os dados da conta.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  const { tenantId } = a.ctx;
  const companyId = a.empresa.baseId;
  const prisma = getPrisma();
  const plano = await prisma.contabilPlano.findFirst({ where: { tenantId, companyId }, select: { mascara: true } });
  const mascara = plano?.mascara ?? MASCARA_PADRAO;
  const conferida = conferirClassificacao(e.data.classificacao, mascara);
  if (!conferida.ok) return falha(conferida.erro);
  const { id, classificacao, reduzido, descricao, analitica, natureza, ativa, situacaoDesde, referencial } = e.data;
  const atual = id ? await prisma.contabilPlanoConta.findFirst({ where: { id, tenantId, companyId } }) : null;
  if (id && !atual) return falha("Conta não encontrada.");
  const mesma = await prisma.contabilPlanoConta.findFirst({ where: { tenantId, companyId, classificacao, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
  if (mesma) return falha("Já existe uma conta com esta classificação.");
  if (reduzido) {
    const doReduzido = await prisma.contabilPlanoConta.findFirst({ where: { tenantId, companyId, reduzido, ...(id ? { NOT: { id } } : {}) }, select: { classificacao: true } });
    if (doReduzido) return falha(`O código reduzido ${reduzido} já é da conta ${doReduzido.classificacao}.`);
  }
  if (atual && atual.analitica && !analitica && (await prisma.contabilPartida.count({ where: { tenantId, contaId: atual.id } }))) {
    return falha("A conta tem lançamentos no razão e não pode virar sintética.");
  }
  const dados = {
    classificacao, reduzido: reduzido || null, descricao, analitica, natureza, ativa, situacaoDesde: situacaoDesde ? dataDoKey(situacaoDesde) : null, nivel: conferida.nivel,
    // O referencial é só da analítica (FUN-897); sem o campo no pedido, fica o gravado.
    ...(referencial !== undefined || !analitica ? { referencial: analitica ? referencial || null : null } : {}),
  };
  const conta = atual
    ? await prisma.contabilPlanoConta.update({ where: { id: atual.id }, data: dados })
    : await prisma.contabilPlanoConta.create({ data: { tenantId, companyId, ...dados } });
  if (!plano) await prisma.contabilPlano.create({ data: { tenantId, companyId, mascara, updatedById: a.ctx.userId } });
  await logAudit({ tenantId, userId: a.ctx.userId, action: "contabil.razao.conta.salva", entityType: "ContabilPlanoConta", entityId: conta.id, metadata: { nome: classificacao + " " + descricao, reduzido, natureza, analitica, ativa } });
  revalidar();
  return { ok: true, mensagem: atual ? "Conta salva." : "Conta criada.", id: conta.id };
}

/** Ativa ou inativa várias contas de uma vez, a partir de uma data. */
export async function mudarSituacaoDasContas(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = situacaoSchema.safeParse(entrada);
  if (!e.success) return falha(e.error.issues[0]?.message ?? "Escolha as contas.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  const { tenantId } = a.ctx;
  const r = await getPrisma().contabilPlanoConta.updateMany({
    where: { tenantId, companyId: a.empresa.baseId, id: { in: e.data.ids } },
    data: { ativa: e.data.ativa, situacaoDesde: e.data.desde ? dataDoKey(e.data.desde) : null },
  });
  await logAudit({ tenantId, userId: a.ctx.userId, action: "contabil.razao.contas.situacao", entityType: "ContabilPlano", entityId: a.empresa.baseId, metadata: { contas: r.count, ativa: e.data.ativa, desde: e.data.desde ?? null } });
  revalidar();
  return { ok: true, mensagem: `${r.count} conta${r.count === 1 ? "" : "s"} ${e.data.ativa ? "ativada" : "inativada"}${r.count === 1 ? "" : "s"}.` };
}

// ─── Plano referencial da Receita (FUN-897) ─────────────────────────────────

/** O tipo do plano referencial da empresa ("" volta ao que sai do regime). */
export async function salvarPlanoReferencial(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = z.object({ empresa: z.string(), plano: z.string().max(2) }).safeParse(entrada);
  if (!e.success) return falha("Escolha o plano referencial.");
  if (e.data.plano && !PLANOS_REFERENCIAIS[e.data.plano]) return falha("Escolha o plano referencial.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  const { tenantId, userId } = a.ctx;
  const companyId = a.empresa.baseId;
  const planoReferencial = e.data.plano || null;
  await getPrisma().contabilPlano.upsert({ where: { companyId }, create: { tenantId, companyId, planoReferencial, updatedById: userId }, update: { planoReferencial, updatedById: userId } });
  await logAudit({ tenantId, userId, action: "contabil.razao.referencial.plano", entityType: "ContabilPlano", entityId: companyId, metadata: { plano: planoReferencial } });
  revalidar();
  return { ok: true, mensagem: "Plano referencial salvo." };
}

/** A mesma conta referencial em várias analíticas de uma vez (vazio limpa). */
export async function salvarReferencialDasContas(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = referencialSchema.safeParse(entrada);
  if (!e.success) return falha(e.error.issues[0]?.message ?? "Confira a conta referencial.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  const { tenantId, userId } = a.ctx;
  const r = await getPrisma().contabilPlanoConta.updateMany({
    where: { tenantId, companyId: a.empresa.baseId, id: { in: e.data.ids }, analitica: true },
    data: { referencial: e.data.referencial || null },
  });
  await logAudit({ tenantId, userId, action: "contabil.razao.referencial.salvo", entityType: "ContabilPlano", entityId: a.empresa.baseId, metadata: { contas: r.count, referencial: e.data.referencial || null } });
  revalidar();
  const ignoradas = e.data.ids.length - r.count;
  return { ok: true, mensagem: `${r.count} conta${r.count === 1 ? "" : "s"} com a referencial ${e.data.referencial ? "gravada" : "limpa"}${ignoradas ? `; ${ignoradas} sintética${ignoradas === 1 ? "" : "s"} ficou de fora` : ""}.` };
}

/** Copia o mapeamento de outra empresa: casa pela classificação e só preenche as sem referencial. */
export async function copiarReferencial(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = z.object({ empresa: z.string(), origem: z.string().uuid("Escolha a empresa de onde copiar.") }).safeParse(entrada);
  if (!e.success) return falha(e.error.issues[0]?.message ?? "Escolha a empresa de onde copiar.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  const origem = await empresaContabilVisivel(a.ctx, e.data.origem);
  if (!origem) return falha("Empresa de origem não encontrada.");
  if (origem.baseId === a.empresa.baseId) return falha("Escolha outra empresa: esta usa o mesmo plano.");
  const { tenantId, userId } = a.ctx;
  const prisma = getPrisma();
  const campos = { id: true, classificacao: true, analitica: true, referencial: true } as const;
  const [daOrigem, doDestino] = await Promise.all([
    prisma.contabilPlanoConta.findMany({ where: { tenantId, companyId: origem.baseId, referencial: { not: null } }, select: campos }),
    prisma.contabilPlanoConta.findMany({ where: { tenantId, companyId: a.empresa.baseId }, select: campos }),
  ]);
  if (!daOrigem.length) return falha("A empresa de origem não tem conta referencial informada.");
  const copia = copiaDoReferencial(daOrigem, doDestino);
  if (copia.mudar.length) {
    // Agrupa por código para gravar com poucos updateMany.
    const porCodigo = new Map<string, string[]>();
    for (const m of copia.mudar) porCodigo.set(m.referencial, [...(porCodigo.get(m.referencial) ?? []), m.id]);
    await prisma.$transaction([...porCodigo].map(([referencial, ids]) => prisma.contabilPlanoConta.updateMany({ where: { tenantId, companyId: a.empresa.baseId, id: { in: ids }, referencial: null }, data: { referencial } })));
  }
  await logAudit({ tenantId, userId, action: "contabil.razao.referencial.copiado", entityType: "ContabilPlano", entityId: a.empresa.baseId, metadata: { origem: origem.baseId, copiadas: copia.mudar.length, jaTinham: copia.jaTinham, semPar: copia.semPar } });
  revalidar();
  const partes = [`${copia.mudar.length} conta${copia.mudar.length === 1 ? "" : "s"} recebe${copia.mudar.length === 1 ? "u" : "ram"} a referencial`];
  if (copia.jaTinham) partes.push(`${copia.jaTinham} já tinha${copia.jaTinham === 1 ? "" : "m"} e ficou como estava`);
  if (copia.semPar) partes.push(`${copia.semPar} sem conta de mesma classificação na origem`);
  return { ok: true, mensagem: partes.join("; ") + "." };
}

// ─── Históricos e lançamentos padrão (FUN-893) ──────────────────────────────

export async function salvarHistorico(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = historicoSchema.safeParse(entrada);
  if (!e.success) return falha(e.error.issues[0]?.message ?? "Confira o histórico.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  const { tenantId } = a.ctx;
  const companyId = a.empresa.baseId;
  const prisma = getPrisma();
  const outro = await prisma.contabilHistoricoPadrao.findFirst({ where: { tenantId, companyId, codigo: e.data.codigo, ...(e.data.id ? { NOT: { id: e.data.id } } : {}) }, select: { id: true } });
  if (outro) return falha(`Já existe o histórico ${e.data.codigo}.`);
  if (e.data.id && !(await prisma.contabilHistoricoPadrao.findFirst({ where: { id: e.data.id, tenantId, companyId }, select: { id: true } }))) return falha("Histórico não encontrado.");
  const dados = { codigo: e.data.codigo, texto: e.data.texto, updatedById: a.ctx.userId };
  const h = e.data.id
    ? await prisma.contabilHistoricoPadrao.update({ where: { id: e.data.id }, data: dados })
    : await prisma.contabilHistoricoPadrao.create({ data: { tenantId, companyId, ...dados } });
  await logAudit({ tenantId, userId: a.ctx.userId, action: "contabil.razao.historico.salvo", entityType: "ContabilHistoricoPadrao", entityId: h.id, metadata: { nome: h.codigo + " " + h.texto } });
  revalidar();
  return { ok: true, mensagem: "Histórico salvo.", id: h.id };
}

export async function excluirHistorico(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = z.object({ empresa: z.string(), id: z.string().uuid() }).safeParse(entrada);
  if (!e.success) return falha("Histórico não encontrado.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  const { tenantId } = a.ctx;
  const h = await getPrisma().contabilHistoricoPadrao.findFirst({ where: { id: e.data.id, tenantId, companyId: a.empresa.baseId } });
  if (!h) return falha("Histórico não encontrado.");
  // As partidas guardam o texto já montado: excluir o histórico não muda o razão.
  await getPrisma().contabilHistoricoPadrao.delete({ where: { id: h.id } });
  await logAudit({ tenantId, userId: a.ctx.userId, action: "contabil.razao.historico.excluido", entityType: "ContabilHistoricoPadrao", entityId: h.id, metadata: { nome: h.codigo + " " + h.texto } });
  revalidar();
  return { ok: true, mensagem: "Histórico excluído." };
}

export async function salvarLancamentoPadrao(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = padraoSchema.safeParse(entrada);
  if (!e.success) return falha(e.error.issues[0]?.message ?? "Confira o lançamento padrão.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  const { tenantId } = a.ctx;
  const companyId = a.empresa.baseId;
  const prisma = getPrisma();
  const ids = [...new Set(e.data.partidas.map((p) => p.contaId))];
  const contas = await prisma.contabilPlanoConta.count({ where: { tenantId, companyId, id: { in: ids }, analitica: true } });
  if (contas !== ids.length) return falha("Use só contas analíticas do plano da empresa.");
  const outro = await prisma.contabilLancamentoPadrao.findFirst({ where: { tenantId, companyId, nome: e.data.nome, ...(e.data.id ? { NOT: { id: e.data.id } } : {}) }, select: { id: true } });
  if (outro) return falha("Já existe um lançamento padrão com este nome.");
  if (e.data.id && !(await prisma.contabilLancamentoPadrao.findFirst({ where: { id: e.data.id, tenantId, companyId }, select: { id: true } }))) return falha("Lançamento padrão não encontrado.");
  const dados = { nome: e.data.nome, partidas: e.data.partidas, updatedById: a.ctx.userId };
  const p = e.data.id
    ? await prisma.contabilLancamentoPadrao.update({ where: { id: e.data.id }, data: dados })
    : await prisma.contabilLancamentoPadrao.create({ data: { tenantId, companyId, ...dados } });
  await logAudit({ tenantId, userId: a.ctx.userId, action: "contabil.razao.padrao.salvo", entityType: "ContabilLancamentoPadrao", entityId: p.id, metadata: { nome: p.nome, partidas: e.data.partidas.length } });
  revalidar();
  return { ok: true, mensagem: "Lançamento padrão salvo.", id: p.id };
}

export async function excluirLancamentoPadrao(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = z.object({ empresa: z.string(), id: z.string().uuid() }).safeParse(entrada);
  if (!e.success) return falha("Lançamento padrão não encontrado.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  const { tenantId } = a.ctx;
  const p = await getPrisma().contabilLancamentoPadrao.findFirst({ where: { id: e.data.id, tenantId, companyId: a.empresa.baseId } });
  if (!p) return falha("Lançamento padrão não encontrado.");
  await getPrisma().contabilLancamentoPadrao.delete({ where: { id: p.id } });
  await logAudit({ tenantId, userId: a.ctx.userId, action: "contabil.razao.padrao.excluido", entityType: "ContabilLancamentoPadrao", entityId: p.id, metadata: { nome: p.nome } });
  revalidar();
  return { ok: true, mensagem: "Lançamento padrão excluído." };
}

// ─── Lotes (FUN-893) ────────────────────────────────────────────────────────

type PartidaParaGravar = Omit<Prisma.ContabilPartidaCreateManyInput, "loteId">;

/**
 * Grava o lote novo (com o número seguinte da empresa) ou troca as partidas do
 * existente. Duas pessoas lançando ao mesmo tempo pegam o mesmo número: a
 * unique recusa a segunda, que tenta de novo.
 */
async function gravarLote(base: { tenantId: string; companyId: string; userId: string; data: Date; origem?: string }, partidas: PartidaParaGravar[], atual: { id: string; numero: number } | null) {
  const prisma = getPrisma();
  const { tenantId, companyId, userId, data } = base;
  const gravar = () => prisma.$transaction(async (tx) => {
    if (atual) {
      await tx.contabilPartida.deleteMany({ where: { loteId: atual.id } });
      await tx.contabilLote.update({ where: { id: atual.id }, data: { data, updatedById: userId } });
      await tx.contabilPartida.createMany({ data: partidas.map((p) => ({ ...p, loteId: atual.id })) });
      return atual;
    }
    const ultimo = await tx.contabilLote.findFirst({ where: { companyId }, orderBy: { numero: "desc" }, select: { numero: true } });
    const lote = await tx.contabilLote.create({ data: { tenantId, companyId, numero: (ultimo?.numero ?? 0) + 1, data, origem: base.origem ?? "manual", createdById: userId, updatedById: userId } });
    await tx.contabilPartida.createMany({ data: partidas.map((p) => ({ ...p, loteId: lote.id })) });
    return lote;
  });
  try {
    return await gravar();
  } catch (err) {
    if ((err as { code?: string }).code !== "P2002") throw err;
    return gravar();
  }
}

/** Cria (sem id) ou edita o lote. Confere as partidas dobradas de novo aqui, antes de gravar. */
export async function salvarLote(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = loteSchema.safeParse(entrada);
  if (!e.success) return falha(e.error.issues[0]?.message ?? "Confira o lote.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  const { tenantId, userId } = a.ctx;
  const companyId = a.empresa.id;
  const prisma = getPrisma();
  const ids = [...new Set(e.data.partidas.map((p) => p.contaId))];
  const doPlano = await prisma.contabilPlanoConta.findMany({ where: { tenantId, companyId: a.empresa.baseId, id: { in: ids } } });
  const contas = new Map<string, ContaParaLancar>(doPlano.map((c) => [c.id, { id: c.id, classificacao: c.classificacao, descricao: c.descricao, analitica: c.analitica, ativa: c.ativa, situacaoDesde: c.situacaoDesde ? dataKeyDe(c.situacaoDesde) : null, reduzido: c.reduzido }]));
  const conferido = conferirLote(e.data.data, e.data.partidas, contas);
  if (!conferido.ok) return falha(conferido.erros.slice(0, 3).join(" "));
  const atual = e.data.id ? await prisma.contabilLote.findFirst({ where: { id: e.data.id, tenantId, companyId }, select: { id: true, numero: true, data: true, origem: true } }) : null;
  if (e.data.id && !atual) return falha("Lote não encontrado.");
  if (atual && atual.origem === ORIGEM_DO_ZERAMENTO) return falha("O lote do zeramento não se edita: exclua e gere de novo.");
  if (atual && atual.origem === ORIGEM_DO_CMV) return falha("O lote do CMV/CPV não se edita: exclua e apure de novo.");
  // A trava do mês fechado (FUN-896): vale para a data nova e para a de antes.
  const competencias = [competenciaDaData(e.data.data), ...(atual ? [competenciaDaData(dataKeyDe(atual.data))] : [])];
  const fechado = mesFechadoNoLote(competencias, await mesesFechados(tenantId, companyId, competencias));
  if (fechado) return falha(fechado);
  const data = dataDoKey(e.data.data);
  const partidas = e.data.partidas.map((p, ordem) => ({
    tenantId, contaId: p.contaId, ordem, natureza: p.natureza, valor: valorDeCentavos(p.centavos), data,
    historicoCodigo: p.historicoCodigo ?? null, historico: p.historico.trim(), centroCusto: p.centroCusto || null, filial: p.filial || null,
  }));
  const lote = await gravarLote({ tenantId, companyId, userId, data }, partidas, atual);
  await logAudit({
    tenantId, userId, action: atual ? "contabil.razao.lote.editado" : "contabil.razao.lote.criado", entityType: "ContabilLote", entityId: lote.id,
    metadata: { nome: "Lote " + lote.numero, data: e.data.data, partidas: partidas.length, valor: valorDeCentavos(conferido.totais.debitos) },
  });
  revalidar();
  return { ok: true, mensagem: atual ? `Lote ${lote.numero} salvo.` : `Lote ${lote.numero} lançado.`, id: lote.id };
}

export async function excluirLote(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = z.object({ empresa: z.string(), id: z.string().uuid() }).safeParse(entrada);
  if (!e.success) return falha("Lote não encontrado.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  if (!podeExcluir(a.ctx)) return falha(SO_ADMIN_EXCLUI);
  const { tenantId } = a.ctx;
  const lote = await getPrisma().contabilLote.findFirst({ where: { id: e.data.id, tenantId, companyId: a.empresa.id }, select: { id: true, numero: true, data: true } });
  if (!lote) return falha("Lote não encontrado.");
  const competencia = competenciaDaData(dataKeyDe(lote.data));
  const fechado = mesFechadoNoLote([competencia], await mesesFechados(tenantId, a.empresa.id, [competencia]));
  if (fechado) return falha(fechado);
  await getPrisma().contabilLote.delete({ where: { id: lote.id } });
  await logAudit({ tenantId, userId: a.ctx.userId, action: "contabil.razao.lote.excluido", entityType: "ContabilLote", entityId: lote.id, metadata: { nome: "Lote " + lote.numero, data: dataKeyDe(lote.data) } });
  revalidar();
  return { ok: true, mensagem: `Lote ${lote.numero} excluído.` };
}

// ─── Encerramento (FUN-896) ─────────────────────────────────────────────────

const mesSchema = z.object({ empresa: z.string(), competencia: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Escolha o mês.") });

/** Fecha o mês: depois dele, lote com data no mês não se lança, edita nem exclui. */
export async function fecharMes(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = mesSchema.safeParse(entrada);
  if (!e.success) return falha(e.error.issues[0]?.message ?? "Escolha o mês.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  const { tenantId, userId } = a.ctx;
  const companyId = a.empresa.id;
  const ja = await getPrisma().contabilPeriodoFechado.findFirst({ where: { tenantId, companyId, competencia: e.data.competencia }, select: { id: true } });
  if (ja) return falha("Este mês já está fechado.");
  const p = await getPrisma().contabilPeriodoFechado.create({ data: { tenantId, companyId, competencia: e.data.competencia, fechadoPorId: userId } });
  await logAudit({ tenantId, userId, action: "contabil.razao.mes.fechado", entityType: "ContabilPeriodoFechado", entityId: p.id, metadata: { nome: e.data.competencia } });
  revalidar();
  return { ok: true, mensagem: "Mês fechado." };
}

/** Reabre o mês: só quem gere o setor Contábil, e fica na auditoria. */
export async function reabrirMes(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = mesSchema.extend({ motivo: z.string().trim().min(3, "Diga por que o mês vai ser reaberto.").max(300) }).safeParse(entrada);
  if (!e.success) return falha(e.error.issues[0]?.message ?? "Escolha o mês.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  if (!canManageSector(a.ctx, "contabil")) return falha("Só quem gere o setor Contábil reabre um mês fechado.");
  const { tenantId, userId } = a.ctx;
  const p = await getPrisma().contabilPeriodoFechado.findFirst({ where: { tenantId, companyId: a.empresa.id, competencia: e.data.competencia } });
  if (!p) return falha("Este mês não está fechado.");
  await getPrisma().contabilPeriodoFechado.delete({ where: { id: p.id } });
  await logAudit({ tenantId, userId, action: "contabil.razao.mes.reaberto", entityType: "ContabilPeriodoFechado", entityId: p.id, metadata: { nome: e.data.competencia, motivo: e.data.motivo } });
  revalidar();
  return { ok: true, mensagem: "Mês reaberto." };
}

const zeramentoSchema = z.object({
  empresa: z.string(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data do zeramento."),
  apuracaoId: z.string().uuid("Escolha a conta de apuração do resultado."),
  grupos: z.string().max(60).default(""),
});

type ZeramentoPronto = { previa: PreviaDoZeramento; data: string; grupos: string[] };
async function montarZeramento(a: Aberto, entrada: z.infer<typeof zeramentoSchema>): Promise<ZeramentoPronto | ResultadoDoRazao> {
  const { tenantId } = a.ctx;
  const apuracao = await getPrisma().contabilPlanoConta.findFirst({ where: { id: entrada.apuracaoId, tenantId, companyId: a.empresa.baseId }, select: { id: true, classificacao: true, descricao: true, analitica: true, ativa: true } });
  if (!apuracao || !apuracao.analitica || !apuracao.ativa) return falha("A conta de apuração precisa ser analítica e ativa no plano.");
  const competencia = competenciaDaData(entrada.data);
  const fechado = mesFechadoNoLote([competencia], await mesesFechados(tenantId, a.empresa.id, [competencia]));
  if (fechado) return falha(fechado);
  const grupos = gruposDeResultado(entrada.grupos);
  const previa = montarPrevia(await saldosParaZerar(tenantId, a.empresa.id, a.empresa.baseId, entrada.data), apuracao, grupos, entrada.data);
  if (!previa.partidas.length) return falha("Nenhuma conta de resultado com saldo até esta data: não há o que zerar.");
  return { previa, data: entrada.data, grupos };
}

/** A prévia do zeramento, sem gravar: as partidas e o resultado. */
export async function verPreviaDoZeramento(entrada: unknown): Promise<{ ok: true; previa: PreviaDoZeramento; grupos: string[] } | { ok: false; erro: string }> {
  const e = zeramentoSchema.safeParse(entrada);
  if (!e.success) return { ok: false, erro: e.error.issues[0]?.message ?? "Confira o zeramento." };
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a as { ok: false; erro: string };
  const pronto = await montarZeramento(a, e.data);
  if ("ok" in pronto) return pronto as { ok: false; erro: string };
  return { ok: true, previa: pronto.previa, grupos: pronto.grupos };
}

/** Grava o zeramento como lote de origem "zeramento", recalculado aqui (não confia na prévia da tela). */
export async function gravarZeramento(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = zeramentoSchema.safeParse(entrada);
  if (!e.success) return falha(e.error.issues[0]?.message ?? "Confira o zeramento.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  const pronto = await montarZeramento(a, e.data);
  if ("ok" in pronto) return pronto;
  const { tenantId, userId } = a.ctx;
  const data = dataDoKey(pronto.data);
  const partidas = pronto.previa.partidas.map((p, ordem) => ({ tenantId, contaId: p.contaId, ordem, natureza: p.natureza, valor: valorDeCentavos(p.centavos), data, historicoCodigo: null, historico: p.historico, centroCusto: null, filial: null }));
  const lote = await gravarLote({ tenantId, companyId: a.empresa.id, userId, data, origem: ORIGEM_DO_ZERAMENTO }, partidas, null);
  await logAudit({
    tenantId, userId, action: "contabil.razao.zeramento", entityType: "ContabilLote", entityId: lote.id,
    metadata: { nome: "Lote " + lote.numero, data: pronto.data, contas: pronto.previa.contasZeradas, resultado: valorDeCentavos(pronto.previa.resultado), grupos: pronto.grupos.join(",") },
  });
  revalidar();
  return { ok: true, mensagem: `Zeramento lançado no lote ${lote.numero}.`, id: lote.id };
}

// ─── CMV/CPV pelo inventário (FUN-896) ──────────────────────────────────────

const cmvSchema = z.object({
  empresa: z.string(),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data da apuração."),
  inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe o início do período."),
  estoqueId: z.string().uuid("Escolha a conta de estoque."),
  custoId: z.string().uuid("Escolha a conta do custo."),
  comprasIds: z.array(z.string().uuid()).max(20).default([]),
  estoqueFinal: z.number().int("Informe o estoque final em reais.").min(0, "O estoque final não pode ser negativo.").max(99_999_999_999_99),
});

type CmvPronto = { previa: PreviaDoCmv; data: string };
async function montarCmv(a: Aberto, entrada: z.infer<typeof cmvSchema>): Promise<CmvPronto | ResultadoDoRazao> {
  const { tenantId } = a.ctx;
  const prisma = getPrisma();
  if (entrada.inicio > entrada.data) return falha("O início do período vem depois da data da apuração.");
  const ids = [...new Set([entrada.estoqueId, entrada.custoId, ...entrada.comprasIds])];
  const contas = new Map((await prisma.contabilPlanoConta.findMany({ where: { tenantId, companyId: a.empresa.baseId, id: { in: ids } }, select: { id: true, classificacao: true, descricao: true, analitica: true, ativa: true } })).map((c) => [c.id, c]));
  const compras = entrada.comprasIds.map((id) => contas.get(id)).filter((c): c is NonNullable<typeof c> => !!c);
  if (compras.length !== new Set(entrada.comprasIds).size) return falha("Conta de compras não encontrada no plano.");
  const recusa = conferirContasDoCmv(contas.get(entrada.estoqueId) ?? null, contas.get(entrada.custoId) ?? null, compras, { estoque: entrada.estoqueId, custo: entrada.custoId });
  if (recusa) return falha(recusa);
  const competencia = competenciaDaData(entrada.data);
  const fechado = mesFechadoNoLote([competencia], await mesesFechados(tenantId, a.empresa.id, [competencia]));
  if (fechado) return falha(fechado);
  // O CMV vem antes do zeramento: com zeramento na data ou depois, o custo ficaria fora do resultado.
  const zeramento = await prisma.contabilLote.findFirst({ where: { tenantId, companyId: a.empresa.id, origem: ORIGEM_DO_ZERAMENTO, data: { gte: dataDoKey(entrada.data) } }, select: { numero: true } });
  if (zeramento) return falha(`Já há zeramento do resultado nesta data ou depois (lote ${zeramento.numero}). Exclua o zeramento, apure o CMV/CPV e zere de novo.`);
  const [saldos, antes] = await Promise.all([
    saldosParaZerar(tenantId, a.empresa.id, a.empresa.baseId, entrada.data),
    saldosAntes(tenantId, a.empresa.id, dataDoKey(entrada.inicio), entrada.estoqueId),
  ]);
  const saldoDe = (id: string) => saldos.find((s) => s.contaId === id)?.saldo ?? 0;
  const conta = (id: string) => { const c = contas.get(id)!; return { id: c.id, classificacao: c.classificacao, descricao: c.descricao }; };
  const previa = montarPreviaDoCmv({
    dataKey: entrada.data, estoque: conta(entrada.estoqueId), estoqueInicial: antes.get(entrada.estoqueId) ?? 0, estoqueNaData: saldoDe(entrada.estoqueId),
    compras: compras.map((c) => ({ ...conta(c.id), saldo: saldoDe(c.id) })), custo: conta(entrada.custoId), estoqueFinal: entrada.estoqueFinal,
  });
  if (!previa.partidas.length) return falha("O estoque já está no valor do inventário e as compras estão zeradas: não há custo a apurar.");
  return { previa, data: entrada.data };
}

/** A prévia do CMV/CPV, sem gravar. */
export async function verPreviaDoCmv(entrada: unknown): Promise<{ ok: true; previa: PreviaDoCmv } | { ok: false; erro: string }> {
  const e = cmvSchema.safeParse(entrada);
  if (!e.success) return { ok: false, erro: e.error.issues[0]?.message ?? "Confira a apuração." };
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a as { ok: false; erro: string };
  const pronto = await montarCmv(a, e.data);
  if ("ok" in pronto) return pronto as { ok: false; erro: string };
  return { ok: true, previa: pronto.previa };
}

/** Grava o CMV/CPV como lote de origem "cmv", recalculado aqui (não confia na prévia da tela). */
export async function gravarCmv(entrada: unknown): Promise<ResultadoDoRazao> {
  const e = cmvSchema.safeParse(entrada);
  if (!e.success) return falha(e.error.issues[0]?.message ?? "Confira a apuração.");
  const a = await abrir(e.data.empresa);
  if (recusou(a)) return a;
  const pronto = await montarCmv(a, e.data);
  if ("ok" in pronto) return pronto;
  const { tenantId, userId } = a.ctx;
  const data = dataDoKey(pronto.data);
  const partidas = pronto.previa.partidas.map((p, ordem) => ({ tenantId, contaId: p.contaId, ordem, natureza: p.natureza, valor: valorDeCentavos(p.centavos), data, historicoCodigo: null, historico: p.historico, centroCusto: null, filial: null }));
  const lote = await gravarLote({ tenantId, companyId: a.empresa.id, userId, data, origem: ORIGEM_DO_CMV }, partidas, null);
  await logAudit({
    tenantId, userId, action: "contabil.razao.cmv", entityType: "ContabilLote", entityId: lote.id,
    metadata: { nome: "Lote " + lote.numero, data: pronto.data, custo: valorDeCentavos(pronto.previa.custo), estoqueFinal: valorDeCentavos(pronto.previa.estoqueFinal) },
  });
  revalidar();
  return { ok: true, mensagem: `CMV/CPV lançado no lote ${lote.numero}.`, id: lote.id };
}
