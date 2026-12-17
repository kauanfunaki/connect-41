"use server";

// As ações da área da Controladoria (17/12/2026, FUN-1427 a FUN-1432).

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { getPrisma } from "@/lib/prisma";
import { nomeDeQuemFez, rodarAcao, type ResultadoDaAcao } from "@/lib/honorarios/acesso";
import { gravarReajustesPendentes } from "@/lib/controladoria/reajustesServidor";
import { lerSaidaDoFormulario } from "@/lib/controladoria/saidaDoFormulario";
import { ehMes, mesLongo } from "@/lib/controladoria/datas";
import { pdfDoRelatorio } from "@/lib/controladoria/relatorio";
import { calcularRelatorio } from "@/lib/controladoria/relatorioServidor";
import { diretoriaDoResumo } from "@/lib/societario/paraDiretoriaServidor";
import { sendRelatorioDaControladoriaEmail } from "@/lib/email/sendMail";
import type { Prisma } from "@/generated/prisma/client";

const SEM_PERMISSAO = { ok: false, erro: "Você não tem permissão para isso na Controladoria." } as const;

const idsDeEmpresa = z.array(z.string().uuid()).min(1).max(2000);

export async function gravarReajustes(companyIds: unknown): Promise<ResultadoDaAcao> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { ok: false, erro: "Entre de novo no Connect." };
  if (!(await podeNoModulo(ctx, "controladoria_painel", "ver")) || !(await podeNoModulo(ctx, "controladoria_honorarios", "agir"))) return SEM_PERMISSAO;
  const ids = idsDeEmpresa.safeParse(companyIds);
  if (!ids.success) return { ok: false, erro: "Escolha ao menos uma empresa." };
  const tenantId = ctx.tenantId;
  const r = await rodarAcao(ctx, async () => {
    const { gravados, ignorados } = await gravarReajustesPendentes(tenantId, await nomeDeQuemFez(ctx), ids.data);
    if (gravados > 0) {
      await logAudit({ tenantId, userId: ctx.userId, action: "honorario.contrato.reajuste", entityType: "HonorarioContrato", entityId: "pendentes", metadata: { gravados } });
    }
    const parte = gravados === 1 ? "1 reajuste gravado" : `${gravados} reajustes gravados`;
    return ignorados > 0 ? `${parte}; ${ignorados} já estavam reajustados ou ficaram sem o índice.` : `${parte}.`;
  });
  revalidatePath("/controladoria", "layout");
  revalidatePath("/honorarios", "layout");
  return r;
}

/** A data e o motivo da saída de uma empresa que já está fora da carteira. */
export async function salvarSaida(form: FormData): Promise<ResultadoDaAcao> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { ok: false, erro: "Entre de novo no Connect." };
  if (!(await podeNoModulo(ctx, "controladoria_painel", "agir"))) return SEM_PERMISSAO;
  const tenantId = ctx.tenantId;
  const lida = lerSaidaDoFormulario(form);
  if ("erro" in lida) return { ok: false, erro: lida.erro };
  if (!lida.data) return { ok: false, erro: "Informe quando a empresa saiu." };
  if (!lida.motivo) return { ok: false, erro: "Escolha o motivo da saída." };

  const prisma = getPrisma();
  const companyId = String(form.get("companyId") ?? "");
  const movimentoId = String(form.get("movimentoId") ?? "");
  const empresa = await prisma.company.findFirst({ where: { id: companyId, tenantId }, select: { id: true, name: true, status: true } });
  if (!empresa) return { ok: false, erro: "Empresa não encontrada." };
  const dados = { data: new Date(`${lida.data}T00:00:00Z`), motivo: lida.motivo, observacao: lida.observacao, registradoPorId: ctx.userId };
  if (movimentoId) {
    const r = await prisma.companyMovement.updateMany({ where: { id: movimentoId, tenantId, companyId, tipo: "saida" }, data: dados });
    if (r.count === 0) return { ok: false, erro: "Este registro não existe mais. Atualize a página." };
  } else {
    if (empresa.status === "ACTIVE") return { ok: false, erro: "Esta empresa está ativa. Mude a situação dela no cadastro primeiro." };
    await prisma.companyMovement.create({ data: { tenantId, companyId, tipo: "saida", ...dados } });
  }
  await logAudit({ tenantId, userId: ctx.userId, action: "controladoria.saida.salvar", entityType: "Company", entityId: companyId, metadata: { name: empresa.name, motivo: lida.motivo, data: lida.data } });
  revalidatePath("/controladoria", "layout");
  return { ok: true, mensagem: "Saída registrada." };
}

