import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { isFullWrite, type AuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { isSubscriptionReadOnly } from "@/lib/subscription-policy";
import { ErroApi } from "@/lib/api-v1/erros";
import { limitesDoEscritorio } from "@/lib/api-v1/limitesDoPlanoServidor";
import { SLUG_DO_SANDBOX } from "@/lib/api-v1/sandbox";
import { garantirUsuarioDaIntegracao } from "@/lib/usuarios/integracaoServidor";
import { revogarOpsDaCopia } from "./ops";
import {
  ESCOPOS_DA_CHAVE, MODULO_API_ESCRITA, MODULO_API_LEITURA, PISTA_DA_COPIA_DO_OPS, PREFIXO_DA_CHAVE, ehEscopoDeEscrita, chaveDoCabecalho, gravarEscoposDaChave, gravarIps,
  ipPermitido, lerEscoposDaChave, lerIps, novaChaveSchema, pistaDaChave, situacaoDaChave, trocaSchema,
  type Ambiente, type ChaveListada, type EscopoDaChave, type SituacaoDaChave,
} from "./regras";

export type { ChaveListada };

// A chave de API do escritório no banco (07/12/2026, FUN-1161). Fica só o hash
// (SHA-256 de 256 bits aleatórios: não precisa de sal nem de hash lento). A
// chave em claro aparece uma vez, na resposta de quem criou ou trocou, e nunca
// vai para log, para a Auditoria nem para URL.

export const hashDaChave = (chave: string) => createHash("sha256").update(chave).digest("hex");

const campos = {
  id: true, name: true, hint: true, scopes: true, environment: true, expiresAt: true, lastUsedAt: true, lastUsedIp: true,
  createdAt: true, revokedAt: true, allowedIps: true, createdById: true, previousKeyId: true,
} as const;
type Registro = {
  id: string; name: string; hint: string; scopes: string; environment: string; expiresAt: Date | null; lastUsedAt: Date | null;
  lastUsedIp: string | null; createdAt: Date; revokedAt: Date | null; allowedIps: string | null; createdById: string | null; previousKeyId: string | null;
};

const ambienteDe = (v: string): Ambiente => (v === "teste" ? "teste" : "producao");

function paraTela(c: Registro, extras: { autor: string | null; trocadaPor: string | null }, agora = new Date()): ChaveListada {
  return {
    id: c.id, name: c.name, hint: c.hint, scopes: lerEscoposDaChave(c.scopes), environment: ambienteDe(c.environment),
    situacao: situacaoDaChave(c, Boolean(extras.trocadaPor), agora),
    expiresAt: c.expiresAt?.toISOString() ?? null, lastUsedAt: c.lastUsedAt?.toISOString() ?? null, lastUsedIp: c.lastUsedIp,
    createdAt: c.createdAt.toISOString(), revokedAt: c.revokedAt?.toISOString() ?? null,
    allowedIps: lerIps(c.allowedIps), createdByName: extras.autor, trocadaPor: extras.trocadaPor,
  };
}

/** Só quem administra o escritório cria, troca e revoga as chaves dele. */
function exigirAdministrador(ctx: AuthContext): string {
  if (!ctx.userId || !ctx.tenantId) throw new ErroApi("unauthenticated", "Entre novamente para continuar.");
  if (!isFullWrite(ctx.role)) throw new ErroApi("forbidden", "Só o administrador do escritório cuida das chaves de API.");
  return ctx.tenantId;
}

const PESO: Record<SituacaoDaChave, number> = { ativa: 0, em_troca: 1, vencida: 2, revogada: 3 };

/** As chaves do escritório: ativas primeiro, depois as em troca, as vencidas e as revogadas. */
export async function listarChaves(ctx: AuthContext): Promise<ChaveListada[]> {
  const tenantId = exigirAdministrador(ctx);
  const db = getPrisma(), agora = new Date();
  const chaves = await db.apiKey.findMany({ where: { tenantId }, select: campos, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: 200 });
  const autores = [...new Set(chaves.flatMap((c) => (c.createdById ? [c.createdById] : [])))];
  const nomes = autores.length
    ? new Map((await db.user.findMany({ where: { tenantId, id: { in: autores } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]))
    : new Map<string, string>();
  const sucessora = new Map(chaves.flatMap((c) => (c.previousKeyId ? [[c.previousKeyId, c.name] as const] : [])));
  return chaves
    .map((c) => paraTela(c, { autor: c.createdById ? (nomes.get(c.createdById) ?? null) : null, trocadaPor: sucessora.get(c.id) ?? null }, agora))
    .sort((a, b) => PESO[a.situacao] - PESO[b.situacao]);
}

const novaChave = (ambiente: Ambiente) => `${PREFIXO_DA_CHAVE[ambiente]}${randomBytes(32).toString("hex")}`;
const vencimento = (dias: number, agora: Date) => (dias > 0 ? new Date(agora.getTime() + dias * 864e5) : null);

/** Cria a chave e devolve a chave em claro, uma única vez. */
export async function criarChave(ctx: AuthContext, raw: unknown): Promise<{ chave: string; registro: ChaveListada }> {
  const tenantId = exigirAdministrador(ctx);
  const parsed = novaChaveSchema.safeParse(raw);
  if (!parsed.success) throw new ErroApi("validation_error", parsed.error.issues[0].message);
  const { name, scopes, environment, days, ips } = parsed.data;
  if (!(await isModuleEnabled(tenantId, MODULO_API_LEITURA))) throw new ErroApi("forbidden", "A API está desligada neste escritório. Ligue o módulo API (leitura) em Setores e módulos.");
  // A escrita (08/12/2026, FUN-1217) é do plano de cima: o escopo que grava pede o módulo API (escrita).
  if (scopes.some(ehEscopoDeEscrita) && !(await isModuleEnabled(tenantId, MODULO_API_ESCRITA))) {
    throw new ErroApi("forbidden", "A escrita pela API está desligada neste escritório. Ligue o módulo API (escrita) em Setores e módulos, ou escolha só escopos de leitura.");
  }

  const db = getPrisma(), agora = new Date();
  const ativas = await db.apiKey.count({ where: { tenantId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: agora } }] } });
  // O teto do plano da assinatura (fase 4, FUN-1219); sem plano, o de sempre.
  const teto = (await limitesDoEscritorio(tenantId)).chaves;
  if (ativas >= teto) {
    throw new ErroApi("validation_error", teto === 0 ? "O plano do escritório não inclui chaves de API." : `O escritório já tem ${teto} chaves ativas, o teto do plano. Revogue uma que não usa mais.`);
  }

  const chave = novaChave(environment);
  const registro = await db.apiKey.create({
    data: {
      tenantId, name, hint: pistaDaChave(chave), keyHash: hashDaChave(chave), scopes: gravarEscoposDaChave(scopes), environment,
      expiresAt: vencimento(days, agora), allowedIps: gravarIps(ips), createdById: ctx.userId,
    },
    select: campos,
  });
  // A primeira chave com escrita cria o usuário técnico "Integração" do
  // escritório, que a escrita pela API usa (FUN-1217). Já existindo, fica o mesmo.
  if (scopes.some(ehEscopoDeEscrita)) await garantirUsuarioDaIntegracao(tenantId);
  await logAudit({
    tenantId, userId: ctx.userId, action: "chave_api.create", entityType: "ApiKey", entityId: registro.id,
    metadata: { nome: name, escopos: registro.scopes, ambiente: environment, dias: days, ips: ips.length },
  });
  return { chave, registro: paraTela(registro, { autor: null, trocadaPor: null }, agora) };
}

