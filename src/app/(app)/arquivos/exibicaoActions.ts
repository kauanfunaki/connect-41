"use server";

// Detalhes ou Grade, o tamanho da grade e a sugestão "Ver em grade" fechada
// (18/12/2026, MEL-1478, decisão I3). É preferência da pessoa — nada do
// escritório muda —, por isso não vira registro na Auditoria, e não confere a
// pasta: guardar o modo de uma pasta que ela não vê não mostra nada a ninguém.
// A tela já trocou antes de gravar; aqui só fica lembrado para a próxima vez.

import { getAuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { MODULO_ARQUIVOS } from "@/lib/drive/regras";
import { mudarExibicao } from "@/lib/drive/exibicaoServidor";
import type { MudancaDeExibicao } from "@/lib/drive/exibicao";

export async function guardarExibicao(mudanca: MudancaDeExibicao): Promise<{ ok: true } | { error: string }> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Sua sessão expirou. Entre de novo." };
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS))) return { error: "Os Arquivos estão desligados neste escritório." };
  return (await mudarExibicao(ctx, mudanca)) ? { ok: true } : { error: "Não deu para lembrar a escolha agora." };
}
