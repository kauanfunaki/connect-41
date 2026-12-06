import { getPrisma } from "@/lib/prisma";
import { isFullWrite, type AuthContext } from "@/lib/auth/context";
import { refreshGoogleToken } from "@/lib/integrations/google";
import { refreshMicrosoftToken } from "@/lib/integrations/microsoft";
import { isTokenExpiringSoon } from "@/lib/integrations/tokenExpiry";
import { cifrarToken, lerToken, tokenCifrado } from "@/lib/integrations/tokensOAuth";
import type { MeetingProvider } from "@/generated/prisma/enums";

// Só coordenadores (SECTOR_ADMIN) e admins conectam a própria conta — usuários
// comuns não fazem reuniões como parte do trabalho (decisão do levantamento).
export function canManageMeetings(ctx: AuthContext): boolean {
  return isFullWrite(ctx.role) || ctx.role === "SECTOR_ADMIN";
}

// Atrás do proxy reverso do EasyPanel, req.url reporta o host interno do
// container (ex.: 0.0.0.0:80) em vez do domínio público — usar isso pra montar
// redirects gera URLs quebradas. APP_PUBLIC_URL é a fonte canônica do domínio
// público do app (troca de domínio = trocar UMA env); o redirect URI do
// provedor fica só como fallback, pois pode apontar pro domínio antigo
// enquanto o cadastro no Google Cloud/Azure não é atualizado.
export function getPublicOrigin(provider: MeetingProvider): string {
  const publicUrl = process.env.APP_PUBLIC_URL;
  if (publicUrl) {
    try {
      return new URL(publicUrl).origin;
    } catch {
      // valor malformado — cai pro fallback abaixo
    }
  }
  const redirectUri =
    provider === "GOOGLE" ? process.env.GOOGLE_REDIRECT_URI : process.env.MICROSOFT_REDIRECT_URI;
  return redirectUri ? new URL(redirectUri).origin : "";
}

// Retorna um access token válido para o usuário+provider, renovando via
// refresh_token se estiver vencido (ou perto — ver TOKEN_EXPIRY_MARGIN_MS).
// Devolve null quando não há conta conectada ou quando a renovação é recusada;
// getMeetingIntegrationHealth usa esse null pra avisar na tela.
export async function getValidAccessToken(
  tenantId: string,
  userId: string,
  provider: MeetingProvider
): Promise<string | null> {
  const prisma = getPrisma();
  const account = await prisma.oAuthAccount.findFirst({ where: { tenantId, userId, provider } });
  if (!account) return null;

  // Cifrados desde o MEL-1107 (05/12/2026); a linha antiga, em texto, ainda é
  // lida. Cifrado que não abre (chave ausente ou trocada) vale como conta a
  // reconectar.
  const accessToken = lerToken(account.accessToken);
  const refreshToken = lerToken(account.refreshToken);
  if (accessToken === null || refreshToken === null) return null;

  if (!isTokenExpiringSoon(account.expiresAt)) {
    if (!tokenCifrado(account.accessToken) || !tokenCifrado(account.refreshToken)) await recifrar(account);
    return accessToken;
  }

  // Renovação pode falhar (token revogado no provedor, credenciais trocadas
  // no Cloud Console etc.) — não deixar propagar: isso derrubaria a página
  // inteira do item de Kanban em vez de só bloquear o agendamento com uma
  // mensagem pedindo pra reconectar a conta.
  let refreshed: { access_token: string; refresh_token?: string; expires_in: number };
  try {
    refreshed =
      provider === "GOOGLE"
        ? await refreshGoogleToken(refreshToken)
        : await refreshMicrosoftToken(refreshToken);
  } catch (err) {
    console.error("[getValidAccessToken] falha ao renovar token", provider, err);
    return null;
  }

  const expiresAt = new Date(Date.now() + refreshed.expires_in * 1000);
  let cifrados: { accessToken: string; refreshToken: string };
  try {
    cifrados = {
      accessToken: cifrarToken(refreshed.access_token),
      // Google só reemite refresh_token às vezes (ex: primeiro consent) — preserva o antigo se não vier um novo.
      refreshToken: cifrarToken(refreshed.refresh_token ?? refreshToken),
    };
  } catch (err) {
    // Sem a chave o token novo não é gravado em texto: a tela pede para reconectar.
    console.error("[getValidAccessToken]", err instanceof Error ? err.message : err);
    return null;
  }
  await prisma.oAuthAccount.update({
    where: { id: account.id },
    data: { ...cifrados, expiresAt },
  });

  return refreshed.access_token;
}

/**
 * Regrava cifrada a linha que ainda está em texto (MEL-1107). Só troca se a
 * linha não mudou desde a leitura (outra renovação pode ter gravado antes).
 * Sem a chave, fica como está: a leitura de texto puro continua valendo.
 */
async function recifrar(account: { id: string; accessToken: string; refreshToken: string }): Promise<void> {
  try {
    await getPrisma().oAuthAccount.updateMany({
      where: { id: account.id, accessToken: account.accessToken, refreshToken: account.refreshToken },
      data: { accessToken: cifrarToken(account.accessToken), refreshToken: cifrarToken(account.refreshToken) },
    });
  } catch (err) {
    console.error("[getValidAccessToken] não regravou cifrado", err instanceof Error ? err.message : err);
  }
}
