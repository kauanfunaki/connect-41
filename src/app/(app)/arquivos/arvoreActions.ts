"use server";

// A setinha ▸ da lista dos Arquivos (18/12/2026, MEL-1477, decisão E1): abre
// embaixo de uma pasta as subpastas e os arquivos dela, sem sair da tela. Só
// lê: a régua é a de abrir a pasta (`filhosDaPasta` → `pastaParaAEquipe`), e
// a pasta fora do alcance responde como a que não existe.

import { getAuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { MODULO_ARQUIVOS } from "@/lib/drive/regras";
import { filhosDaPasta } from "@/lib/drive/servidor";
import { COLUNAS_DA_PASTA, ordemDoValor } from "@/lib/drive/ordem";
import type { FilhosNaTela } from "@/lib/drive/tela";

/** Até onde o "Mostrar mais" anda: uma pasta com mais que isso se abre pelo nome. */
const DESDE_MAXIMO = 5_000;

export async function abrirNaLista(pastaId: string, ordem: unknown, desde = 0): Promise<{ ok: true; filhos: FilhosNaTela } | { error: string }> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Sua sessão expirou. Entre de novo." };
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS))) return { error: "Os Arquivos estão desligados neste escritório." };
  if (typeof pastaId !== "string" || pastaId.length === 0 || pastaId.length > 191) return { error: "Pasta não encontrada." };
  const inicio = Number.isInteger(desde) && desde >= 0 && desde <= DESDE_MAXIMO ? desde : 0;
  const filhos = await filhosDaPasta(ctx, pastaId, ordemDoValor(COLUNAS_DA_PASTA, ordem), inicio);
  return filhos ? { ok: true, filhos } : { error: "Pasta não encontrada." };
}
