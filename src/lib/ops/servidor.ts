import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { podeNoModulo, type NivelNoModulo } from "@/lib/auth/modulo";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { mensagemQueCabe } from "@/lib/notifications";
import { sendWebPushToUser } from "@/lib/webPush";
import { isSubscriptionReadOnly } from "@/lib/subscription-policy";
import { configDoHelpdesk } from "@/lib/chamados/contexto";
import { whereVisivel } from "@/lib/chamados/consultas";
import { getConnection } from "@/lib/github/store";
import { MODULO_OPS, diaEmSaoPaulo, periodoDoDia, type FiltrosOps, eventoSchema } from "./regras";
import type { PainelOps } from "./tipos";
import type { OpsEvent } from "@/generated/prisma/client";
import { ultimoEventoPorRobo } from "./ultimoEvento";
import { ESCOPO_DO_OPS, espelharTokenDoOps } from "@/lib/chaves-api/ops";
import { ipPermitido, lerIps } from "@/lib/chaves-api/regras";
import { ipDosCabecalhos } from "@/lib/auditoria/origem";

export class ErroOps extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export async function acessoOps(nivel: NivelNoModulo = "ver") {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) throw new ErroOps("Entre novamente para continuar.", 401);
  if (!await podeNoModulo(ctx, MODULO_OPS, nivel)) throw new ErroOps("Orquestrador indisponível para este acesso.", 403);
  return ctx;
}

// Nunca devolve tokenHash ao navegador; a chave aparece só ao ser gerada.
const camposWatcher = {
  ownerId: true, owner: { select: { name: true } },
  slug: true, name: true, description: true, client: true, folderInput: true, folderOutput: true, repository: true,
  isActive: true, version: true, lastHeartbeatAt: true, instabilityReportedAt: true,
  instabilityReportedBy: true, instabilityNote: true, instabilityTicketId: true,
  tokenHash: true,
} satisfies Prisma.OpsWatcherSelect;