async function chaveDoEscritorio(tenantId: string, id: string) {
  const c = await getPrisma().apiKey.findFirst({ where: { id, tenantId }, select: campos });
  if (!c) throw new ErroApi("not_found", "Chave não encontrada.");
  return c;
}

/**
 * A troca sem parada: nasce uma chave nova, com o mesmo nome, escopos, ambiente,
 * validade e IPs, e a antiga continua valendo por `days` dias (a sobreposição),
 * para a integração trocar a chave com calma. A antiga que já vencia antes
 * disso vence quando vencia.
 */
export async function trocarChave(ctx: AuthContext, id: string, raw: unknown): Promise<{ chave: string; registro: ChaveListada }> {
  const tenantId = exigirAdministrador(ctx);
  const parsed = trocaSchema.safeParse(raw);
  if (!parsed.success) throw new ErroApi("validation_error", parsed.error.issues[0].message);
  const antiga = await chaveDoEscritorio(tenantId, id);
  const agora = new Date();
  if (situacaoDaChave(antiga, false, agora) !== "ativa") throw new ErroApi("conflict", "Só dá para trocar uma chave ativa.");
  // A cópia de uma chave do Ops (fase 5, FUN-1220): o token ops_ se troca na tela do Ops Center.
  if (antiga.hint === PISTA_DA_COPIA_DO_OPS) throw new ErroApi("conflict", "Esta chave veio do Ops Center: troque o token na tela do Ops Center, ou crie uma chave nova com o escopo Ops Center.");
  const db = getPrisma();
  const jaTrocada = await db.apiKey.count({ where: { tenantId, previousKeyId: id } });
  if (jaTrocada) throw new ErroApi("conflict", "Esta chave já foi trocada. Use a nova.");

  const fimDaSobreposicao = new Date(agora.getTime() + parsed.data.days * 864e5);
  const fimDaAntiga = antiga.expiresAt && antiga.expiresAt < fimDaSobreposicao ? antiga.expiresAt : fimDaSobreposicao;
  // A nova vale o mesmo tempo que a antiga valia ao nascer; sem validade, segue sem.
  const validade = antiga.expiresAt ? antiga.expiresAt.getTime() - antiga.createdAt.getTime() : null;
  const ambiente = ambienteDe(antiga.environment);
  const chave = novaChave(ambiente);
  const registro = await db.$transaction(async (tx) => {
    const r = await tx.apiKey.updateMany({ where: { id, tenantId, revokedAt: null }, data: { expiresAt: fimDaAntiga } });
    if (r.count !== 1) throw new ErroApi("conflict", "A chave mudou em outra aba. Atualize e tente de novo.");
    return tx.apiKey.create({
      data: {
        tenantId, name: antiga.name, hint: pistaDaChave(chave), keyHash: hashDaChave(chave), scopes: antiga.scopes, environment: ambiente,
        expiresAt: validade ? new Date(agora.getTime() + validade) : null, allowedIps: antiga.allowedIps, previousKeyId: id, createdById: ctx.userId,
      },
      select: campos,
    });
  });
  await logAudit({
    tenantId, userId: ctx.userId, action: "chave_api.rotate", entityType: "ApiKey", entityId: registro.id,
    metadata: { nome: antiga.name, anterior: antiga.hint, antigaValeAte: fimDaAntiga.toISOString() },
  });
  return { chave, registro: paraTela(registro, { autor: null, trocadaPor: null }, agora) };
}

