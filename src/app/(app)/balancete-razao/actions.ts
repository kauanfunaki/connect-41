"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { rotaDoEnvio, rotaDosEnvios } from "@/lib/envios/regras";
import { ehCompetencia, MODULO_DO_BALANCETE } from "@/lib/contabil/dominio/regras";
import { empresaDoBalancete } from "@/lib/contabil/dominio/servidor";
import { prepararEnvioDasDemonstracoes } from "@/lib/contabil/dominio/demonstracoesServidor";

/**
 * "Enviar ao cliente" das demonstrações (18/12/2026, FUN-1467): gera o PDF, guarda nos Arquivos da
 * empresa e abre o envio em rascunho, com o PDF anexo, para a pessoa conferir e publicar no portal.
 * A tela liga a empresa e a competência (`bind`); tudo é conferido de novo aqui.
 */
export async function enviarDemonstracoesAoCliente(empresaId: string, mes: string): Promise<{ error: string } | void> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Não autenticado." };
  if (!(await podeNoModulo(ctx, MODULO_DO_BALANCETE, "agir"))) return { error: "Sem acesso ao balancete." };
  if (!ehCompetencia(mes)) return { error: "Competência inválida." };
  const empresa = await empresaDoBalancete(ctx, empresaId);
  if (!empresa) return { error: "Empresa não encontrada." };
  const foraDoFoco = await recusaDoFoco(ctx, [empresa.id]);
  if (foraDoFoco) return { error: foraDoFoco };
  const r = await prepararEnvioDasDemonstracoes(ctx, empresa.id, mes);
  if (!r.ok) return { error: r.erro };
  revalidatePath(rotaDosEnvios());
  revalidatePath("/arquivos");
  redirect(rotaDoEnvio(r.envioId));
}
