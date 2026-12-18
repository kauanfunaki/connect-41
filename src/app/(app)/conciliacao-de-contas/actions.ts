"use server";

// A conciliação das outras contas patrimoniais (18/12/2026, FUN-1471): gravar
// e excluir a linha de uma conta numa competência. A de clientes é uma rota
// (o arquivo do Razão passa do limite de uma Server Action).

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import type { ActionState } from "@/lib/actionState";
import { centavosDeTexto } from "@/lib/financeiro/manual";
import { abrirPortaDoContabil, decimalDeCentavos } from "@/lib/contabil/telasDoContabil";
import { centavosComSinal, MODULO_CONCILIACAO_CONTAS } from "@/lib/contabil/conciliacao/contas";

const texto = (form: FormData, k: string) => String(form.get(k) ?? "").trim();
const ROTA = "/conciliacao-de-contas";

export async function salvarConta(id: string | null, _prev: ActionState, form: FormData): Promise<ActionState> {
  const porta = await abrirPortaDoContabil(MODULO_CONCILIACAO_CONTAS, "agir", texto(form, "companyId"));
  if (!porta.ok) return { error: porta.erro };
  const competencia = texto(form, "competencia");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competencia)) return { error: "Competência inválida." };
  const conta = texto(form, "conta");
  const descricao = texto(form, "descricao");
  if (!conta || conta.length > 30) return { error: "Informe a conta (até 30 caracteres)." };
  if (!descricao) return { error: "Informe a descrição da conta." };
  const saldoRazao = centavosComSinal(texto(form, "saldoRazao"), centavosDeTexto);
  const valorSuporte = centavosComSinal(texto(form, "valorSuporte"), centavosDeTexto);
  if (saldoRazao === null) return { error: "Informe o saldo do Razão." };
  if (valorSuporte === null) return { error: "Informe o valor do suporte." };

  const dados = {
    competencia,
    conta,
    descricao: descricao.slice(0, 180),
    saldoRazao: decimalDeCentavos(saldoRazao),
    valorSuporte: decimalDeCentavos(valorSuporte),
    suporte: texto(form, "suporte").slice(0, 180) || null,
    observacao: texto(form, "observacao").slice(0, 500) || null,
    atualizadoPorId: porta.userId,
  };
  const prisma = getPrisma();
  const repetida = await prisma.conciliacaoConta.findFirst({ where: { companyId: porta.empresa.id, competencia, conta, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
  if (repetida) return { error: `A conta ${conta} já está nesta competência.` };
  let linhaId = id;
  if (id) {
    const atual = await prisma.conciliacaoConta.findFirst({ where: { id, tenantId: porta.tenantId, companyId: porta.empresa.id }, select: { id: true } });
    if (!atual) return { error: "Conta não encontrada." };
    await prisma.conciliacaoConta.update({ where: { id }, data: dados });
  } else {
    linhaId = (await prisma.conciliacaoConta.create({ data: { ...dados, tenantId: porta.tenantId, companyId: porta.empresa.id }, select: { id: true } })).id;
  }
  const nome = [conta, dados.descricao].join(" ");
  await logAudit({ tenantId: porta.tenantId, userId: porta.userId, action: "contabil.conciliacao_conta.salva", entityType: "ConciliacaoConta", entityId: linhaId!, metadata: { nome, competencia } });
  revalidatePath(ROTA);
  return null;
}

export async function excluirConta(id: string, companyId: string): Promise<ActionState> {
  const porta = await abrirPortaDoContabil(MODULO_CONCILIACAO_CONTAS, "agir", companyId);
  if (!porta.ok) return { error: porta.erro };
  const atual = await getPrisma().conciliacaoConta.findFirst({ where: { id, tenantId: porta.tenantId, companyId: porta.empresa.id }, select: { conta: true, descricao: true, competencia: true } });
  if (!atual) return { error: "Conta não encontrada." };
  await getPrisma().conciliacaoConta.delete({ where: { id } });
  const nome = [atual.conta, atual.descricao].join(" ");
  await logAudit({ tenantId: porta.tenantId, userId: porta.userId, action: "contabil.conciliacao_conta.excluida", entityType: "ConciliacaoConta", entityId: id, metadata: { nome, competencia: atual.competencia } });
  revalidatePath(ROTA);
  return null;
}