export async function painelOps(ctx: AuthContext, filtros: FiltrosOps): Promise<PainelOps> {
  const db = getPrisma(), tenantId = ctx.tenantId, pageSize = 50;
  const agora = new Date(), hoje = periodoDoDia(diaEmSaoPaulo(agora));
  const dono = filtros.mine ? { ownerId: ctx.userId } : {};
  const where: Prisma.OpsEventWhereInput = {
    tenantId, ...(filtros.watcher ? { watcherSlug: filtros.watcher } : {}),
    ...(filtros.mine ? { watcher: dono } : {}),
    ...(filtros.status ? { status: filtros.status } : {}),
    ...(filtros.date ? { processedAt: periodoDoDia(filtros.date) } : {}),
  };
  const [watchers, contagens, total, ultimos] = await Promise.all([
    db.opsWatcher.findMany({ where: { tenantId, ...dono }, select: camposWatcher, orderBy: [{ isActive: "desc" }, { name: "asc" }] }),
    db.opsEvent.groupBy({ by: ["watcherSlug", "status"], where: { tenantId, processedAt: hoje, ...(filtros.mine ? { watcher: dono } : {}) }, _count: { _all: true } }),
    db.opsEvent.count({ where }),
    ultimoEventoPorRobo(db, tenantId),
  ]);
  const ultimosDosRobos = watchers.flatMap(w => { const e = ultimos.get(w.slug); return e ? [e] : []; });
  const gestor = await podeNoModulo(ctx, MODULO_OPS, "gerir");
  const page = Math.min(filtros.page, Math.max(1, Math.ceil(total / pageSize)));
  const events = await db.opsEvent.findMany({ where, include: { watcher: { select: { name: true } } },
    orderBy: [{ processedAt: "desc" }, { id: "desc" }], take: pageSize, skip: (page - 1) * pageSize });
  const nomes = new Map(watchers.map(w => [w.slug, w.name]));
  const autores = [...new Set([...watchers.flatMap(w => w.instabilityReportedBy ? [w.instabilityReportedBy] : []), ...[...events, ...ultimosDosRobos].flatMap(e => e.dismissedBy ? [e.dismissedBy] : [])])];
  const usuarios = autores.length ? await db.user.findMany({ where: { tenantId, id: { in: autores } }, select: { id: true, name: true } }) : [];
  const nomesDeUsuarios = new Map(usuarios.map(u => [u.id, u.name]));
  const serializarEvento = (e: (typeof events)[number] | OpsEvent) => ({
    id: e.id, watcherSlug: e.watcherSlug, watcherName: nomes.get(e.watcherSlug) ?? e.watcherSlug,
    filename: e.filename, filenameRenamed: e.filenameRenamed, status: e.status as "SUCCESS" | "ERROR" | "WARNING",
    errorMessage: e.errorMessage, client: e.client, processedAt: e.processedAt.toISOString(),
    dismissedAt: e.dismissedAt?.toISOString() ?? null, dismissedByName: e.dismissedBy ? nomesDeUsuarios.get(e.dismissedBy) ?? "Equipe Tech" : null,
  });
  const counts = new Map<string, { total: number; success: number; error: number }>();
  const summary = { total: 0, success: 0, error: 0, warning: 0, successRate: null as number | null };
  for (const c of contagens) {
    const n = c._count._all, w = counts.get(c.watcherSlug) ?? { total: 0, success: 0, error: 0 };
    w.total += n; summary.total += n;
    if (c.status === "SUCCESS") { w.success += n; summary.success += n; }
    if (c.status === "ERROR") { w.error += n; summary.error += n; }
    if (c.status === "WARNING") summary.warning += n;
    counts.set(c.watcherSlug, w);
  }
  summary.successRate = summary.total ? Math.round(summary.success / summary.total * 1000) / 10 : null;
  return {
    summary, total, page, pageSize, serverTime: agora.toISOString(), events: events.map(serializarEvento),
    owners: gestor ? await responsaveisOps(ctx.tenantId) : [],
    repositorios: gestor ? await repositoriosDoEscritorio(ctx.tenantId) : [],
    watchers: watchers.map(w => ({
      ownerId: w.ownerId, ownerName: w.owner?.name ?? null,
      slug: w.slug, name: w.name, description: w.description, client: w.client, folderInput: w.folderInput, folderOutput: w.folderOutput,
      repository: w.repository, isActive: w.isActive, version: w.version, hasToken: !!w.tokenHash, lastHeartbeatAt: w.lastHeartbeatAt?.toISOString() ?? null,
      lastEvent: ultimos.has(w.slug) ? serializarEvento(ultimos.get(w.slug) as OpsEvent) : null,
      totalToday: counts.get(w.slug)?.total ?? 0, successToday: counts.get(w.slug)?.success ?? 0, errorToday: counts.get(w.slug)?.error ?? 0,
      instabilityReportedAt: w.instabilityReportedAt?.toISOString() ?? null, instabilityNote: w.instabilityNote,
      instabilityReportedByName: w.instabilityReportedBy ? nomesDeUsuarios.get(w.instabilityReportedBy) ?? "Equipe Tech" : null,
      instabilityTicketId: w.instabilityTicketId,
    })),
  };
}

/** `origem: "api_key"`: a chave do escritório (c41k_) com o escopo ops:* (fase 5 da API, FUN-1220). */
export type CredencialAutenticadaOps = { tenantId: string; slug: string | null; tokenHash: string; compartilhado: boolean; credentialId?: string; origem?: "api_key" };

/**
 * A chave do escritório com o escopo ops:* no /api/ops (08/12/2026, fase 5 da
 * API, FUN-1220, "a chave única"): a mesma régua do token compartilhado do Ops
 * (escritório ativo, assinatura em dia, módulo ligado, automação ativa), mais a
 * da chave (revogada, vencida, lista de IPs). Vale como compartilhada, conferida
 * de novo pela trava em `validarTokenCompartilhado`.
 */
