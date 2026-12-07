"use server";

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { ErroApi } from "@/lib/api-v1/erros";
import { criarChave, revogarChave, trocarChave } from "@/lib/chaves-api/servidor";
import type { ChaveListada } from "@/lib/chaves-api/regras";

// As chaves de API do escritório pela tela de Administração › Integrações › API
// (07/12/2026, FUN-1161). A chave em claro volta só na resposta de criar ou de
// trocar, uma vez; não vai para log, para a Auditoria nem para a URL. Quem
// pode, e o escritório, saem da sessão (`servidor.ts` confere de novo).

type Falha = { error: string };
const TELA = "/admin/integracoes/api";

function mensagem(e: unknown): Falha {
  if (e instanceof ErroApi) return { error: e.message };
  console.error("[chaves-api] Falha na operação", e instanceof Error ? e.name : "erro");
  return { error: "Não foi possível concluir. Atualize a página para conferir antes de tentar de novo." };
}

export async function criarChaveAction(dados: { name: string; scopes: string[]; environment: string; days: number; ips: string }): Promise<{ ok: true; chave: string; registro: ChaveListada } | Falha> {
  try {
    const r = await criarChave(await getAuthContext(), dados);
    revalidatePath(TELA);
    return { ok: true, ...r };
  } catch (e) { return mensagem(e); }
}

export async function trocarChaveAction(id: string, days: number): Promise<{ ok: true; chave: string; registro: ChaveListada } | Falha> {
  try {
    const r = await trocarChave(await getAuthContext(), id, { days });
    revalidatePath(TELA);
    return { ok: true, ...r };
  } catch (e) { return mensagem(e); }
}

export async function revogarChaveAction(id: string): Promise<{ ok: true } | Falha> {
  try {
    await revogarChave(await getAuthContext(), id);
    revalidatePath(TELA);
    return { ok: true };
  } catch (e) { return mensagem(e); }
}
