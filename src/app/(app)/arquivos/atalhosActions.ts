"use server";

// Fixar e desafixar no início dos Arquivos (18/12/2026, MEL-1477, decisão H1).
// É preferência da pessoa — a faixa é só dela, e nada do escritório muda —, por
// isso não vira registro na Auditoria. Só se fixa o que a pessoa vê: a pasta
// passa pela régua de abrir a pasta, e a empresa tem de ser do escritório.

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { MODULO_ARQUIVOS } from "@/lib/drive/regras";
import { empresaDoDrive, pastaParaAEquipe } from "@/lib/drive/servidor";
import { gravarFixada } from "@/lib/drive/atalhosServidor";
import { MAXIMO_DE_FIXADAS } from "@/lib/drive/atalhos";

export async function fixarNosArquivos(tipo: "pasta" | "empresa", id: string, fixar: boolean): Promise<{ ok: true } | { error: string }> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Sua sessão expirou. Entre de novo." };
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS))) return { error: "Os Arquivos estão desligados neste escritório." };
  if ((tipo !== "pasta" && tipo !== "empresa") || typeof id !== "string" || id.length === 0 || id.length > 191) return { error: "Não encontrado." };
  // Desafixar não confere o acesso: tirar da faixa o que a pessoa deixou de ver também vale.
  if (fixar) {
    const existe = tipo === "pasta" ? await pastaParaAEquipe(ctx, id) : await empresaDoDrive(ctx.tenantId, id);
    if (!existe) return { error: tipo === "pasta" ? "Pasta não encontrada." : "Empresa não encontrada." };
  }
  const r = await gravarFixada(ctx, { tipo, id }, fixar === true);
  if (r.cheia) return { error: `Dá para fixar até ${MAXIMO_DE_FIXADAS}. Desafixe uma antes.` };
  if (!r.ok) return { error: "Não deu para guardar agora. Tente de novo." };
  revalidatePath("/arquivos");
  return { ok: true };
}
