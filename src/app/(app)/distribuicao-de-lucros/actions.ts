"use server";

// A distribuição de lucros do Contábil (18/12/2026, FUN-1470): registrar e
// excluir pagamentos, informar o limite isento do ano, ajustar os parâmetros
// da retenção (quem gere o módulo) e mandar o informe anual pelo portal.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import type { ActionState } from "@/lib/actionState";
import { centavosDeTexto } from "@/lib/financeiro/manual";
import { saoPauloParts } from "@/lib/agenda";
import { formatInstantDate } from "@/lib/format";
import { nomeExibicao } from "@/lib/companyName";
import { abrirPortaDoContabil, decimalDeCentavos, diaParaOBanco } from "@/lib/contabil/telasDoContabil";
import { BASES_DO_LIMITE, informeDoSocio, MODULO_LUCROS, resumoPorMesESocio } from "@/lib/contabil/lucros/regras";
import { pagamentosDoAno, parametrosDaRetencao } from "@/lib/contabil/lucros/servidor";
import { nomeDoInforme, pdfDoInforme } from "@/lib/contabil/lucros/informe";
import { publicarPdfNoPortal } from "@/lib/contabil/envioPeloPortal";

const texto = (form: FormData, k: string) => String(form.get(k) ?? "").trim();
const ROTA = "/distribuicao-de-lucros";

export async function registrarPagamento(_prev: ActionState, form: FormData): Promise<ActionState> {
  const porta = await abrirPortaDoContabil(MODULO_LUCROS, "agir", texto(form, "companyId"));
  if (!porta.ok) return { error: porta.erro };
  const socio = await getPrisma().companyPartner.findFirst({ where: { id: texto(form, "partnerId"), tenantId: porta.tenantId, companyId: porta.empresa.id }, select: { id: true, name: true, document: true } });
  if (!socio) return { error: "Escolha um sócio do quadro societário da empresa." };
  const competencia = texto(form, "competencia");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competencia)) return { error: "Informe o mês do pagamento." };
  const valor = centavosDeTexto(texto(form, "valor"));
  if (valor === null || valor <= 0) return { error: "Informe o valor pago." };
  const dia = texto(form, "dataPagamento");
  if (dia && (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || dia.slice(0, 7) !== competencia)) return { error: "A data do pagamento tem de ser no mês informado." };

  const criado = await getPrisma().distribuicaoLucro.create({
    data: {
      tenantId: porta.tenantId,
      companyId: porta.empresa.id,
      partnerId: socio.id,
      socioNome: socio.name,
      socioDocumento: socio.document,
      competencia,
      dataPagamento: dia ? diaParaOBanco(dia) : null,
      valor: decimalDeCentavos(valor),
      foraDaRetencao: form.get("foraDaRetencao") === "on",
      observacao: texto(form, "observacao").slice(0, 500) || null,
      criadoPorId: porta.userId,
    },
    select: { id: true },
  });
  await logAudit({ tenantId: porta.tenantId, userId: porta.userId, action: "contabil.lucros.registrado", entityType: "DistribuicaoLucro", entityId: criado.id, metadata: { nome: socio.name, competencia } });
  revalidatePath(ROTA);
  return null;
}

export async function excluirPagamento(id: string, companyId: string): Promise<ActionState> {
  const porta = await abrirPortaDoContabil(MODULO_LUCROS, "agir", companyId);
  if (!porta.ok) return { error: porta.erro };
  const atual = await getPrisma().distribuicaoLucro.findFirst({ where: { id, tenantId: porta.tenantId, companyId: porta.empresa.id }, select: { socioNome: true, competencia: true } });
  if (!atual) return { error: "Pagamento não encontrado." };
  await getPrisma().distribuicaoLucro.delete({ where: { id } });
  await logAudit({ tenantId: porta.tenantId, userId: porta.userId, action: "contabil.lucros.excluido", entityType: "DistribuicaoLucro", entityId: id, metadata: { nome: atual.socioNome, competencia: atual.competencia } });
  revalidatePath(ROTA);
  return null;
}

