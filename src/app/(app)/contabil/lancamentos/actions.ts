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
import { podeExcluir, SO_ADMIN_EXCLUI } from "@/lib/auth/papeis";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { empresaContabilVisivel, type EmpresaDoContabil } from "@/lib/contabil/servidor";
import { lerPlanoDeContas } from "@/lib/contabil/plano";
import { linhasDoArquivo } from "@/lib/contabil/planilhaDoArquivo";
import { conferirClassificacao, mascaraValida, MASCARA_PADRAO } from "@/lib/contabil/razao/plano";
import { conferirLote, type ContaParaLancar } from "@/lib/contabil/razao/partidas";
import { dataDoKey, dataKeyDe, importarPlanoDaDominio, valorDeCentavos } from "@/lib/contabil/razao/servidor";
import { contaSchema, historicoSchema, loteSchema, padraoSchema, situacaoSchema } from "@/lib/contabil/razao/esquemas";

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
    leitura = lerPlanoDeContas(await linhasDoArquivo(arquivo));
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
  const { id, classificacao, reduzido, descricao, analitica, natureza, ativa, situacaoDesde } = e.data;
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
  const dados = { classificacao, reduzido: reduzido || null, descricao, analitica, natureza, ativa, situacaoDesde: situacaoDesde ? dataDoKey(situacaoDesde) : null, nivel: conferida.nivel };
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
  const atual = e.data.id ? await prisma.contabilLote.findFirst({ where: { id: e.data.id, tenantId, companyId }, select: { id: true, numero: true } }) : null;
  if (e.data.id && !atual) return falha("Lote não encontrado.");
  const data = dataDoKey(e.data.data);
  const partidas = e.data.partidas.map((p, ordem) => ({
    tenantId, contaId: p.contaId, ordem, natureza: p.natureza, valor: valorDeCentavos(p.centavos), data,
    historicoCodigo: p.historicoCodigo ?? null, historico: p.historico.trim(), centroCusto: p.centroCusto || null, filial: p.filial || null,
  }));
  const gravar = () => prisma.$transaction(async (tx) => {
    if (atual) {
      await tx.contabilPartida.deleteMany({ where: { loteId: atual.id } });
      await tx.contabilLote.update({ where: { id: atual.id }, data: { data, updatedById: userId } });
      await tx.contabilPartida.createMany({ data: partidas.map((p) => ({ ...p, loteId: atual.id })) });
      return atual;
    }
    const ultimo = await tx.contabilLote.findFirst({ where: { companyId }, orderBy: { numero: "desc" }, select: { numero: true } });
    const lote = await tx.contabilLote.create({ data: { tenantId, companyId, numero: (ultimo?.numero ?? 0) + 1, data, createdById: userId, updatedById: userId } });
    await tx.contabilPartida.createMany({ data: partidas.map((p) => ({ ...p, loteId: lote.id })) });
    return lote;
  });
  let lote: { id: string; numero: number };
  try {
    lote = await gravar();
  } catch (err) {
    // Duas pessoas lançando ao mesmo tempo pegam o mesmo número: a unique recusa a segunda, que tenta de novo.
    if ((err as { code?: string }).code !== "P2002") throw err;
    lote = await gravar();
  }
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
  await getPrisma().contabilLote.delete({ where: { id: lote.id } });
  await logAudit({ tenantId, userId: a.ctx.userId, action: "contabil.razao.lote.excluido", entityType: "ContabilLote", entityId: lote.id, metadata: { nome: "Lote " + lote.numero, data: dataKeyDe(lote.data) } });
  revalidar();
  return { ok: true, mensagem: `Lote ${lote.numero} excluído.` };
}
