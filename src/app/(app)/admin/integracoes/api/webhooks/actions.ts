"use server";

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { ErroApi } from "@/lib/api-v1/erros";
import {
  criarEndpoint, excluirEndpoint, ligarEndpoint, listarEntregas, reenviarEntrega, testarEndpoint, type ResultadoDoEnvio,
} from "@/lib/webhooks/servidor";
import type { EntregaListada } from "@/lib/webhooks/regras";

// Os webhooks de saída pela tela de Administração › Integrações › API › Webhooks
// (08/12/2026, FUN-1218). O segredo em claro volta só na resposta de cadastrar,
// uma vez. Quem pode, e o escritório, saem da sessão (`servidor.ts` confere).

type Falha = { error: string };
const TELA = "/admin/integracoes/api/webhooks";

function mensagem(e: unknown): Falha {
  if (e instanceof ErroApi) return { error: e.message };
  console.error("[webhooks] Falha na operação", e instanceof Error ? e.name : "erro");
  return { error: "Não foi possível concluir. Atualize a página para conferir antes de tentar de novo." };
}

export async function criarWebhookAction(dados: { name: string; url: string; events: string[] }): Promise<{ ok: true; segredo: string } | Falha> {
  try {
    const r = await criarEndpoint(await getAuthContext(), dados);
    revalidatePath(TELA);
    return { ok: true, segredo: r.segredo };
  } catch (e) { return mensagem(e); }
}

export async function ligarWebhookAction(id: string, ativo: boolean): Promise<{ ok: true } | Falha> {
  try {
    await ligarEndpoint(await getAuthContext(), id, ativo);
    revalidatePath(TELA);
    return { ok: true };
  } catch (e) { return mensagem(e); }
}

export async function excluirWebhookAction(id: string): Promise<{ ok: true } | Falha> {
  try {
    await excluirEndpoint(await getAuthContext(), id);
    revalidatePath(TELA);
    return { ok: true };
  } catch (e) { return mensagem(e); }
}

export async function testarWebhookAction(id: string): Promise<{ ok: true; resultado: ResultadoDoEnvio } | Falha> {
  try {
    return { ok: true, resultado: await testarEndpoint(await getAuthContext(), id) };
  } catch (e) { return mensagem(e); }
}

export async function entregasDoWebhookAction(id: string): Promise<{ ok: true; entregas: EntregaListada[] } | Falha> {
  try {
    return { ok: true, entregas: await listarEntregas(await getAuthContext(), id) };
  } catch (e) { return mensagem(e); }
}

export async function reenviarEntregaAction(entregaId: string): Promise<{ ok: true; resultado: ResultadoDoEnvio } | Falha> {
  try {
    const resultado = await reenviarEntrega(await getAuthContext(), entregaId);
    revalidatePath(TELA);
    return { ok: true, resultado };
  } catch (e) { return mensagem(e); }
}
