// O modo de exibição dos Arquivos lembrado por pessoa (18/12/2026, MEL-1478,
// I3) — a leitura e a gravação na preferência `arquivos.exibicao`. A regra
// pura está em ./exibicao.ts. Preferência não derruba tela: sem banco, vale
// Detalhes, e a escolha da pessoa continua na tela até ela sair.

import type { AuthContext } from "@/lib/auth/context";
import { CHAVES_DE_PREFERENCIA, gravarPreferencia, lerPreferencia } from "@/lib/preferencias/servidor";
import { aplicarMudanca, lerExibicao, type PreferenciaDeExibicao } from "./exibicao";

export async function exibicaoDaPessoa(ctx: Pick<AuthContext, "userId" | "tenantId">): Promise<PreferenciaDeExibicao> {
  return lerExibicao(await lerPreferencia(ctx, CHAVES_DE_PREFERENCIA.exibicaoDosArquivos));
}

/** Aplica e grava o que a tela pediu. `false`: o pedido não tinha a forma certa, ou não gravou. */
export async function mudarExibicao(ctx: Pick<AuthContext, "userId" | "tenantId">, mudanca: unknown): Promise<boolean> {
  const nova = aplicarMudanca(await exibicaoDaPessoa(ctx), mudanca);
  if (!nova) return false;
  return gravarPreferencia(ctx, CHAVES_DE_PREFERENCIA.exibicaoDosArquivos, nova);
}
