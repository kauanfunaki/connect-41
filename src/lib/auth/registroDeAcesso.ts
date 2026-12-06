import { logAudit } from "@/lib/audit";
import { getPrisma } from "@/lib/prisma";
import type { RateLimitResult } from "@/lib/rateLimit";
import { after } from "next/server";

// O registro da entrada na Auditoria (05/12/2026, FUN-1111): quem entrou, quem
// saiu e quem teve a entrada recusada, com o IP e o navegador que o `logAudit`
// lê da requisição.
//
// A tentativa recusada grava uma linha em CADA conta ativa com o e-mail (o
// mesmo e-mail pode ter conta em mais de um escritório) — é o administrador de
// cada escritório que precisa ver que tentaram entrar como aquela pessoa. E-mail
// sem conta não tem escritório onde gravar: fica só no limite de tentativas.

/**
 * A recusa é registrada DEPOIS da resposta (`after` do Next). Gravar antes
 * deixaria a resposta mais lenta só quando o e-mail tem conta — e o tempo da
 * resposta diria quais e-mails existem, o que a mensagem igual para os dois
 * casos existe para esconder. Fora de requisição (testes), roda na hora.
 */
export function depoisDaResposta(tarefa: () => Promise<void>): void {
  const comAviso = () => tarefa().catch((err: unknown) => console.error("[registroDeAcesso]", err));
  try {
    after(comAviso);
  } catch {
    void comAviso();
  }
}

/** O teto de linhas por tentativa: o mesmo das contas conferidas por e-mail. */
const MAX_CONTAS = 10;

type FalhaDeEntrada = {
  action: "auth.login_falhou" | "auth.login_bloqueado";
  contas: ReadonlyArray<{ id: string; tenantId: string }>;
  /** O motivo e o caminho ("senha incorreta", "formulário"); nada da senha. */
  metadata: { motivo: string; via?: string };
};

export async function registrarFalhaDeEntrada(dados: FalhaDeEntrada): Promise<void> {
  const { contas, ...linha } = dados;
  for (const conta of contas.slice(0, MAX_CONTAS)) {
    await logAudit({ ...linha, tenantId: conta.tenantId, userId: conta.id, ok: false });
  }
}

/**
 * A primeira recusa da janela do limite de tentativas: só ela vira linha de
 * bloqueio. As seguintes, de quem insiste, não — um ataque de força bruta não
 * deve encher a Auditoria.
 */
export function ehPrimeiraRecusa(resultado: RateLimitResult, maximo: number): boolean {
  return !resultado.allowed && resultado.tentativas === maximo + 1;
}

type NoPortal = {
  action: string;
  portalUserId: string;
  ok?: boolean;
  metadata?: { via?: string; motivo?: string };
};

/**
 * Uma linha do cliente do portal (`PortalUser`): o escritório e o nome saem da
 * conta. Conta que não existe mais não grava nada.
 */
export async function registrarNoPortal(dados: NoPortal): Promise<void> {
  const { portalUserId, ...linha } = dados;
  // Best-effort, como o `logAudit`: não achar a conta não derruba a entrada.
  let conta: { name: string; tenantId: string } | null = null;
  try {
    conta = await getPrisma().portalUser.findUnique({ where: { id: portalUserId }, select: { name: true, tenantId: true } });
  } catch (err) {
    console.error("[registrarNoPortal]", err);
  }
  if (!conta) return;
  await logAudit({ ...linha, tenantId: conta.tenantId, clienteDoPortal: { nome: conta.name }, entityType: "PortalUser", entityId: portalUserId });
}
