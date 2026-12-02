// O endereço dos avisos que chegam de fora (21/10, o que faltava da troca para
// app.useconnect.com.br): a Evolution guarda a URL do webhook do lado dela, e
// o Connect a mostrava para alguém colar de novo à mão. Aqui o Connect troca
// sozinho, pela API, com a credencial que já tem. (O Chatwoot tinha o mesmo
// botão até 02/12/2026, quando saiu do código — MIG-967.)
//
// Só a URL muda: na Evolution, os eventos e os cabeçalhos ficam, e o
// `x-connect-secret` é reposto com o segredo da conexão. A Meta não tem como:
// a URL de lá é do app, no painel de desenvolvedor, e fica com a pessoa.

import { CABECALHO_DO_SEGREDO } from "@/lib/whatsapp/provedores/evolucao";

const TIMEOUT_MS = 10_000;

export type ResultadoDoEndereco = { ok: true; mudou: boolean; antes: string | null } | { ok: false; erro: string };

type Json = Record<string, unknown>;
const obj = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null);
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/** O endereço completo do aviso: a URL pública do Connect e o caminho da conexão. */
export function urlDoAviso(urlPublica: string, caminho: string): string {
  return `${urlPublica.replace(/\/+$/, "")}${caminho}`;
}

async function chamar(url: string, init: RequestInit): Promise<{ ok: true; status: number; corpo: unknown } | { ok: false; erro: string }> {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: controle.signal, cache: "no-store" });
    const texto = await res.text();
    let corpo: unknown = null;
    try {
      corpo = texto ? JSON.parse(texto) : null;
    } catch {
      corpo = texto;
    }
    if (!res.ok) return { ok: false, erro: `${res.status}: ${(typeof corpo === "string" ? corpo : texto).slice(0, 200)}` };
    return { ok: true, status: res.status, corpo };
  } catch (err) {
    const abortou = err instanceof Error && err.name === "AbortError";
    return { ok: false, erro: abortou ? "não respondeu a tempo" : err instanceof Error ? err.message : "falha de rede" };
  } finally {
    clearTimeout(relogio);
  }
}

/**
 * Aponta para `urlNova` o webhook da instância na Evolution: lê o que está
 * (`GET /webhook/find/{instância}`) e grava de volta só com a URL trocada
 * (`POST /webhook/set/{instância}`, formato da 2.3.7). Os eventos ficam; sem
 * nenhum, vai o `MESSAGES_UPSERT`, que é o único que o Connect lê.
 */
export async function apontarWebhookDaEvolution(config: Record<string, string>, urlNova: string): Promise<ResultadoDoEndereco> {
  const base = (config.baseUrl ?? "").replace(/\/+$/, "");
  const instancia = config.instance ?? "";
  const apiKey = config.apiKey ?? "";
  const segredo = config.webhookSecret ?? "";
  if (!base || !instancia || !apiKey) return { ok: false, erro: "Conexão da Evolution incompleta: URL, instância ou apikey." };
  if (!segredo) return { ok: false, erro: "Falta o segredo do webhook nesta conexão — sem ele, a Evolution entregaria e o Connect recusaria." };

  const headers = { apikey: apiKey, "Content-Type": "application/json" };
  const atual = await chamar(`${base}/webhook/find/${encodeURIComponent(instancia)}`, { headers });
  if (!atual.ok) return { ok: false, erro: `A Evolution não devolveu o webhook da instância (${atual.erro}).` };
  const w = obj(atual.corpo) ?? {};
  const antes = str(w.url);
  const cabecalhos = { ...(obj(w.headers) ?? {}), [CABECALHO_DO_SEGREDO]: segredo };
  const eventos = Array.isArray(w.events) && w.events.length > 0 ? w.events : ["MESSAGES_UPSERT"];
  if (antes === urlNova && w.enabled === true && obj(w.headers)?.[CABECALHO_DO_SEGREDO] === segredo) return { ok: true, mudou: false, antes };

  const r = await chamar(`${base}/webhook/set/${encodeURIComponent(instancia)}`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      webhook: {
        enabled: true,
        url: urlNova,
        headers: cabecalhos,
        byEvents: w.webhookByEvents === true,
        base64: w.webhookBase64 === true,
        events: eventos,
      },
    }),
  });
  if (!r.ok) return { ok: false, erro: `A Evolution não aceitou o endereço novo (${r.erro}).` };
  return { ok: true, mudou: true, antes };
}
