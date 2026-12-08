import { ZodError } from "zod";
import { getPrisma } from "@/lib/prisma";
import { isFullWrite, type AuthContext } from "@/lib/auth/context";
import { comOsSetoresQueIncorporam } from "@/lib/setores/setorIncorporado";
import type { AtorDaChave } from "@/lib/chaves-api/servidor";
import { ErroApi } from "./erros";
import type { SaidaDaRota } from "./comChave";
import { HORAS_DA_IDEMPOTENCIA } from "./onda2/regras";

// A escrita pela chave do escritório, no banco (08/12/2026, fase 2 da API,
// FUN-1217): o acesso com que ela grava, a Idempotency-Key guardada por 24 horas
// e a tradução dos erros dos comandos das telas para o formato da v1.

/**
 * Com que acesso a chave grava. Os registros do Connect pedem uma pessoa (quem
 * abriu o chamado, quem enviou o arquivo, quem moveu a tarefa), e a chave não é
 * uma: a escrita age com o acesso de quem criou (ou trocou) a chave — um
 * administrador, que é quem pode criar chave. Se essa pessoa saiu ou deixou de
 * administrar, a escrita para até alguém trocar a chave; a leitura segue.
 * (A confirmar no FUN-1217: uma pessoa técnica "Integração" por escritório.)
 */
export async function acessoDaEscrita(ator: AtorDaChave): Promise<AuthContext> {
  const quem = ator.criadaPor
    ? await getPrisma().user.findFirst({
        where: { id: ator.criadaPor, tenantId: ator.tenantId },
        select: { id: true, active: true, role: true, sectors: { select: { sectorCode: true } } },
      })
    : null;
  if (!quem || !quem.active || !isFullWrite(quem.role)) {
    throw new ErroApi(
      "forbidden",
      "A escrita pela API age com o acesso de quem criou a chave, e essa pessoa não está mais ativa como administradora do escritório. Um administrador pode trocar a chave em Administração › Integrações › API.",
    );
  }
  return {
    userId: quem.id, tenantId: ator.tenantId, homeTenantId: ator.tenantId, role: quem.role,
    sectors: comOsSetoresQueIncorporam(quem.sectors.map((s) => s.sectorCode)),
    subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: null,
  };
}

/**
 * O erro de um comando das telas (que lança `Error` com a mensagem para a
 * pessoa) no formato da v1: "não encontrado" é 404, "mudou" é 409, o resto é
 * 422 com a mensagem. O erro do banco segue como está (500, sem a mensagem).
 */
export function erroDoComando(e: unknown): unknown {
  if (e instanceof ErroApi) return e;
  if (e instanceof ZodError) {
    const primeiro = e.issues[0];
    const campo = primeiro?.path.join(".");
    return new ErroApi("validation_error", `${campo ? `${campo}: ` : ""}${primeiro?.message ?? "Campo inválido."}`, e.issues.map((i) => ({ path: i.path, message: i.message })));
  }
  if (e instanceof Error && e.constructor === Error) {
    const msg = e.message;
    if (/não encontrad/i.test(msg)) return new ErroApi("not_found", `${msg} O id pode não existir ou ser de outro escritório.`);
    if (/\bmudou\b/i.test(msg)) return new ErroApi("conflict", msg);
    return new ErroApi("validation_error", msg);
  }
  return e;
}

// ── A Idempotency-Key ────────────────────────────────────────────────────────

type Guardada = { requestHash: string; status: number | null; responseBody: string | null; expiresAt: Date };
export type Gravacao = { status: number; corpo: unknown };

function repetir(g: Guardada, impressao: string): Gravacao {
  if (g.requestHash !== impressao) {
    throw new ErroApi("idempotency_conflict", `Esta Idempotency-Key já foi usada com outro pedido nas últimas ${HORAS_DA_IDEMPOTENCIA} horas. Use um valor novo para um pedido novo.`);
  }
  if (g.status === null || g.responseBody === null) {
    throw new ErroApi("idempotency_conflict", "O primeiro pedido com esta Idempotency-Key ainda está em andamento. Tente de novo em instantes.", undefined, { "Retry-After": "2" });
  }
  return { status: g.status, corpo: JSON.parse(g.responseBody) as unknown };
}

const ehUnicoRepetido = (e: unknown) => typeof e === "object" && e !== null && (e as { code?: unknown }).code === "P2002";

/**
 * Grava uma vez só por Idempotency-Key. A primeira chamada reserva a chave (a
 * linha única por escritório e valor barra a concorrente), grava e guarda a
 * resposta; a repetição com o mesmo pedido devolve a resposta guardada, com
 * `Idempotent-Replayed: true`. Se a gravação falha, a reserva sai, e o mesmo
 * valor pode tentar de novo.
 */
export async function gravarUmaVez(
  ator: AtorDaChave,
  pedido: { chave: string; metodo: string; rota: string; impressao: string },
  gravar: () => Promise<Gravacao>,
  agora = new Date(),
): Promise<SaidaDaRota> {
  const db = getPrisma();
  const onde = { tenantId_idemKey: { tenantId: ator.tenantId, idemKey: pedido.chave } };
  const campos = { requestHash: true, status: true, responseBody: true, expiresAt: true } as const;
  const repetida = (g: Gravacao): SaidaDaRota => ({ corpo: g.corpo, registros: 1, status: g.status, cabecalhos: { "Idempotent-Replayed": "true" } });

  let existente: Guardada | null = await db.apiIdempotencyKey.findUnique({ where: onde, select: campos });
  if (existente && existente.expiresAt.getTime() <= agora.getTime()) {
    await db.apiIdempotencyKey.deleteMany({ where: { tenantId: ator.tenantId, idemKey: pedido.chave, expiresAt: { lte: agora } } });
    existente = null;
  }
  if (existente) return repetida(repetir(existente, pedido.impressao));
  try {
    await db.apiIdempotencyKey.create({
      data: {
        tenantId: ator.tenantId, apiKeyId: ator.chave.id, idemKey: pedido.chave, method: pedido.metodo, route: pedido.rota,
        requestHash: pedido.impressao, expiresAt: new Date(agora.getTime() + HORAS_DA_IDEMPOTENCIA * 3600_000),
      },
    });
  } catch (e) {
    if (!ehUnicoRepetido(e)) throw e;
    const outra = await db.apiIdempotencyKey.findUnique({ where: onde, select: campos });
    if (!outra) throw new ErroApi("idempotency_conflict", "Outro pedido com esta Idempotency-Key acabou de começar. Tente de novo em instantes.", undefined, { "Retry-After": "2" });
    return repetida(repetir(outra, pedido.impressao));
  }
  try {
    const g = await gravar();
    await db.apiIdempotencyKey.updateMany({
      where: { tenantId: ator.tenantId, idemKey: pedido.chave },
      data: { status: g.status, responseBody: JSON.stringify(g.corpo) },
    });
    return { corpo: g.corpo, registros: 1, status: g.status };
  } catch (e) {
    await db.apiIdempotencyKey.deleteMany({ where: { tenantId: ator.tenantId, idemKey: pedido.chave, status: null } }).catch(() => undefined);
    throw erroDoComando(e);
  }
}

/** Apaga as Idempotency-Keys vencidas, de todos os escritórios, em lotes (o agendador interno chama). */
export async function limparIdempotenciaVencida(agora = new Date()): Promise<number> {
  return getPrisma().$executeRaw`DELETE FROM api_idempotency_keys WHERE expiresAt < ${agora} ORDER BY expiresAt LIMIT 5000`;
}
