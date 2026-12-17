// Anexar e tirar documento de uma transferência aberta (17/12/2026, FUN-1421):
// a linha no banco, o item da Atividade, a auditoria e o aviso.

import { randomUUID } from "node:crypto";
import type { AuthContext } from "@/lib/auth/context";
import { isFullWrite } from "@/lib/auth/papeis";
import { scopedHandoffWhere } from "@/lib/auth/scope";
import { logAudit } from "@/lib/audit";
import { tituloDaTransferencia } from "@/lib/handoffs";
import { destinatariosDoComentario, podeComentar, podeEditarATransferencia } from "@/lib/handoffTransicoes";
import { notifyUser } from "@/lib/notifications";
import { getPrisma } from "@/lib/prisma";
import type { ArquivoParaGravar } from "@/lib/financeiro/pendencias/armazenamento";
import { armazenamentoDoDrive } from "@/lib/drive/servidor";
import { anexoDaTransferencia, desfazerAnexos, guardarAnexosDaTransferencia } from "./anexos";
import { SO_HA_UM_CONTRATO, nomesDosAnexos } from "./anexosNaTela";

type Recusa = { ok: false; erro: string; naoAchou?: true };

/** Vários arquivos enviados em seguida dão um aviso só: o próximo em menos disto não avisa de novo. */
const ESPERA_DO_AVISO_MS = 2 * 60_000;

export async function anexarNaTransferencia(
  ctx: AuthContext,
  handoffId: string,
  input: { enviados: readonly ArquivoParaGravar[]; dosArquivos: readonly string[] }
): Promise<{ ok: true; ids: string[] } | Recusa> {
  if (!podeComentar(ctx)) return { ok: false, erro: "Quem só lê não anexa." };
  const prisma = getPrisma();
  const handoff = await prisma.handoff.findFirst({
    where: { id: handoffId, ...scopedHandoffWhere(ctx) },
    select: {
      id: true, subject: true, requestedBy: true, entityType: true, entityId: true,
      sectors: { select: { assignees: { select: { userId: true } } } },
      _count: { select: { attachments: true } },
    },
  });
  if (!handoff) return { ok: false, erro: "Transferência não encontrada.", naoAchou: true };

  const guardados = await guardarAnexosDaTransferencia(ctx, {
    ...input,
    companyId: handoff.entityType === "COMPANY" ? handoff.entityId : null,
    jaTem: handoff._count.attachments,
  });
  if (!guardados.ok) return guardados;
  const { anexos } = guardados;
  if (anexos.length === 0) return { ok: false, erro: "Escolha um arquivo." };

  const recente = await prisma.handoffEvent.findFirst({
    where: { tenantId: ctx.tenantId, handoffId: handoff.id, type: "ATTACHED", userId: ctx.userId, createdAt: { gte: new Date(Date.now() - ESPERA_DO_AVISO_MS) } },
    select: { id: true },
  });
  const linhas = anexos.map((a) => ({ id: randomUUID(), tenantId: ctx.tenantId, handoffId: handoff.id, uploadedByUserId: ctx.userId, ...a }));
  try {
    await prisma.$transaction([
      prisma.handoffAttachment.createMany({ data: linhas }),
      prisma.handoffEvent.create({
        data: { tenantId: ctx.tenantId, handoffId: handoff.id, type: "ATTACHED", userId: ctx.userId, body: anexos.map((a) => a.fileName).join("\n") },
      }),
    ]);
  } catch (err) {
    await desfazerAnexos(anexos);
    throw err;
  }
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "handoff.attachment_added",
    entityType: "Handoff",
    entityId: handoff.id,
    metadata: { arquivos: anexos.map((a) => a.fileName) },
  });

  if (!recente) {
    const autor = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } });
    const { comentario } = destinatariosDoComentario({
      autor: ctx.userId,
      requestedBy: handoff.requestedBy,
      responsaveis: handoff.sectors.flatMap((s) => s.assignees.map((a) => a.userId)),
      mencionados: [],
    });
    await Promise.all(
      comentario.map((userId) =>
        notifyUser(userId, {
          tenantId: ctx.tenantId,
          type: "HANDOFF_COMMENT",
          message: `${autor?.name ?? "Alguém"} anexou na transferência "${tituloDaTransferencia(handoff)}": ${nomesDosAnexos(anexos.map((a) => a.fileName))}`.slice(0, 480),
          entityType: undefined,
          entityId: handoff.id,
          actorUserId: ctx.userId,
        })
      )
    );
  }
  return { ok: true, ids: linhas.map((l) => l.id) };
}