async function contextoDoRelatorio() {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return null;
  const [pode, honorarios] = await Promise.all([podeNoModulo(ctx, "controladoria_painel", "agir"), podeNoModulo(ctx, "controladoria_honorarios", "ver")]);
  return pode && honorarios ? { ctx, tenantId: ctx.tenantId } : null;
}

export async function salvarComentario(mes: unknown, comentario: unknown): Promise<ResultadoDaAcao> {
  const c = await contextoDoRelatorio();
  if (!c) return SEM_PERMISSAO;
  if (!ehMes(mes) || typeof comentario !== "string") return { ok: false, erro: "Mês inválido." };
  const texto = comentario.trim().slice(0, 4000) || null;
  await getPrisma().controladoriaRelatorio.upsert({
    where: { tenantId_mes: { tenantId: c.tenantId, mes } },
    create: { tenantId: c.tenantId, mes, comentario: texto, atualizadoPorId: c.ctx.userId },
    update: { comentario: texto, atualizadoPorId: c.ctx.userId },
  });
  await logAudit({ tenantId: c.tenantId, userId: c.ctx.userId, action: "controladoria.relatorio.comentario", entityType: "ControladoriaRelatorio", entityId: mes, metadata: { mes } });
  revalidatePath("/controladoria/relatorio");
  return { ok: true, mensagem: "Comentário salvo." };
}

/** Manda o PDF à diretoria e guarda os números como saíram. Só por clique. */
export async function enviarRelatorio(mes: unknown): Promise<ResultadoDaAcao> {
  const c = await contextoDoRelatorio();
  if (!c) return SEM_PERMISSAO;
  if (!ehMes(mes)) return { ok: false, erro: "Mês inválido." };
  const prisma = getPrisma();
  const [diretoria, escritorio, salvo] = await Promise.all([
    diretoriaDoResumo(c.tenantId),
    prisma.tenant.findUnique({ where: { id: c.tenantId }, select: { name: true } }),
    prisma.controladoriaRelatorio.findUnique({ where: { tenantId_mes: { tenantId: c.tenantId, mes } }, select: { comentario: true } }),
  ]);
  if (diretoria.length === 0) return { ok: false, erro: "Ninguém da diretoria foi escolhido para receber. O administrador escolhe em Gestão › Para a diretoria." };
  const pessoas = await prisma.user.findMany({ where: { tenantId: c.tenantId, active: true, id: { in: diretoria.map((p) => p.id) } }, select: { name: true, email: true } });

  const dados = await calcularRelatorio(c.tenantId, mes);
  const pdf = await pdfDoRelatorio(dados, salvo?.comentario ?? null, escritorio?.name ?? "");
  const r = await sendRelatorioDaControladoriaEmail({
    tenantId: c.tenantId,
    para: pessoas.map((p) => ({ nome: p.name, email: p.email })),
    mes: mesLongo(mes),
    comentario: salvo?.comentario ?? null,
    anexo: { nome: `relatorio-controladoria-${mes}.pdf`, conteudo: Buffer.from(pdf) },
  });
  if (!r.ok) return { ok: false, erro: r.erro };
  const receberam = pessoas.map((p) => p.name).filter((n) => !r.falharam.includes(n));
  if (receberam.length === 0) return { ok: false, erro: "O e-mail não saiu para ninguém. Confira o e-mail de envio do escritório." };

  const envio = { dados: dados as Prisma.InputJsonValue, enviadoEm: new Date(), enviadoPara: receberam, enviadoPorId: c.ctx.userId };
  await prisma.controladoriaRelatorio.upsert({ where: { tenantId_mes: { tenantId: c.tenantId, mes } }, create: { tenantId: c.tenantId, mes, ...envio }, update: envio });
  await logAudit({ tenantId: c.tenantId, userId: c.ctx.userId, action: "controladoria.relatorio.enviar", entityType: "ControladoriaRelatorio", entityId: mes, metadata: { mes, pessoas: receberam.length } });
  revalidatePath("/controladoria/relatorio");
  return { ok: true, mensagem: r.falharam.length > 0 ? `Enviado, menos para ${r.falharam.join(", ")}.` : `Enviado para ${receberam.join(", ")}.` };
}