async function autenticarChaveNoOps(request: Request, chave: string, slug?: string): Promise<CredencialAutenticadaOps> {
  const db = getPrisma();
  const keyHash = hashToken(chave);
  const k = await db.apiKey.findUnique({
    where: { keyHash },
    select: { id: true, tenantId: true, scopes: true, revokedAt: true, expiresAt: true, allowedIps: true, tenant: { select: { active: true, subscription: { select: { status: true } } } } },
  });
  if (!k || k.revokedAt || (k.expiresAt && k.expiresAt.getTime() <= Date.now()) || !k.scopes.split(",").includes(ESCOPO_DO_OPS)) {
    throw new ErroOps("Token da automação inválido.", 401);
  }
  if (!ipPermitido(ipDosCabecalhos(request.headers), lerIps(k.allowedIps))) throw new ErroOps("O IP desta chamada não está na lista da chave.", 403);
  if (!k.tenant.active || isSubscriptionReadOnly(k.tenant.subscription?.status) || !await isModuleEnabled(k.tenantId, MODULO_OPS)) {
    throw new ErroOps("Recebimento indisponível neste escritório.", 403);
  }
  if (slug) {
    const watcher = await db.opsWatcher.findUnique({ where: { tenantId_slug: { tenantId: k.tenantId, slug } }, select: { isActive: true } });
    if (!watcher?.isActive) throw new ErroOps("Token da automação inválido.", 401);
  }
  return { tenantId: k.tenantId, slug: slug ?? null, tokenHash: keyHash, compartilhado: true, credentialId: k.id, origem: "api_key" };
}

export async function autenticarWatcher(request: Request, slug?: string): Promise<CredencialAutenticadaOps> {
  const chaveDoEscritorio = request.headers.get("authorization")?.match(/^Bearer (c41[kt]_[a-f0-9]{64})$/)?.[1];
  if (chaveDoEscritorio) return autenticarChaveNoOps(request, chaveDoEscritorio, slug);
  const token = request.headers.get("authorization")?.match(/^Bearer (ops_[a-f0-9]{64})$/)?.[1];
  if (!token) throw new ErroOps("Token da automação inválido.", 401);
  const db = getPrisma();
  const tokenHash = hashToken(token);
  const include = { tenant: { select: { active: true, subscription: { select: { status: true } } } } } as const;
  const adicional = await db.opsApiKey.findUnique({ where: { tokenHash }, include });
  const credencial = adicional ?? await db.opsApiCredential.findUnique({ where: { tokenHash }, include });
  if (credencial) {
    if (!credencial.tenant.active || isSubscriptionReadOnly(credencial.tenant.subscription?.status) || !await isModuleEnabled(credencial.tenantId, MODULO_OPS)) {
      throw new ErroOps("Recebimento indisponível neste escritório.", 403);
    }
    if (slug) {
      const watcher = await db.opsWatcher.findUnique({ where: { tenantId_slug: { tenantId: credencial.tenantId, slug } }, select: { isActive: true } });
      if (!watcher?.isActive) throw new ErroOps("Token da automação inválido.", 401);
    }
    return { tenantId: credencial.tenantId, slug: slug ?? null, tokenHash, compartilhado: true, ...(adicional ? { credentialId: adicional.id } : {}) };
  }
  const w = await db.opsWatcher.findUnique({ where: { tokenHash: hashToken(token) },
    include: { tenant: { select: { active: true, subscription: { select: { status: true } } } } } });
  if (!w || !w.isActive || (slug && w.slug !== slug)) throw new ErroOps("Token da automação inválido.", 401);
  if (!w.tenant.active || isSubscriptionReadOnly(w.tenant.subscription?.status) || !await isModuleEnabled(w.tenantId, MODULO_OPS)) {
    throw new ErroOps("Recebimento indisponível neste escritório.", 403);
  }
  return { tenantId: w.tenantId, slug: w.slug, tokenHash, compartilhado: false };
}

export function exigirAtualizacao(count: number) {
  if (count !== 1) throw new ErroOps("A automação mudou em outra aba. Atualize e tente novamente.", 409);
}

export async function gerarToken(ctx: AuthContext, slug: string, version: number, revogar = false) {
  const token = revogar ? null : `ops_${randomBytes(32).toString("hex")}`;
  const r = await getPrisma().opsWatcher.updateMany({ where: { tenantId: ctx.tenantId, slug, version },
    data: { tokenHash: token ? hashToken(token) : null, version: { increment: 1 }, lastHeartbeatAt: null } });
  exigirAtualizacao(r.count);
  return { token };
}

