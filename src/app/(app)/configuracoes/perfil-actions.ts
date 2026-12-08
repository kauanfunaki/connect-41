"use server";

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { lerOpcoesDoFormulario, opcoesQueMudaram, type CartaoDePerfil } from "@/lib/perfil/cartao";
import { gravarMinhasOpcoesDoPerfil, lerCartaoDePerfil, lerMinhasOpcoesDoPerfil } from "@/lib/perfil/cartaoServidor";

// O cartão de perfil entre colegas (08/12/2026, FUN-1193). A leitura é presa
// ao escritório aberto (`lerCartaoDePerfil`); a gravação, à própria conta — o
// id vem da sessão, nunca do formulário.

export type ResultadoDoCartao = { cartao: CartaoDePerfil } | { erro: string };

const SEM_CARTAO = "Não deu para abrir o cartão desta pessoa.";

/** O cartão de um colega, para o popover que abre no nome ou na foto. */
export async function lerCartaoDePerfilAction(usuarioId: string): Promise<ResultadoDoCartao> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { erro: "Não autenticado" };
  if (typeof usuarioId !== "string" || usuarioId.length === 0 || usuarioId.length > 191) return { erro: SEM_CARTAO };
  try {
    const cartao = await lerCartaoDePerfil(ctx, usuarioId);
    return cartao ? { cartao } : { erro: SEM_CARTAO };
  } catch (err) {
    console.error("[lerCartaoDePerfilAction]", err);
    return { erro: SEM_CARTAO };
  }
}

export type OpcoesDoPerfilState = { error: string } | { success: true } | null;

/**
 * Sua conta › "O que os colegas veem": só a própria pessoa liga ou desliga.
 * A auditoria registra quais opções mudaram, sem o conteúdo (nem a data nem o
 * texto), como no aniversário.
 */
export async function salvarOQueOsColegasVeem(_prev: OpcoesDoPerfilState, form: FormData): Promise<OpcoesDoPerfilState> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Não autenticado" };

  const lido = lerOpcoesDoFormulario(form);
  if ("erro" in lido) return { error: lido.erro };

  let mudou: string[];
  try {
    const antes = await lerMinhasOpcoesDoPerfil(ctx);
    mudou = opcoesQueMudaram(antes, lido.opcoes);
    if (mudou.length === 0) return { success: true };
    await gravarMinhasOpcoesDoPerfil(ctx, lido.opcoes);
  } catch (err) {
    console.error("[salvarOQueOsColegasVeem]", err);
    return { error: "Erro ao salvar. Tente novamente." };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "user.perfil_visivel_update",
    entityType: "User",
    entityId: ctx.userId,
    metadata: { opcoes: mudou },
  });
  revalidatePath("/configuracoes");
  return { success: true };
}
