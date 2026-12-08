import { lookup } from "node:dns/promises";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { isFullWrite, type AuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { notifyUser } from "@/lib/notifications";
import { ErroApi } from "@/lib/api-v1/erros";
import { MODULO_API_ESCRITA } from "@/lib/chaves-api/regras";
import { limitesDoEscritorio } from "@/lib/api-v1/limitesDoPlanoServidor";
import { assinar, novoSegredo } from "./assinatura";
import { dadosDaEmpresa, dadosDoDocumentoFiscal, esquecerWebhooksDoEscritorio } from "./eventos";
import {
  DIAS_DO_REGISTRO, DIAS_FALHANDO_PARA_DESLIGAR, EVENTO_DE_TESTE, TEMPO_DA_ENTREGA_MS, corpoDaEntrega, desfechoDaResposta,
  endpointSchema, gravarEventos, ipInterno, lerEndereco, lerEventos, pistaDoSegredo, proximaTentativa, resumoDaResposta, resumoDoEvento,
  situacaoDoEndpoint, type EndpointListado, type EntregaListada, type StatusDaEntrega,
} from "./regras";

// Os webhooks de saída no banco (08/12/2026, fase 3 da API, FUN-1218): o cadastro
// pela tela de Administração › Integrações › API › Webhooks (só o administrador,
// com o módulo API (escrita) — webhooks são do plano de cima) e a rotina de
// minuto em minuto, que varre as empresas e os documentos fiscais, distribui os
// eventos para os endpoints que os assinam e faz as entregas com retentativa.
// Nunca vai para log o segredo, o corpo da entrega nem a resposta inteira.

const base = () => (process.env.APP_PUBLIC_URL?.trim() || "https://app.useconnect.com.br").replace(/\/$/, "");

function exigirAdministrador(ctx: AuthContext): string {
  if (!ctx.userId || !ctx.tenantId) throw new ErroApi("unauthenticated", "Entre novamente para continuar.");
  if (!isFullWrite(ctx.role)) throw new ErroApi("forbidden", "Só o administrador do escritório cuida dos webhooks.");
  return ctx.tenantId;
}

async function exigirModulo(tenantId: string) {
  if (!(await isModuleEnabled(tenantId, MODULO_API_ESCRITA))) {
    throw new ErroApi("forbidden", "Os webhooks são do módulo API (escrita), desligado neste escritório. Ligue em Setores e módulos.");
  }
}

/**
 * O endereço resolve para a internet? O nome que aponta para a rede interna é
 * recusado — no cadastro e antes de cada entrega (o DNS pode mudar depois).
 */
export async function conferirDestino(url: string): Promise<{ ok: true } | { ok: false; motivo: string }> {
  const lido = lerEndereco(url);
  if (!lido.ok) return lido;
  try {
    const enderecos = await lookup(lido.host, { all: true, verbatim: true });
    if (!enderecos.length) return { ok: false, motivo: "O nome do endereço não resolve." };
    if (enderecos.some((e) => ipInterno(e.address))) return { ok: false, motivo: "O endereço aponta para uma rede interna." };
    return { ok: true };
  } catch {
    return { ok: false, motivo: "O nome do endereço não resolve." };
  }
}

// ── O cadastro ───────────────────────────────────────────────────────────────

const camposDoEndpoint = {
  id: true, name: true, url: true, secretHint: true, events: true, active: true, disabledReason: true, failingSince: true, createdAt: true,
} as const;

export async function listarEndpoints(ctx: AuthContext): Promise<EndpointListado[]> {
  const tenantId = exigirAdministrador(ctx);
  const db = getPrisma();
  const lista = await db.webhookEndpoint.findMany({ where: { tenantId }, select: camposDoEndpoint, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 100 });
  const desde = new Date(Date.now() - DIAS_DO_REGISTRO * 864e5);
  const contas = lista.length
    ? await db.webhookDelivery.groupBy({ by: ["endpointId", "status"], where: { tenantId, endpointId: { in: lista.map((e) => e.id) }, createdAt: { gte: desde } }, _count: { _all: true } })
    : [];
  return lista.map((e) => {
    const conta = (s: StatusDaEntrega) => contas.find((c) => c.endpointId === e.id && c.status === s)?._count._all ?? 0;
    return {
      id: e.id, name: e.name, url: e.url, secretHint: e.secretHint, events: lerEventos(e.events), situacao: situacaoDoEndpoint(e),
      disabledReason: e.disabledReason, failingSince: e.failingSince?.toISOString() ?? null, createdAt: e.createdAt.toISOString(),
      entregas: { entregues: conta("entregue"), pendentes: conta("pendente"), falharam: conta("falhou") },
    };
  });
}

/** Cadastra o endpoint e devolve o segredo em claro, uma única vez. */
export async function criarEndpoint(ctx: AuthContext, raw: unknown): Promise<{ segredo: string; id: string }> {
  const tenantId = exigirAdministrador(ctx);
  await exigirModulo(tenantId);
  const parsed = endpointSchema.safeParse(raw);
  if (!parsed.success) throw new ErroApi("validation_error", parsed.error.issues[0].message);
  const { name, url, events } = parsed.data;
  const destino = await conferirDestino(url);
  if (!destino.ok) throw new ErroApi("validation_error", destino.motivo);
  const db = getPrisma();
  // O teto do plano da assinatura (fase 4, FUN-1219); sem plano, o de sempre.
  const teto = (await limitesDoEscritorio(tenantId)).webhooks;
  if ((await db.webhookEndpoint.count({ where: { tenantId } })) >= teto) {
    throw new ErroApi("validation_error", teto === 0 ? "O plano do escritório não inclui webhooks." : `O escritório já tem ${teto} webhooks, o teto do plano. Exclua um que não usa mais.`);
  }
  const segredo = novoSegredo();
  const criado = await db.webhookEndpoint.create({
    data: { tenantId, name, url, events: gravarEventos(events), secretEnc: encryptSecret(segredo), secretHint: pistaDoSegredo(segredo), createdById: ctx.userId },
    select: { id: true },
  });
  esquecerWebhooksDoEscritorio(tenantId);
  await logAudit({ tenantId, userId: ctx.userId, action: "webhook.create", entityType: "WebhookEndpoint", entityId: criado.id, metadata: { nome: name, host: new URL(url).host, eventos: events.join(",") } });
  return { segredo, id: criado.id };
}

async function endpointDoEscritorio(tenantId: string, id: string) {
  const e = await getPrisma().webhookEndpoint.findFirst({ where: { id, tenantId }, select: { ...camposDoEndpoint, secretEnc: true } });
  if (!e) throw new ErroApi("not_found", "Webhook não encontrado.");
  return e;
}

/** Pausar ou retomar. Retomar zera a contagem de falhas: as entregas novas recomeçam. */
export async function ligarEndpoint(ctx: AuthContext, id: string, ativo: boolean): Promise<void> {
  const tenantId = exigirAdministrador(ctx);
  if (ativo) await exigirModulo(tenantId);
  const atual = await endpointDoEscritorio(tenantId, id);
  if (atual.active === ativo) return;
  if (ativo) {
    const destino = await conferirDestino(atual.url);
    if (!destino.ok) throw new ErroApi("validation_error", destino.motivo);
  }
  await getPrisma().webhookEndpoint.updateMany({
    where: { id, tenantId },
    data: ativo ? { active: true, disabledAt: null, disabledReason: null, failingSince: null } : { active: false, disabledAt: new Date(), disabledReason: "Pausado pelo administrador." },
  });
  esquecerWebhooksDoEscritorio(tenantId);
  await logAudit({ tenantId, userId: ctx.userId, action: "webhook.update", entityType: "WebhookEndpoint", entityId: id, metadata: { nome: atual.name, ativo } });
}

/** Exclui o endpoint e o registro das entregas dele. */
export async function excluirEndpoint(ctx: AuthContext, id: string): Promise<void> {
  const tenantId = exigirAdministrador(ctx);
  const atual = await endpointDoEscritorio(tenantId, id);
  await getPrisma().webhookEndpoint.deleteMany({ where: { id, tenantId } });
  esquecerWebhooksDoEscritorio(tenantId);
  await logAudit({ tenantId, userId: ctx.userId, action: "webhook.delete", entityType: "WebhookEndpoint", entityId: id, metadata: { nome: atual.name, host: new URL(atual.url).host } });
}

export type ResultadoDoEnvio = { ok: boolean; codigo: number | null; duracaoMs: number; resposta: string };

/** Um POST assinado, sem seguir redirecionamento, com 10 segundos de prazo. */
async function enviar(url: string, segredo: string, tipo: string, entregaId: string, corpo: string): Promise<ResultadoDoEnvio> {
  const destino = await conferirDestino(url);
  if (!destino.ok) return { ok: false, codigo: null, duracaoMs: 0, resposta: destino.motivo };
  const t = Math.floor(Date.now() / 1000);
  const inicio = Date.now();
  try {
    const r = await fetch(url, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(TEMPO_DA_ENTREGA_MS),
      headers: {
        "Content-Type": "application/json", "User-Agent": "Connect-Webhooks/1", "Connect-Event": tipo, "Connect-Delivery": entregaId,
        "Connect-Signature": assinar(segredo, t, corpo),
      },
      body: corpo,
    });
    const texto = resumoDaResposta(await r.text().catch(() => ""));
    return { ok: desfechoDaResposta(r.status) === "entregue", codigo: r.status, duracaoMs: Date.now() - inicio, resposta: texto };
  } catch (err) {
    const motivo = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError") ? "Sem resposta em 10 segundos." : "Não conectou ao endereço.";
    return { ok: false, codigo: null, duracaoMs: Date.now() - inicio, resposta: motivo };
  }
}