/** Revoga na hora. Repetir não muda nada. */
export async function revogarChave(ctx: AuthContext, id: string): Promise<void> {
  const tenantId = exigirAdministrador(ctx);
  const atual = await chaveDoEscritorio(tenantId, id);
  if (atual.revokedAt) return;
  await getPrisma().apiKey.updateMany({ where: { id, tenantId, revokedAt: null }, data: { revokedAt: new Date(), revokedById: ctx.userId } });
  // A cópia de uma chave do Ops (fase 5, FUN-1220): o token ops_ de mesmo hash para junto.
  if (atual.hint === PISTA_DA_COPIA_DO_OPS) {
    const copia = await getPrisma().apiKey.findFirst({ where: { id, tenantId }, select: { keyHash: true } });
    if (copia) await revogarOpsDaCopia(tenantId, copia.keyHash);
  }
  await logAudit({ tenantId, userId: ctx.userId, action: "chave_api.revoke", entityType: "ApiKey", entityId: id, metadata: { nome: atual.name, pista: atual.hint } });
}

// ── A chave como ator da API ───────────────────────────────────────────────

/** Quem age por uma chave: o escritório, com os escopos da chave. Não é uma pessoa. */
export type AtorDaChave = {
  tipo: "chave";
  tenantId: string;
  chave: { id: string; nome: string; hint: string; ambiente: Ambiente; createdAt: Date; expiresAt: Date | null };
  /**
   * Quem criou (ou trocou) a chave, só como registro: a escrita da fase 2 age
   * como o usuário técnico "Integração" do escritório (`acessoDaEscrita`,
   * FUN-1217), e não com o acesso dessa pessoa.
   */
  criadaPor: string | null;
  escopos: EscopoDaChave[];
};

/** A chave que o cabeçalho identificou, antes das conferências: para o log da chamada recusada. */
export type ChaveIdentificada = { tenantId: string; id: string; nome: string };