export async function gerarTokenCompartilhado(ctx: AuthContext, version: number, revogar = false) {
  if (!ctx.tenantId) throw new ErroOps("Entre novamente para continuar.", 401);
  const db = getPrisma(), tenantId = ctx.tenantId;
  const token = revogar ? null : `ops_${randomBytes(32).toString("hex")}`;
  const hash = token ? hashToken(token) : null;
  const atual = await db.opsApiCredential.findUnique({ where: { tenantId }, select: { version: true, tokenHash: true } });
  if (!atual) {
    if (version !== 0 || revogar) throw new ErroOps("A credencial mudou em outra aba. Atualize e tente novamente.", 409);
    try {
      await db.opsApiCredential.create({ data: { tenantId, tokenHash: hash, version: 1 } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw new ErroOps("A credencial mudou em outra aba. Atualize e tente novamente.", 409);
      throw err;
    }
  } else {
    const r = await db.opsApiCredential.updateMany({ where: { tenantId, version, ...(revogar ? { tokenHash: { not: null } } : {}) },
      data: { tokenHash: hash, version: { increment: 1 } } });
    exigirAtualizacao(r.count);
  }
  // A cópia na tela da API (fase 5 da API, FUN-1220): a antiga para, a nova nasce.
  await espelharTokenDoOps(tenantId, atual?.tokenHash ?? null, hash, "Ops Center (chave do escritório)");
  return { token, hasToken: !revogar, version: version + 1 };
}

/**
 * A chave ainda vale? Lida **pela trava** (BUG-1154, 07/12/2026): um `findFirst` depois do `FOR UPDATE`
 * enxerga a foto do começo da transação, e a revogação feita enquanto esta esperava a trava passava.
 */
export async function validarTokenCompartilhado(tx: Prisma.TransactionClient, w: CredencialAutenticadaOps) {
  if (w.origem === "api_key") {
    // A chave do escritório com ops:* (fase 5 da API): pela mesma trava, a revogação e o vencimento valem na hora.
    const [k] = await tx.$queryRaw<{ keyHash: string; revokedAt: Date | null; expiresAt: Date | null }[]>`SELECT keyHash, revokedAt, expiresAt FROM api_keys WHERE tenantId = ${w.tenantId} AND id = ${w.credentialId ?? ""} FOR UPDATE`;
    if (!k || k.keyHash !== w.tokenHash || k.revokedAt || (k.expiresAt && new Date(k.expiresAt).getTime() <= Date.now())) throw new ErroOps("Token revogado.", 401);
    return;
  }
  const [key] = w.credentialId
    ? await tx.$queryRaw<{ tokenHash: string | null }[]>`SELECT tokenHash FROM ops_api_keys WHERE tenantId = ${w.tenantId} AND id = ${w.credentialId} FOR UPDATE`
    : await tx.$queryRaw<{ tokenHash: string | null }[]>`SELECT tokenHash FROM ops_api_credentials WHERE tenantId = ${w.tenantId} FOR UPDATE`;
  if (!key?.tokenHash || key.tokenHash !== w.tokenHash) throw new ErroOps("Token revogado.", 401);
}

export async function conferirChamado(ctx: AuthContext, ticketId: string) {
  const config = await configDoHelpdesk(ctx.tenantId);
  const chamado = await getPrisma().helpdeskTicket.findFirst({ where: { AND: [whereVisivel({ ctx, config }), { id: ticketId }] }, select: { id: true } });
  if (!chamado) throw new ErroOps("Chamado não encontrado ou indisponível para seu acesso.", 404);
}

/**
 * Os repositórios selecionados na integração do GitHub, pelo nome completo: a
 * lista do app e, desde 03/12/2026 (funcionalidade-1015), as sugestões do
 * campo de repositório do site e do robô.
 */
export async function repositoriosDoEscritorio(tenantId: string) {
  const conexao = await getConnection(tenantId);
  if (!conexao) return [];
  const repos = await getPrisma().githubRepository.findMany({ where: { tenantId, connectionId: conexao.id, selected: true }, select: { fullName: true }, orderBy: { fullName: "asc" } });
  return repos.map(r => r.fullName);
}

export async function responsaveisOps(tenantId: string) {
  const setores = (await setoresDoModulo(tenantId, MODULO_OPS)) ?? ["tech"];
  return getPrisma().user.findMany({ where: { tenantId, active: true, OR: [
    { role: { in: ["ADMIN", "SUPER_ADMIN", "READONLY"] } }, { sectors: { some: { sectorCode: { in: setores } } } },
  ] }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

export async function conferirResponsavel(tenantId: string, ownerId: string | null) {
  if (ownerId && !(await responsaveisOps(tenantId)).some(u => u.id === ownerId)) {
    throw new ErroOps("Escolha um responsável ativo com acesso ao setor do Orquestrador.");
  }
}

/** O intervalo mínimo entre dois avisos de erro da mesma automação para o dono (MEL-1351). */
export const INTERVALO_ENTRE_AVISOS_DE_ERRO_MS = 10 * 60_000;

export async function receberEvento(w: CredencialAutenticadaOps, input: unknown) {
  const dados = eventoSchema.parse(input);
  if (w.slug && dados.watcherSlug !== w.slug) throw new ErroOps("O token pertence a outra automação.", 403);
  const db = getPrisma(), { eventId, watcherSlug, processedAt, ...campos } = dados;
  const payloadHash = hashToken(JSON.stringify(dados));
  const chave = { tenantId: w.tenantId, watcherSlug, eventId };
  try {
    const resultado = await db.$transaction(async tx => {
      // Serializa com troca do dono, desativação e revogação da chave usada.
      await tx.$queryRaw`SELECT slug FROM ops_watchers WHERE tenantId = ${w.tenantId} AND slug = ${watcherSlug} FOR UPDATE`;
      const atual = await tx.opsWatcher.findUnique({ where: { tenantId_slug: { tenantId: w.tenantId, slug: watcherSlug } } });
      if (w.compartilhado) await validarTokenCompartilhado(tx, w);
      if (!atual?.isActive || (!w.compartilhado && atual.tokenHash !== w.tokenHash)) throw new ErroOps("Token revogado.", 401);
      const evento = await tx.opsEvent.create({ data: { ...chave, ...campos, payloadHash, processedAt: processedAt ? new Date(processedAt) : new Date() } });
      const dono = atual.ownerId && campos.status === "ERROR" ? await tx.user.findFirst({ where: { tenantId: w.tenantId, id: atual.ownerId, active: true }, select: { id: true } }) : null;
      // Um aviso por automação a cada INTERVALO_ENTRE_AVISOS_DE_ERRO_MS (MEL-1351): o robô
      // com problema não enche o sino e o celular com um aviso por erro. O evento fica
      // gravado e aparece no Orquestrador; passado o intervalo, um erro novo avisa de novo.
      const avisadoHaPouco = dono
        ? await tx.notification.findFirst({ where: { tenantId: w.tenantId, userId: dono.id, type: "OPS_AUTOMACAO_ERRO", entityId: watcherSlug, createdAt: { gte: new Date(Date.now() - INTERVALO_ENTRE_AVISOS_DE_ERRO_MS) } }, select: { id: true } })
        : null;
      const owner = avisadoHaPouco ? null : dono;
      const message = `Erro na automação ${atual.name}. Confira o Orquestrador.`;
      // Evento e aviso no sino são confirmados juntos. Retransmissões não criam outro aviso.
      if (owner) await tx.notification.create({ data: { tenantId: w.tenantId, userId: owner.id, type: "OPS_AUTOMACAO_ERRO", entityId: watcherSlug, message: mensagemQueCabe(message) } });
      return { id: evento.id, ownerId: owner?.id, message };
    });
    if (resultado.ownerId) {
      try {
        const oculto = await db.notificationHiddenType.findUnique({ where: { userId_tenantId_type: { tenantId: w.tenantId, userId: resultado.ownerId, type: "OPS_AUTOMACAO_ERRO" } } });
        if (!oculto) await sendWebPushToUser(w.tenantId, resultado.ownerId, { title: "Connect", body: resultado.message, url: `/ops?watcher=${encodeURIComponent(watcherSlug)}&status=ERROR` });
      } catch { console.warn("[ops] Aviso salvo no sino; push indisponível."); }
    }
    return { id: resultado.id, duplicate: false };
  } catch (err) {
    if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") throw err;
    const existente = await db.opsEvent.findUnique({ where: { tenantId_watcherSlug_eventId: chave } });
    if (!existente || existente.payloadHash !== payloadHash) throw new ErroOps("eventId já recebido com conteúdo diferente. Preserve o identificador apenas nas retransmissões da mesma tentativa.", 409);
    return { id: existente.id, duplicate: true };
  }
}