/** O botão "Testar": um evento `ping` assinado, na hora, sem entrar no registro. */
export async function testarEndpoint(ctx: AuthContext, id: string): Promise<ResultadoDoEnvio> {
  const tenantId = exigirAdministrador(ctx);
  const e = await endpointDoEscritorio(tenantId, id);
  const entregaId = `teste_${Date.now().toString(36)}`;
  const corpo = JSON.stringify({ id: `evt_${entregaId}`, type: EVENTO_DE_TESTE, createdAt: new Date().toISOString(), data: { message: "Teste do webhook do Connect." } });
  const r = await enviar(e.url, decryptSecret(e.secretEnc), EVENTO_DE_TESTE, entregaId, corpo);
  await logAudit({ tenantId, userId: ctx.userId, action: "webhook.test", entityType: "WebhookEndpoint", entityId: id, ok: r.ok, metadata: { nome: e.name, codigo: r.codigo ?? "sem resposta" } });
  return r;
}

/** As últimas entregas do endpoint, as mais novas primeiro. */
export async function listarEntregas(ctx: AuthContext, endpointId: string): Promise<EntregaListada[]> {
  const tenantId = exigirAdministrador(ctx);
  await endpointDoEscritorio(tenantId, endpointId);
  const linhas = await getPrisma().webhookDelivery.findMany({
    where: { tenantId, endpointId }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 50,
    select: {
      id: true, status: true, attempts: true, lastStatusCode: true, lastDurationMs: true, lastResponse: true, lastAttemptAt: true, nextAttemptAt: true, createdAt: true,
      event: { select: { type: true, data: true } },
    },
  });
  return linhas.map((l) => ({
    id: l.id, evento: l.event.type, status: (l.status as StatusDaEntrega), tentativas: l.attempts, codigo: l.lastStatusCode, duracaoMs: l.lastDurationMs,
    resposta: l.lastResponse, ultimaTentativa: l.lastAttemptAt?.toISOString() ?? null, proximaTentativa: l.status === "pendente" ? (l.nextAttemptAt?.toISOString() ?? null) : null,
    criadaEm: l.createdAt.toISOString(), resumo: resumoDoEvento(l.event.data),
  }));
}