export async function salvarLimite(_prev: ActionState, form: FormData): Promise<ActionState> {
  const porta = await abrirPortaDoContabil(MODULO_LUCROS, "agir", texto(form, "companyId"));
  if (!porta.ok) return { error: porta.erro };
  const ano = Number(texto(form, "ano"));
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) return { error: "Ano inválido." };
  const base = texto(form, "base");
  if (!(base in BASES_DO_LIMITE)) return { error: "Escolha a base do limite." };
  const bruto = texto(form, "valor");
  const prisma = getPrisma();
  if (!bruto) {
    await prisma.distribuicaoLucroLimite.deleteMany({ where: { tenantId: porta.tenantId, companyId: porta.empresa.id, ano } });
  } else {
    const valor = centavosDeTexto(bruto);
    if (valor === null) return { error: "Valor do limite inválido." };
    const dados = { base, valor: decimalDeCentavos(valor), observacao: texto(form, "observacao").slice(0, 500) || null, atualizadoPorId: porta.userId };
    await prisma.distribuicaoLucroLimite.upsert({
      where: { companyId_ano: { companyId: porta.empresa.id, ano } },
      create: { ...dados, tenantId: porta.tenantId, companyId: porta.empresa.id, ano },
      update: dados,
    });
  }
  await logAudit({ tenantId: porta.tenantId, userId: porta.userId, action: "contabil.lucros.limite", entityType: "Company", entityId: porta.empresa.id, metadata: { nome: nomeExibicao(porta.empresa), ano } });
  revalidatePath(ROTA);
  return null;
}

/** Os parâmetros da retenção do escritório (limite do mês e alíquota): de quem gere o módulo. */
export async function salvarParametros(_prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return { error: "Entre de novo no Connect." };
  if (!(await podeNoModulo(ctx, MODULO_LUCROS, "gerir"))) return { error: "Só quem gere a Distribuição de lucros muda os parâmetros." };
  const limite = centavosDeTexto(texto(form, "limiteMensal"));
  const aliquota = Number(texto(form, "aliquota").replace(",", "."));
  if (limite === null || limite <= 0) return { error: "Informe o limite do mês." };
  if (!Number.isFinite(aliquota) || aliquota < 0 || aliquota > 100) return { error: "A alíquota vai de 0 a 100%." };
  const dados = { limiteMensal: decimalDeCentavos(limite), aliquota: aliquota.toFixed(2), atualizadoPorId: ctx.userId };
  await getPrisma().distribuicaoLucroParametro.upsert({ where: { tenantId: ctx.tenantId }, create: { ...dados, tenantId: ctx.tenantId }, update: dados });
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "contabil.lucros.parametros", entityType: "DistribuicaoLucroParametro", entityId: ctx.tenantId, metadata: { limiteMensal: dados.limiteMensal, aliquota: dados.aliquota } });
  revalidatePath(ROTA);
  return null;
}

/** Gera o informe anual do sócio e manda pelo portal, como um envio publicado. */
export async function enviarInforme(companyId: string, ano: number, socioChave: string): Promise<ActionState> {
  const porta = await abrirPortaDoContabil(MODULO_LUCROS, "agir", companyId);
  if (!porta.ok) return { error: porta.erro };
  const [pagamentos, parametros] = await Promise.all([pagamentosDoAno(porta.tenantId, porta.empresa.id, ano), parametrosDaRetencao(porta.tenantId)]);
  const doSocio = pagamentos.find((p) => p.socioChave === socioChave);
  if (!doSocio) return { error: "Esse sócio não recebeu lucros no ano." };
  const informe = informeDoSocio(resumoPorMesESocio(pagamentos, parametros), socioChave, ano);
  const empresa = nomeExibicao(porta.empresa);
  const pdf = await pdfDoInforme({
    ano,
    empresa: { nome: empresa, cnpj: porta.empresa.cnpj },
    socio: { nome: doSocio.socioNome, documento: doSocio.socioDocumento },
    ...informe,
    emitidoEm: formatInstantDate(new Date()),
  });
  try {
    await publicarPdfNoPortal({
      tenantId: porta.tenantId,
      userId: porta.userId,
      companyId: porta.empresa.id,
      titulo: `Informe de lucros ${ano} — ${doSocio.socioNome}`,
      corpo: `Segue o informe dos lucros e dividendos pagos por ${empresa} a ${doSocio.socioNome} no ano-calendário de ${ano}, com o imposto retido na fonte.`,
      pdf: { nome: nomeDoInforme(ano, doSocio.socioNome), bytes: pdf },
      pedeAceite: false,
    });
  } catch (err) {
    return { error: err instanceof Error ? err.message : "O informe não foi enviado." };
  }
  await logAudit({ tenantId: porta.tenantId, userId: porta.userId, action: "contabil.lucros.informe", entityType: "Company", entityId: porta.empresa.id, metadata: { nome: doSocio.socioNome, ano, em: saoPauloParts(new Date()).dateKey } });
  revalidatePath(ROTA);
  return null;
}