type Anexo = NonNullable<Awaited<ReturnType<typeof anexoDaTransferencia>>>;

const podeMexerNoAnexo = (ctx: AuthContext, anexo: Anexo) =>
  podeComentar(ctx) && (anexo.uploadedByUserId === ctx.userId || isFullWrite(ctx.role) || podeEditarATransferencia(ctx, anexo.handoff));

/**
 * Tira um documento: quem anexou, quem responde pelo pedido ou o administrador.
 * A linha sai antes do arquivo. Onde o modelo exigiu o contrato de prestação de
 * serviço, o último contrato não sai (17/12/2026, MEL-1438).
 */
export async function tirarDaTransferencia(ctx: AuthContext, anexoId: string): Promise<{ ok: true; handoffId: string } | Recusa> {
  const anexo = await anexoDaTransferencia(ctx, anexoId);
  if (!anexo) return { ok: false, erro: "Documento não encontrado.", naoAchou: true };
  if (!podeMexerNoAnexo(ctx, anexo)) return { ok: false, erro: "Só quem anexou ou quem pediu a transferência tira o documento." };
  const apagado = await getPrisma().$transaction(async (tx) => {
    if (anexo.handoff.contratoExigido) {
      // A trava é a própria leitura: duas pessoas tirando um contrato cada uma
      // não deixam a transferência sem nenhum.
      const contratos = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM handoff_attachments WHERE handoffId = ${anexo.handoff.id} AND contrato = true FOR UPDATE`;
      if (contratos.length === 1 && contratos[0].id === anexo.id) return null;
    }
    return tx.handoffAttachment.deleteMany({ where: { id: anexo.id, tenantId: ctx.tenantId } });
  });
  if (!apagado) return { ok: false, erro: SO_HA_UM_CONTRATO };
  if (apagado.count === 1) await armazenamentoDoDrive.apagarArquivos([anexo.fileUrl]);
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "handoff.attachment_removed",
    entityType: "Handoff",
    entityId: anexo.handoff.id,
    metadata: { arquivo: anexo.fileName },
  });
  return { ok: true, handoffId: anexo.handoff.id };
}

/** Marca um documento como o contrato de prestação de serviço, para trocar o que foi no pedido (17/12/2026, MEL-1438). */
export async function marcarComoContrato(ctx: AuthContext, anexoId: string): Promise<{ ok: true; handoffId: string } | Recusa> {
  const anexo = await anexoDaTransferencia(ctx, anexoId);
  if (!anexo) return { ok: false, erro: "Documento não encontrado.", naoAchou: true };
  if (!podeMexerNoAnexo(ctx, anexo)) return { ok: false, erro: "Só quem anexou ou quem pediu a transferência marca o contrato." };
  if (!anexo.handoff.contratoExigido) return { ok: false, erro: "Esta transferência não pede o contrato de prestação de serviço." };
  if (anexo.contrato) return { ok: true, handoffId: anexo.handoff.id };
  await getPrisma().handoffAttachment.updateMany({ where: { id: anexo.id, tenantId: ctx.tenantId }, data: { contrato: true } });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "handoff.attachment_contract",
    entityType: "Handoff",
    entityId: anexo.handoff.id,
    metadata: { arquivo: anexo.fileName },
  });
  return { ok: true, handoffId: anexo.handoff.id };
}