/** "Reenviar": manda de novo na hora e, se falhar, recomeça as tentativas. */
export async function reenviarEntrega(ctx: AuthContext, entregaId: string): Promise<ResultadoDoEnvio> {
  const tenantId = exigirAdministrador(ctx);
  const db = getPrisma();
  const d = await db.webhookDelivery.findFirst({ where: { id: entregaId, tenantId }, select: { id: true, endpointId: true } });
  if (!d) throw new ErroApi("not_found", "Entrega não encontrada.");
  const e = await endpointDoEscritorio(tenantId, d.endpointId);
  if (!e.active) throw new ErroApi("conflict", "O webhook está desligado. Retome antes de reenviar.");
  await db.webhookDelivery.updateMany({ where: { id: d.id, tenantId }, data: { status: "pendente", attempts: 0, nextAttemptAt: new Date() } });
  const r = await entregarUma(d.id);
  await logAudit({ tenantId, userId: ctx.userId, action: "webhook.resend", entityType: "WebhookEndpoint", entityId: e.id, ok: r?.ok ?? false, metadata: { nome: e.name } });
  return r ?? { ok: false, codigo: null, duracaoMs: 0, resposta: "A entrega já estava sendo feita. Atualize em instantes." };
}

// ── A rotina de minuto em minuto ─────────────────────────────────────────────

