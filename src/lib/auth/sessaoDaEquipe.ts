import crypto from "crypto";
import { NextResponse } from "next/server";
import type { UserRole } from "@/generated/prisma/enums";
import { getPrisma } from "@/lib/prisma";
import { signAccess, signRefresh } from "@/lib/auth/jwt";
import { getAccessibleTenantIds } from "@/lib/auth/tenantAccess";
import { logAudit } from "@/lib/audit";
import { COOKIE_DA_ENTRADA_NO_INICIO, IDADE_DA_ENTRADA_NO_INICIO, htmlDaTelaDeEntrada, vaiAoInicio } from "@/lib/auth/telaDeEntrada";
import {
  ACCESS_COOKIE,
  ENTRADA_COOKIE,
  REFRESH_COOKIE,
  accessCookieOptions,
  entradaCookieOptions,
  novaEntrada,
  refreshCookieOptions,
} from "@/lib/auth/cookies";

// A abertura da sessão da equipe e as respostas da entrada, num lugar só.
//
// Moravam dentro de `api/auth/login-form/route.ts`. Saíram (06/10/2026) porque
// a escolha do escritório (`/login/escritorio/entrar`), quando o e-mail tem
// conta em mais de um, termina na MESMA sessão — tokens, cookies, "lembrar de
// mim" e tela de carregamento — e duas cópias divergiriam na primeira mudança.
// O código é o de antes, movido; o caminho de quem tem um e-mail só não mudou.

/** O que a sessão precisa da conta. */
export type ContaDaEquipe = {
  id: string;
  tenantId: string;
  role: UserRole;
  sectors: { sectorCode: string }[];
  /** O setor de origem (Ajustes Gerais 6D); vem no `include` da conta. */
  originSectorCode?: string | null;
};

// O destino entra no HTML de redirect em dois lugares: num atributo (o meta
// refresh) e num <script>. `safeNext` só garante que ele é um caminho interno —
// um `"` ou um `</script>` no `next` fechariam o atributo ou o script e
// injetariam HTML na página logo depois da entrada (06/10/2026). Escapado, um
// caminho normal sai igual.
function emAtributo(valor: string): string {
  return valor.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#39;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function emScript(valor: string): string {
  return JSON.stringify(valor).replace(/</g, "\\u003c");
}

export function htmlRedirect(to: string): NextResponse {
  // Responde com HTML que redireciona no browser — evita qualquer
  // problema de URL interna do container (0.0.0.0, host errado, etc.)
  return new NextResponse(
    `<!DOCTYPE html><html><head>
      <meta http-equiv="refresh" content="0;url=${emAtributo(to)}">
      <script>window.location.replace(${emScript(to)})</script>
    </head><body></body></html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

// Reanexa o "next" no redirect de erro — senão uma senha errada num deep link
// perde o destino e o usuário cai na Home mesmo acertando na tentativa seguinte.
export function loginErrorRedirect(error: string, next: string | null): NextResponse {
  const params = new URLSearchParams({ error });
  if (next) params.set("next", next);
  return htmlRedirect(`/login?${params.toString()}`);
}

// Só pro caminho de sucesso: mesma técnica de redirect via HTML (evita o
// problema de URL interna do container), com a tela azul da entrada à vista
// enquanto o destino carrega. Desde 07/12/2026 (Notion 07/12, ponto 1 · A,
// MEL-1188) ela vai ao destino na hora: era o cartão branco "Carregando…"
// segurado por 3 s, seguido da abertura do dia — duas telas de espera.
function htmlSuccessRedirect(to: string): NextResponse {
  return new NextResponse(htmlDaTelaDeEntrada(to), { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

/**
 * Abre a sessão da conta: access e refresh tokens, o refresh gravado no banco,
 * os dois cookies e a tela de carregamento a caminho do `next` (ou da Home).
 */
export async function abrirSessaoDaEquipe(
  user: ContaDaEquipe,
  {
    remember,
    next,
    via,
  }: {
    remember: boolean;
    next: string | null;
    /** Por onde entrou, para a Auditoria (05/12/2026): "formulário" ou "escolha do escritório". */
    via: string;
  }
): Promise<NextResponse> {
  const prisma = getPrisma();
  const sectors = user.sectors.map((s: { sectorCode: string }) => s.sectorCode);

  // Access token é SEMPRE curto (15min) e revalidado pelo refresh silencioso
  // no cliente (SessionKeeper). "Lembrar de mim" estende só o REFRESH token
  // (30d vs 7d) — que é revogável no banco. Assim, desativar um usuário ou
  // trocar a senha derruba a sessão em ~15min, mesmo com "lembrar" marcado.
  const refreshTtl = remember ? "30d" : undefined;
  const accessMaxAge = 60 * 15;
  const refreshMaxAge = remember ? 60 * 60 * 24 * 30 : 60 * 60 * 24 * 7;

  const accessibleTenants = await getAccessibleTenantIds(user.id, user.role, user.tenantId);
  const accessToken = signAccess({
    sub: user.id,
    tenantId: user.tenantId,
    role: user.role,
    sectors,
    originSector: user.originSectorCode ?? null,
    accessibleTenants,
  });

  const jti = crypto.randomUUID();
  const rawRefresh = signRefresh({ sub: user.id, jti }, refreshTtl);
  const tokenHash = crypto.createHash("sha256").update(rawRefresh).digest("hex");

  await prisma.refreshToken.create({
    data: { id: jti, userId: user.id, tokenHash, expiresAt: new Date(Date.now() + refreshMaxAge * 1000) },
  });

  // A entrada na Auditoria (FUN-1111), com o IP e o navegador da requisição.
  await logAudit({ tenantId: user.tenantId, userId: user.id, action: "auth.login", ok: true, metadata: { via, lembrar: remember } });

  // Cookie setado na mesma resposta que entrega o HTML de redirect.
  // O browser processa Set-Cookie antes de executar o meta-refresh.
  const destino = next ?? "/home";
  const res = htmlSuccessRedirect(destino);
  res.cookies.set(ACCESS_COOKIE, accessToken, accessCookieOptions(accessMaxAge));
  // `refreshMaxAge` varia aqui por causa do "lembrar-me" (30 dias) — por isso
  // não usa a constante.
  res.cookies.set(REFRESH_COOKIE, rawRefresh, refreshCookieOptions(refreshMaxAge));
  // Uma marca nova por entrada: as boas-vindas da Ceci saem uma vez por login (13/10/2026).
  res.cookies.set(ENTRADA_COOKIE, novaEntrada(), entradaCookieOptions(refreshMaxAge));
  // A caminho do Início, a marca curta de que acabou de entrar (MEL-1188): o
  // esqueleto dele mostra a mesma tela azul, sem a ilustração, até a página
  // chegar — no lugar de trocar o azul pelo esqueleto cinza. Só deste
  // endereço (sem `domain`) e legível na tela, que a apaga ao chegar.
  if (vaiAoInicio(destino)) {
    res.cookies.set(COOKIE_DA_ENTRADA_NO_INICIO, "1", {
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: IDADE_DA_ENTRADA_NO_INICIO,
    });
  }

  return res;
}