const dataLegivel = (d: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
const ONDE_CRIAR = "Administração › Integrações › API";

/**
 * Confere a chave do cabeçalho `Authorization: Bearer c41k_…` e devolve quem
 * age. A régua, nesta ordem: a chave existe (pelo hash, com a comparação em
 * tempo constante), não foi revogada nem venceu, o escritório está ativo e com
 * a assinatura em dia, a API está ligada (`api_leitura`), o IP está na lista,
 * o escopo está na chave e o módulo do escopo está ligado.
 *
 * `escopo: null` (a `/api/v1/eu`) aceita qualquer chave válida, sem escopo nem
 * módulo: serve para conferir a credencial. `aoIdentificar` recebe a chave
 * assim que ela é achada — a chamada recusada daí em diante entra no log.
 */
export async function autenticarChave(request: Request, escopo: EscopoDaChave | null, ip: string | null, aoIdentificar?: (c: ChaveIdentificada) => void): Promise<AtorDaChave> {
  const chave = chaveDoCabecalho(request.headers.get("authorization"));
  if (!chave) throw new ErroApi("invalid_token", `Chave inválida. Confira se copiou a chave inteira (c41k_ e 64 letras e números). Ela é criada em ${ONDE_CRIAR}.`);
  const db = getPrisma();
  const hash = hashDaChave(chave);
  const registro = await db.apiKey.findUnique({
    where: { keyHash: hash },
    select: {
      id: true, tenantId: true, name: true, hint: true, keyHash: true, scopes: true, environment: true, expiresAt: true, revokedAt: true,
      allowedIps: true, lastUsedAt: true, createdAt: true, createdById: true,
      tenant: { select: { active: true, slug: true, subscription: { select: { status: true } } } },
    },
  });
  // O índice acha pelo hash; a comparação de novo, em tempo constante, não deixa o tempo da resposta dizer nada.
  if (!registro || !timingSafeEqual(Buffer.from(registro.keyHash, "hex"), Buffer.from(hash, "hex"))) {
    throw new ErroApi("invalid_token", `Chave inválida. Confira se copiou a chave inteira. Ela é criada em ${ONDE_CRIAR}.`);
  }
  aoIdentificar?.({ tenantId: registro.tenantId, id: registro.id, nome: registro.name });
  const agora = new Date();
  if (registro.revokedAt) throw new ErroApi("revoked_token", `Esta chave foi revogada em ${dataLegivel(registro.revokedAt)}. Crie outra em ${ONDE_CRIAR}.`);
  if (registro.expiresAt && registro.expiresAt.getTime() <= agora.getTime()) throw new ErroApi("expired_token", `Esta chave venceu em ${dataLegivel(registro.expiresAt)}. Crie outra em ${ONDE_CRIAR}.`);
  if (!registro.tenant.active || isSubscriptionReadOnly(registro.tenant.subscription?.status)) {
    throw new ErroApi("office_unavailable", "O escritório desta chave está indisponível ou com a assinatura somente leitura.");
  }
  if (!ipPermitido(ip, lerIps(registro.allowedIps))) throw new ErroApi("ip_not_allowed", `O IP ${ip ?? "desta chamada"} não está na lista desta chave. Inclua-o em ${ONDE_CRIAR}.`);
  if (!(await isModuleEnabled(registro.tenantId, MODULO_API_LEITURA))) throw new ErroApi("module_disabled", "A API está desligada neste escritório.");
  const escopos = lerEscoposDaChave(registro.scopes);
  if (escopo) {
    if (!escopos.includes(escopo)) throw new ErroApi("insufficient_scope", `Esta chave não tem o escopo "${escopo}". Crie uma chave com esse escopo em ${ONDE_CRIAR}.`);
    const modulo = ESCOPOS_DA_CHAVE[escopo].modulo;
    if (modulo && !(await isModuleEnabled(registro.tenantId, modulo))) throw new ErroApi("module_disabled", `${ESCOPOS_DA_CHAVE[escopo].rotulo}: o módulo está desligado neste escritório.`);
    // O escritório de demonstração (fase 4, FUN-1219) é só leitura: a chave dele é pública.
    if (ehEscopoDeEscrita(escopo) && registro.tenant.slug === SLUG_DO_SANDBOX) {
      throw new ErroApi("forbidden", "O escritório de demonstração é só leitura. Para testar a escrita, use uma chave do seu escritório.");
    }
    if (ehEscopoDeEscrita(escopo) && !(await isModuleEnabled(registro.tenantId, MODULO_API_ESCRITA))) {
      throw new ErroApi("module_disabled", "A escrita pela API está desligada neste escritório (módulo API (escrita)).");
    }
  }

  // O último uso, no máximo uma gravação por minuto por chave. Falhar aqui não barra a chamada.
  if (!registro.lastUsedAt || agora.getTime() - registro.lastUsedAt.getTime() > 60_000) {
    await db.apiKey.updateMany({ where: { id: registro.id }, data: { lastUsedAt: agora, lastUsedIp: ip?.slice(0, 45) ?? null } }).catch(() => undefined);
  }
  return {
    tipo: "chave", tenantId: registro.tenantId, escopos, criadaPor: registro.createdById,
    chave: { id: registro.id, nome: registro.name, hint: registro.hint, ambiente: ambienteDe(registro.environment), createdAt: registro.createdAt, expiresAt: registro.expiresAt },
  };
}