const PRAZO_DA_VEZ_MS = 2 * 60_000;

async function desligar(endpointId: string, tenantId: string, nome: string, motivo: string) {
  const db = getPrisma();
  const r = await db.webhookEndpoint.updateMany({ where: { id: endpointId, tenantId, active: true }, data: { active: false, disabledAt: new Date(), disabledReason: motivo.slice(0, 200) } });
  if (r.count !== 1) return;
  esquecerWebhooksDoEscritorio(tenantId);
  // O que estava na fila deste endpoint para: retomar recomeça só as entregas novas.
  await db.webhookDelivery.updateMany({ where: { endpointId, status: "pendente" }, data: { status: "falhou", nextAttemptAt: null, lastResponse: "O webhook foi desligado." } });
  await logAudit({ tenantId, rotina: "webhooksDaApi", action: "webhook.update", entityType: "WebhookEndpoint", entityId: endpointId, metadata: { nome, ativo: false, motivo } });
  const admins = await db.user.findMany({ where: { tenantId, active: true, role: { in: ["ADMIN", "SUPER_ADMIN"] } }, select: { id: true } });
  await Promise.allSettled(admins.map((a) => notifyUser(a.id, { tenantId, type: "WEBHOOK_DESLIGADO", message: `O webhook “${nome}” foi desligado: ${motivo}`, entityId: endpointId })));
}

/**
 * Uma entrega: reserva a vez (outra rotina não a pega), assina, manda e grava
 * o que aconteceu. `null` quando outra rotina já estava com ela.
 */
export async function entregarUma(entregaId: string, agora = new Date()): Promise<ResultadoDoEnvio | null> {
  const db = getPrisma();
  const d = await db.webhookDelivery.findFirst({
    where: { id: entregaId, status: "pendente" },
    select: {
      id: true, tenantId: true, attempts: true, nextAttemptAt: true,
      endpoint: { select: { id: true, name: true, url: true, secretEnc: true, active: true, failingSince: true } },
      event: { select: { id: true, type: true, data: true, createdAt: true } },
    },
  });
  if (!d) return null;
  const vez = await db.webhookDelivery.updateMany({ where: { id: d.id, status: "pendente", nextAttemptAt: d.nextAttemptAt }, data: { nextAttemptAt: new Date(agora.getTime() + PRAZO_DA_VEZ_MS) } });
  if (vez.count !== 1) return null;
  if (!d.endpoint.active) {
    await db.webhookDelivery.updateMany({ where: { id: d.id }, data: { status: "falhou", nextAttemptAt: null, lastResponse: "O webhook está desligado." } });
    return { ok: false, codigo: null, duracaoMs: 0, resposta: "O webhook está desligado." };
  }
  const r = await enviar(d.endpoint.url, decryptSecret(d.endpoint.secretEnc), d.event.type, d.id, corpoDaEntrega(d.event, base()));
  const feitas = d.attempts + 1;
  const comum = { attempts: feitas, lastAttemptAt: agora, lastStatusCode: r.codigo, lastDurationMs: r.duracaoMs, lastResponse: r.resposta || null };
  if (r.ok) {
    await db.webhookDelivery.updateMany({ where: { id: d.id }, data: { ...comum, status: "entregue", deliveredAt: agora, nextAttemptAt: null } });
    if (d.endpoint.failingSince) await db.webhookEndpoint.updateMany({ where: { id: d.endpoint.id }, data: { failingSince: null } });
    return r;
  }
  if (r.codigo !== null && desfechoDaResposta(r.codigo) === "desligar") {
    await db.webhookDelivery.updateMany({ where: { id: d.id }, data: { ...comum, status: "falhou", nextAttemptAt: null } });
    await desligar(d.endpoint.id, d.tenantId, d.endpoint.name, "o receptor respondeu 410 (o endereço não existe mais).");
    return r;
  }
  const proxima = proximaTentativa(feitas, agora);
  await db.webhookDelivery.updateMany({ where: { id: d.id }, data: { ...comum, status: proxima ? "pendente" : "falhou", nextAttemptAt: proxima } });
  const falhandoDesde = d.endpoint.failingSince ?? agora;
  if (!d.endpoint.failingSince) await db.webhookEndpoint.updateMany({ where: { id: d.endpoint.id, failingSince: null }, data: { failingSince: agora } });
  if (agora.getTime() - falhandoDesde.getTime() >= DIAS_FALHANDO_PARA_DESLIGAR * 864e5) {
    await desligar(d.endpoint.id, d.tenantId, d.endpoint.name, `as entregas falham há ${DIAS_FALHANDO_PARA_DESLIGAR} dias.`);
  }
  return r;
}

