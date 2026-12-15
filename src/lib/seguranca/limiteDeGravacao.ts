// O limite de gravações por pessoa (15/12/2026, BUG-1350). Uma tela em laço
// (o "Salvar contrato" do DP que gravava sem parar) não pode encher o servidor
// de pedidos e derrubá-lo para todo mundo. O proxy conta, por pessoa logada,
// as ações do servidor (Server Actions) e os POST/PUT/PATCH/DELETE das rotas
// /api; passou do limite na janela, o pedido volta com 429 antes de rodar, e a
// tela mostra a mensagem abaixo.
//
// O número é folgado para quem trabalha: 60 gravações em 10 segundos é uma
// a cada ~0,17 s sem parar. Um laço passa disso em menos de um segundo.
// A contagem fica na memória do processo (`rateLimit.ts`), como o login e a
// API: o Connect roda num contêiner só.
//
// Sem dependências além do `rateLimit`: roda no proxy.

import { hit } from "@/lib/rateLimit";
import { MENSAGEM_DO_LIMITE_DE_GRAVACAO, ehChamadaDeAcao } from "@/lib/auth/sessaoNaAcao";

export const GRAVACOES_NA_JANELA = 60;
export const JANELA_DE_GRAVACAO_MS = 10_000;

export { MENSAGEM_DO_LIMITE_DE_GRAVACAO };

const METODOS_QUE_GRAVAM = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** O pedido grava: uma ação do servidor ou um POST/PUT/PATCH/DELETE numa rota /api. */
export function ehPedidoQueGrava(metodo: string, caminho: string, headers: Headers): boolean {
  if (ehChamadaDeAcao(metodo, headers)) return true;
  return METODOS_QUE_GRAVAM.has(metodo) && caminho.startsWith("/api/");
}

/** Conta o pedido da pessoa e diz quantos segundos esperar, ou `null` se passa. */
export function conferirLimiteDeGravacao(userId: string): number | null {
  const r = hit(`gravar:${userId}`, GRAVACOES_NA_JANELA, JANELA_DE_GRAVACAO_MS);
  return r.allowed ? null : Math.max(1, Math.ceil(r.retryAfterMs / 1000));
}

/** A resposta do proxy: 429 em text/plain, que o Next entrega à tela como o texto do erro. */
export function respostaDoLimiteDeGravacao(segundos: number, api: boolean): Response {
  const headers = { "Retry-After": String(segundos) };
  if (api) return Response.json({ error: MENSAGEM_DO_LIMITE_DE_GRAVACAO }, { status: 429, headers });
  return new Response(MENSAGEM_DO_LIMITE_DE_GRAVACAO, { status: 429, headers: { ...headers, "content-type": "text/plain" } });
}
