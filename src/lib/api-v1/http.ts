import { randomUUID } from "node:crypto";
import { ErroApi } from "./erros";
import { autenticarTokenPessoal, type AtorDoToken } from "@/lib/tokens-pessoais/servidor";
import type { Escopo } from "@/lib/tokens-pessoais/regras";

// As respostas da API pública (`/api/v1`): JSON, sem cache, erro sempre como
// `{ "error": { "code", "message", "requestId" } }`. A identidade vem só do token pessoal
// no cabeçalho — o proxy não põe sessão nestas rotas —, então não há cookie
// para um site de fora aproveitar.

export const SEM_CACHE = { "Cache-Control": "no-store" };

// O id da chamada (06/12/2026, FUN-1160): volta no cabeçalho `X-Request-Id` de
// toda resposta e no `error.requestId` dos erros, para quem integra citar a
// chamada ao pedir ajuda e para o log do servidor achar a mesma linha. Se o
// cliente manda o próprio `X-Request-Id` (o n8n, um ERP), ele é reaproveitado
// — só letras, números e `._:-`, para não sujar o log.
const ID_ACEITO = /^[A-Za-z0-9._:-]{8,128}$/;
export function idDaChamada(request: Request): string {
  const veio = request.headers.get("x-request-id")?.trim();
  return veio && ID_ACEITO.test(veio) ? veio : `req_${randomUUID().replace(/-/g, "")}`;
}
export const comId = (requestId: string | undefined, headers: Record<string, string>) => (requestId ? { ...headers, "X-Request-Id": requestId } : headers);

export function respostaDeErro(e: unknown, requestId?: string): Response {
  const id = requestId ? { requestId } : {};
  if (e instanceof ErroApi) {
    const headers: Record<string, string> = { ...comId(requestId, SEM_CACHE), ...e.cabecalhos };
    // RFC 6750: o 401 diz como se autenticar.
    if (e.status === 401) headers["WWW-Authenticate"] = `Bearer realm="connect", error="invalid_token"`;
    if (e.code === "insufficient_scope") headers["WWW-Authenticate"] = `Bearer realm="connect", error="insufficient_scope"`;
    return Response.json({ error: { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}), ...id } }, { status: e.status, headers });
  }
  // Sem o erro em si no log: pode carregar dado do item ou parâmetro da consulta.
  console.error("[api-v1] Falha na operação", e instanceof Error ? e.name : "erro", requestId ?? "");
  return Response.json({ error: { code: "internal_error", message: "O Connect não conseguiu concluir a operação. Tente de novo em instantes.", ...id } }, { status: 500, headers: comId(requestId, SEM_CACHE) });
}

/** O endereço público do Connect, para os links da resposta (no standalone, `request.url` pode ser o host interno). */
export function origemPublica(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host") || url.host;
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || url.protocol.replace(":", "");
  return `${proto === "http" ? "http" : "https"}://${host}`;
}

/**
 * Autentica pelo token com o escopo da rota e responde o que `fn` devolver.
 * `escopo: null` aceita qualquer token válido, sem pedir módulo (a `/eu`).
 */
export async function responderApi(request: Request, escopo: Escopo | null, fn: (ator: AtorDoToken, base: string) => Promise<unknown>, status = 200): Promise<Response> {
  const requestId = idDaChamada(request);
  try {
    const ator = escopo ? await autenticarTokenPessoal(request, escopo) : await autenticarTokenPessoal(request, undefined, { exigirModulo: false });
    return Response.json(await fn(ator, origemPublica(request)), { status, headers: comId(requestId, SEM_CACHE) });
  } catch (e) { return respostaDeErro(e, requestId); }
}

/** O corpo JSON, com teto de tamanho também quando o cliente não manda Content-Length. */
export async function lerJson(request: Request, limite = 64 * 1024): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new ErroApi("invalid_json", "Envie o corpo em JSON.");
  const partes: Uint8Array[] = []; let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limite) { await reader.cancel(); throw new ErroApi("payload_too_large", `O corpo passa de ${Math.round(limite / 1024)} KiB.`); }
      partes.push(value);
    }
  } finally { reader.releaseLock(); }
  const texto = Buffer.concat(partes).toString("utf8");
  if (!texto.trim()) throw new ErroApi("invalid_json", "Envie o corpo em JSON.");
  try { return JSON.parse(texto) as unknown; } catch { throw new ErroApi("invalid_json", "O corpo não é um JSON válido."); }
}

/** Os parâmetros da URL como objeto; um parâmetro repetido vale o último. */
export const parametrosDaUrl = (request: Request) => Object.fromEntries(new URL(request.url).searchParams);
