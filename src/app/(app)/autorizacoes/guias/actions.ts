"use server";

// As guias do mês (Guias pelo Connect, 28/10/2026): marcar e desmarcar como
// paga, e o envio por e-mail (16/12/2026, FUN-1373). Quem edita no Fiscal, como a emissão. A action confere de novo quem
// pode — Server Function aceita POST direto.

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { acessoAsAutorizacoes } from "@/lib/autorizacoes/servidor";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { marcarGuiaComoPaga } from "@/lib/guias/servidor";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { cancelarEnvioAutomatico, confirmarQueChegou, definirAutomatico, enviarGuiaPorEmail, type Feito, type ResultadoDoEnvio } from "@/lib/guias/porEmailServidor";

const ehId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

export async function marcarGuiaComoPagaAction(guiaId: unknown, paga: unknown): Promise<{ ok: true } | { ok: false; erro: string }> {
  const acesso = await acessoAsAutorizacoes(await getAuthContext());
  if (!acesso?.podeEditar) return { ok: false, erro: "Sem permissão para marcar guias." };
  if (!ehId(guiaId) || typeof paga !== "boolean") return { ok: false, erro: "Guia não encontrada." };
  const guia = await getPrisma().guia.findFirst({ where: { id: guiaId, tenantId: acesso.tenantId }, select: { companyId: true } });
  if (!guia) return { ok: false, erro: "Guia não encontrada." };
  // Uma empresa por vez no BPO (21/10/2026): com foco, só mexe nas dele.
  const foraDoFoco = await recusaDoFoco(acesso.ctx, [guia.companyId]);
  if (foraDoFoco) return { ok: false, erro: foraDoFoco };

  const r = await marcarGuiaComoPaga(acesso.tenantId, acesso.ctx.userId!, guiaId, paga);
  if (!r) return { ok: false, erro: "Guia não encontrada." };
  await logAudit({
    tenantId: acesso.tenantId,
    userId: acesso.ctx.userId,
    action: paga ? "autorizacoes.guia_paga" : "autorizacoes.guia_reaberta",
    entityType: "Guia",
    entityId: guiaId,
    metadata: { companyId: r.companyId, guia: r.descricao },
  });
  revalidatePath("/autorizacoes/guias");
  return { ok: true };
}

// ─── O envio por e-mail (16/12/2026, FUN-1373) ───────────────────────────────

const SEM_PERMISSAO = { ok: false as const, erro: "Só a coordenação do setor envia as guias." };

/** Quem envia: a coordenação do setor, na empresa que enxerga e dentro do foco. */
async function acessoAoEnvio(companyIdDe: (tenantId: string) => Promise<string | null | undefined>) {
  const acesso = await acessoAsAutorizacoes(await getAuthContext());
  if (!acesso?.podeEditar || !acesso.ctx.userId) return SEM_PERMISSAO;
  const companyId = await companyIdDe(acesso.tenantId);
  if (!companyId) return { ok: false as const, erro: "Guia não encontrada." };
  const foraDoFoco = await recusaDoFoco(acesso.ctx, [companyId]);
  if (foraDoFoco) return { ok: false as const, erro: foraDoFoco };
  return { ok: true as const, tenantId: acesso.tenantId, userId: acesso.ctx.userId, escopo: await scopedCompanyWhere(acesso.ctx) };
}

const empresaDaGuia = (guiaId: string) => async (tenantId: string) =>
  (await getPrisma().guia.findFirst({ where: { id: guiaId, tenantId }, select: { companyId: true } }))?.companyId;

export type OpcoesDoEnvio = { reenvioDe?: string | null; soQuemFalta?: boolean; pdfConferido?: boolean };

/**
 * Envia uma guia. O lote da tela chama uma por vez: cada e-mail tem a resposta
 * dele, e fechar a janela no meio só deixa o resto na fila. Sem `revalidatePath`
 * aqui: a tela se atualiza uma vez, no fim do lote.
 */
export async function enviarGuiaAction(guiaId: unknown, opcoes: OpcoesDoEnvio = {}): Promise<ResultadoDoEnvio> {
  if (!ehId(guiaId)) return { ok: false, erro: "Guia não encontrada." };
  const reenvioDe = ehId(opcoes?.reenvioDe) ? opcoes.reenvioDe : null;
  const a = await acessoAoEnvio(empresaDaGuia(guiaId));
  if (!a.ok) return a;
  return enviarGuiaPorEmail({
    tenantId: a.tenantId,
    userId: a.userId,
    escopo: a.escopo,
    guiaId,
    reenvioDe,
    soQuemFalta: opcoes?.soQuemFalta === true,
    pdfConferido: opcoes?.pdfConferido === true,
  });
}

export async function cancelarEnvioAction(guiaId: unknown): Promise<Feito> {
  if (!ehId(guiaId)) return { ok: false, erro: "Guia não encontrada." };
  const a = await acessoAoEnvio(empresaDaGuia(guiaId));
  if (!a.ok) return a;
  const r = await cancelarEnvioAutomatico({ tenantId: a.tenantId, userId: a.userId, escopo: a.escopo, guiaId });
  revalidatePath("/autorizacoes/guias");
  return r;
}

export async function confirmarQueChegouAction(envioId: unknown): Promise<Feito> {
  if (!ehId(envioId)) return { ok: false, erro: "Envio não encontrado." };
  const a = await acessoAoEnvio(async (tenantId) => (await getPrisma().guiaEnvio.findFirst({ where: { id: envioId, tenantId }, select: { guia: { select: { companyId: true } } } }))?.guia.companyId);
  if (!a.ok) return a;
  const r = await confirmarQueChegou({ tenantId: a.tenantId, userId: a.userId, escopo: a.escopo, envioId });
  revalidatePath("/autorizacoes/guias");
  return r;
}

export async function definirEnvioAutomaticoAction(companyId: unknown, ligar: unknown): Promise<Feito> {
  if (!ehId(companyId) || typeof ligar !== "boolean") return { ok: false, erro: "Empresa não encontrada." };
  const a = await acessoAoEnvio(async () => companyId);
  if (!a.ok) return a;
  const r = await definirAutomatico({ tenantId: a.tenantId, userId: a.userId, escopo: a.escopo, companyId, ligar });
  revalidatePath("/autorizacoes/guias");
  return r;
}