/**
 * Os eventos ainda não distribuídos viram entregas dos endpoints ativos do
 * escritório que assinam o tipo. Um evento sem quem o assine só é marcado.
 */
export async function distribuirEventos(agora = new Date(), lote = 500): Promise<number> {
  const db = getPrisma();
  const eventos = await db.webhookEvent.findMany({ where: { distributedAt: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: lote, select: { id: true, tenantId: true, type: true } });
  if (!eventos.length) return 0;
  const escritorios = [...new Set(eventos.map((e) => e.tenantId))];
  const endpoints = await db.webhookEndpoint.findMany({ where: { tenantId: { in: escritorios }, active: true }, select: { id: true, tenantId: true, events: true } });
  const entregas = eventos.flatMap((ev) =>
    endpoints.filter((e) => e.tenantId === ev.tenantId && lerEventos(e.events).some((t) => t === ev.type))
      .map((e) => ({ tenantId: ev.tenantId, endpointId: e.id, eventId: ev.id, nextAttemptAt: agora })),
  );
  await db.$transaction([
    ...(entregas.length ? [db.webhookDelivery.createMany({ data: entregas, skipDuplicates: true })] : []),
    db.webhookEvent.updateMany({ where: { id: { in: eventos.map((e) => e.id) } }, data: { distributedAt: agora } }),
  ]);
  return entregas.length;
}

/** As entregas na hora, até `lote` por passada, dez de cada vez. */
export async function fazerEntregas(agora = new Date(), lote = 100): Promise<{ entregues: number; falharam: number }> {
  const db = getPrisma();
  const fila = await db.webhookDelivery.findMany({ where: { status: "pendente", nextAttemptAt: { lte: agora } }, orderBy: { nextAttemptAt: "asc" }, take: lote, select: { id: true } });
  let entregues = 0, falharam = 0;
  for (let i = 0; i < fila.length; i += 10) {
    const r = await Promise.allSettled(fila.slice(i, i + 10).map((d) => entregarUma(d.id, agora)));
    for (const x of r) {
      if (x.status === "fulfilled" && x.value?.ok) entregues++;
      else if (x.status === "rejected" || (x.value && !x.value.ok)) falharam++;
    }
  }
  return { entregues, falharam };
}

// ── A varredura das empresas e dos documentos fiscais ────────────────────────
//
// Empresa e documento fiscal são gravados em dezenas de lugares (as telas, o
// SPED, o Omie, a importação). Em vez de pôr o evento em cada um, a rotina lê o
// que mudou pelo índice (tenantId, updatedAt, id) da fase 1, a partir de onde
// parou, e grava os eventos. O que nasceu depois da última leitura é "criada"
// ("recebido", na nota); o resto, "atualizada". A nota alterada não gera evento.

type Fonte = "empresas" | "documentos_fiscais";
const POR_PASSADA = 200;

async function varrerFonte(tenantId: string, fonte: Fonte, eventos: Set<string>, agora: Date): Promise<number> {
  const db = getPrisma();
  const cursor = await db.webhookCursor.findUnique({ where: { tenantId_source: { tenantId, source: fonte } } });
  if (!cursor) {
    // Primeira vez: começa agora, sem mandar o passado.
    await db.webhookCursor.create({ data: { tenantId, source: fonte, updatedAt: agora, lastId: "" } }).catch(() => undefined);
    return 0;
  }
  const depois = { OR: [{ updatedAt: { gt: cursor.updatedAt } }, { updatedAt: cursor.updatedAt, id: { gt: cursor.lastId } }] };
  const ordem = [{ updatedAt: "asc" as const }, { id: "asc" as const }];
  let novos: { type: string; data: Record<string, unknown> }[] = [];
  let ultima: { updatedAt: Date; id: string } | null = null;
  if (fonte === "empresas") {
    const linhas = await db.company.findMany({ where: { AND: [{ tenantId }, depois] }, orderBy: ordem, take: POR_PASSADA, select: { id: true, number: true, name: true, cnpj: true, createdAt: true, updatedAt: true } });
    novos = linhas.map((l) => ({ type: l.createdAt > cursor.updatedAt ? "empresa.criada" : "empresa.atualizada", data: dadosDaEmpresa(l) }));
    ultima = linhas.at(-1) ?? null;
  } else {
    const linhas = await db.fiscalDocument.findMany({ where: { AND: [{ tenantId }, depois] }, orderBy: ordem, take: POR_PASSADA, select: { id: true, companyId: true, type: true, number: true, accessKey: true, createdAt: true, updatedAt: true } });
    novos = linhas.filter((l) => l.createdAt > cursor.updatedAt).map((l) => ({ type: "documento_fiscal.recebido", data: dadosDoDocumentoFiscal(l) }));
    ultima = linhas.at(-1) ?? null;
  }
  if (!ultima) return 0;
  const assinados = novos.filter((n) => eventos.has(n.type));
  await db.$transaction([
    ...(assinados.length ? [db.webhookEvent.createMany({ data: assinados.map((n) => ({ tenantId, type: n.type, data: n.data as object })) })] : []),
    db.webhookCursor.update({ where: { tenantId_source: { tenantId, source: fonte } }, data: { updatedAt: ultima.updatedAt, lastId: ultima.id } }),
  ]);
  return assinados.length;
}

export async function varrerMudancas(agora = new Date()): Promise<number> {
  const endpoints = await getPrisma().webhookEndpoint.findMany({ where: { active: true }, select: { tenantId: true, events: true } });
  const porEscritorio = new Map<string, Set<string>>();
  for (const e of endpoints) for (const t of lerEventos(e.events)) (porEscritorio.get(e.tenantId) ?? porEscritorio.set(e.tenantId, new Set()).get(e.tenantId)!).add(t);
  let total = 0;
  for (const [tenantId, eventos] of porEscritorio) {
    if (eventos.has("empresa.criada") || eventos.has("empresa.atualizada")) total += await varrerFonte(tenantId, "empresas", eventos, agora);
    if (eventos.has("documento_fiscal.recebido")) total += await varrerFonte(tenantId, "documentos_fiscais", eventos, agora);
  }
  return total;
}

/** O que passou de 30 dias sai: os eventos e, com eles, as entregas. Em lotes. */
export async function limparRegistroAntigo(agora = new Date()): Promise<number> {
  const limite = new Date(agora.getTime() - DIAS_DO_REGISTRO * 864e5);
  return getPrisma().$executeRaw`DELETE FROM webhook_events WHERE createdAt < ${limite} ORDER BY createdAt LIMIT 5000`;
}

/** A passada da rotina: varre, distribui, entrega e limpa. Falha de uma parte não para as outras. */
export async function rodarWebhooks(agora = new Date()) {
  const passo = async <T>(nome: string, fn: () => Promise<T>): Promise<T | null> => {
    try { return await fn(); } catch (err) { console.error(`[webhooks] ${nome}`, err instanceof Error ? err.name : "erro"); return null; }
  };
  const varridos = await passo("varredura", () => varrerMudancas(agora));
  const distribuidos = await passo("distribuição", () => distribuirEventos(agora));
  const entregas = await passo("entregas", () => fazerEntregas(agora));
  const limpos = await passo("limpeza", () => limparRegistroAntigo(agora));
  return { varridos, distribuidos, entregas, limpos };
}
