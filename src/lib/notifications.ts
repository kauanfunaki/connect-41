import { getPrisma } from "@/lib/prisma";
import type { EntityType } from "@/generated/prisma/enums";
import { sendWebPushToUser } from "@/lib/webPush";
import { linkDaNotificacao } from "@/lib/notificacaoLink";
import { isPrismaUniqueError } from "@/lib/prismaErrors";

export type NotifyInput = {
  /** Id estável opcional para efeitos retomáveis, como os eventos de chamados. */
  deduplicationId?: string;
  tenantId: string;
  type: string;
  message: string;
  entityType?: EntityType;
  entityId?: string;
  /**
   * Quem causou (05/10/2026): o sino mostra a foto dessa pessoa. Só quando é
   * alguém da equipe — alerta automático, cliente e candidato ficam sem.
   */
  actorUserId?: string | null;
};

/** O tamanho da coluna `notifications.message` (`VarChar(255)` no schema). */
export const LIMITE_DA_MENSAGEM = 255;

/**
 * A mensagem do jeito que cabe na coluna (08/10/2026). A Gestão e a varredura
 * do Societário cortavam em 480, e a coluna tem 255: a gravação falhava e a
 * notificação se perdia inteira. Cortar aqui vale para todo aviso; o push do
 * celular, que não tem coluna, continua com o texto todo.
 */
export function mensagemQueCabe(mensagem: string): string {
  const limpa = mensagem.trim();
  if (limpa.length <= LIMITE_DA_MENSAGEM) return limpa;
  return limpa.slice(0, LIMITE_DA_MENSAGEM - 1).trimEnd() + "…";
}

// O mesmo link do sino e da página de notificações — ver src/lib/notificacaoLink.ts.
function buildNotificationUrl(input: NotifyInput): string {
  return linkDaNotificacao(input) ?? "/notificacoes";
}

/**
 * Quem desligou este tipo nas preferências (05/10/2026): a notificação é
 * gravada mesmo assim — religar mostra o histórico —, mas o push não sai.
 * Falhar aqui não pode impedir o aviso: na dúvida, o push sai.
 */
async function quemEscondeuOTipo(tenantId: string, type: string, userIds: string[]): Promise<Set<string>> {
  try {
    const linhas = await getPrisma().notificationHiddenType.findMany({
      where: { tenantId, type, userId: { in: userIds } },
      select: { userId: true },
    });
    return new Set(linhas.map((l) => l.userId));
  } catch (err) {
    console.error("[notifications] preferências", err);
    return new Set();
  }
}

/**
 * O destinatário é do escritório da notificação (05/12/2026, BUG-1103): da casa
 * ou com acesso concedido (o super admin que visita outro escritório). Sem isso,
 * um userId vindo do pedido gravava no sino e mandava push para a pessoa de
 * outro escritório, com o texto deste. Quem chama já devia conferir; aqui é a
 * última barreira, e o aviso para fora do escritório some em silêncio.
 */
export async function destinatarioDoEscritorio(tenantId: string, userId: string): Promise<boolean> {
  if (!tenantId || !userId) return false;
  const prisma = getPrisma();
  const daCasa = await prisma.user.findFirst({ where: { id: userId, tenantId }, select: { technical: true } });
  // O usuário técnico "Integração" da API (FUN-1217) não lê aviso: o chamado que
  // ele abriu avisaria "quem pediu", e ninguém está do outro lado.
  if (daCasa) return !daCasa.technical;
  return !!(await prisma.userTenantAccess.findUnique({ where: { userId_tenantId: { userId, tenantId } }, select: { userId: true } }));
}

export async function notifyUser(userId: string, input: NotifyInput): Promise<void> {
  const prisma = getPrisma();
  if (!(await destinatarioDoEscritorio(input.tenantId, userId))) {
    console.warn("[notifications] destinatário fora do escritório, aviso descartado", { tipo: input.type });
    return;
  }
  try {
  await prisma.notification.create({
    data: {
      ...(input.deduplicationId ? { id: input.deduplicationId } : {}),
      tenantId: input.tenantId,
      userId,
      type: input.type,
      message: mensagemQueCabe(input.message),
      entityType: input.entityType,
      entityId: input.entityId,
      actorUserId: input.actorUserId || null,
    },
  });
  } catch (err) {
    if (input.deduplicationId && isPrismaUniqueError(err)) return;
    throw err;
  }

  if ((await quemEscondeuOTipo(input.tenantId, input.type, [userId])).has(userId)) return;
  await sendWebPushToUser(input.tenantId, userId, {
    title: "Connect",
    body: input.message,
    url: buildNotificationUrl(input),
  });
}

// Notifica todos os usuários ativos vinculados a um setor (ex: ao criar um handoff
// para aquele setor). Não inclui ADMIN/SUPER_ADMIN automaticamente — eles enxergam
// tudo pelas telas normais, notificação direcionada é só para quem "dono" do setor.
export async function notifySector(sectorCode: string, input: NotifyInput): Promise<void> {
  const prisma = getPrisma();
  const users = await prisma.user.findMany({
    where: {
      tenantId: input.tenantId,
      active: true,
      sectors: { some: { sectorCode } },
    },
    select: { id: true },
  });
  if (users.length === 0) return;

  await prisma.notification.createMany({
    data: users.map((u) => ({
      tenantId: input.tenantId,
      userId: u.id,
      type: input.type,
      message: mensagemQueCabe(input.message),
      entityType: input.entityType,
      entityId: input.entityId,
      actorUserId: input.actorUserId || null,
    })),
  });

  const url = buildNotificationUrl(input);
  const semPush = await quemEscondeuOTipo(input.tenantId, input.type, users.map((u) => u.id));
  await Promise.all(
    users
      .filter((u) => !semPush.has(u.id))
      .map((u) => sendWebPushToUser(input.tenantId, u.id, { title: "Connect", body: input.message, url }))
  );
}
