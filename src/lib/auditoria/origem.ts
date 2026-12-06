// De onde veio uma linha da auditoria (05/12/2026, FUN-1111): o IP, o navegador
// e se a ação chegou por token (o MCP e a API do Controle interno), e não pela
// tela. Até aqui a trilha dizia quem e o quê, mas não de onde — e um login
// recusado sem o IP não serve para nada.
//
// Puro, sem Next e sem banco: o `logAudit` lê os cabeçalhos da requisição em
// curso e passa para cá.

export type OrigemDaRequisicao = {
  ip: string | null;
  userAgent: string | null;
  /** A requisição veio com `Authorization: Bearer …` (token pessoal, MCP). */
  viaToken: boolean;
};

type Cabecalhos = { get(nome: string): string | null };

/** Os tamanhos das colunas `audit_logs.ip` e `audit_logs.userAgent`. */
export const TAMANHO_DO_IP = 45;
export const TAMANHO_DO_NAVEGADOR = 255;

/**
 * O IP do cliente atrás do proxy do EasyPanel (o primeiro do `x-forwarded-for`),
 * como o `clientIp` do limite de tentativas — mas `null` em vez de "unknown",
 * para a coluna ficar vazia quando não há o que dizer.
 */
export function ipDosCabecalhos(h: Cabecalhos): string | null {
  const encaminhado = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = encaminhado || h.get("x-real-ip")?.trim() || "";
  return ip ? ip.slice(0, TAMANHO_DO_IP) : null;
}

export function origemDosCabecalhos(h: Cabecalhos): OrigemDaRequisicao {
  const navegador = h.get("user-agent")?.trim() ?? "";
  return {
    ip: ipDosCabecalhos(h),
    userAgent: navegador ? navegador.slice(0, TAMANHO_DO_NAVEGADOR) : null,
    viaToken: /^bearer\s+\S/i.test(h.get("authorization") ?? ""),
  };
}

/**
 * O navegador e o sistema, curtos, para a tela: "Chrome 131 · Windows". Sem
 * biblioteca: os quatro navegadores e os cinco sistemas que aparecem no
 * escritório. O que não reconhece volta `null` e a tela mostra o texto cru.
 */
export function navegadorCurto(userAgent: string | null | undefined): string | null {
  if (!userAgent) return null;
  const ua = userAgent;
  const navegador =
    versao(ua, /Edg\/(\d+)/, "Edge") ??
    versao(ua, /OPR\/(\d+)/, "Opera") ??
    versao(ua, /Firefox\/(\d+)/, "Firefox") ??
    versao(ua, /Chrome\/(\d+)/, "Chrome") ??
    (/Safari\//.test(ua) ? versao(ua, /Version\/(\d+)/, "Safari") : null);
  const sistema = /iPhone|iPad/.test(ua)
    ? "iPhone"
    : /Android/.test(ua)
      ? "Android"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac OS X|Macintosh/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : null;
  if (!navegador && !sistema) return null;
  return [navegador, sistema].filter(Boolean).join(" · ");
}

function versao(ua: string, padrao: RegExp, nome: string): string | null {
  const m = ua.match(padrao);
  return m ? `${nome} ${m[1]}` : null;
}

// ── O cliente do portal na trilha ──────────────────────────────────────────
//
// Quem age no portal não é um `User` (é um `PortalUser`), então a linha vai sem
// `userId`, como a de quem foi excluído — e a tela a mostraria como "(excluído)".
// O nome guardado ganha a marca " (portal)", que a tela reconhece.

export const MARCA_DO_PORTAL = " (portal)";
const TAMANHO_DO_NOME = 120;

export function nomeDoClienteDoPortal(nome: string): string {
  return `${nome.trim().slice(0, TAMANHO_DO_NOME - MARCA_DO_PORTAL.length)}${MARCA_DO_PORTAL}`;
}

export function ehClienteDoPortal(l: { userId: string | null; actorName: string | null }): boolean {
  return !l.userId && Boolean(l.actorName?.endsWith(MARCA_DO_PORTAL));
}

/**
 * O resultado, o IP e o navegador como linhas do "Registro completo" da tela de
 * hoje. A tela em formato de log (MEL-1112) dá a eles coluna própria.
 */
export function linhasDaOrigem(l: { ip: string | null; userAgent: string | null; ok: boolean | null }): { chave: string; valor: string }[] {
  const linhas: { chave: string; valor: string }[] = [];
  if (l.ok !== null) linhas.push({ chave: "resultado", valor: l.ok ? "deu certo" : "recusada" });
  if (l.ip) linhas.push({ chave: "ip", valor: l.ip });
  if (l.userAgent) linhas.push({ chave: "navegador", valor: navegadorCurto(l.userAgent) ?? l.userAgent });
  return linhas;
}
