// Quem grava no Omie pelo Connect (08/12/2026, MEL-1150 fase 1, módulo 1).
//
// Generaliza a regra da NFS-e (`acessoEmissao.ts`): até aqui só a emissão
// gravava no Omie, e a porta dela era "quem é do setor emite, o administrador
// do setor cancela" — desde 02/12/2026 (melhoria-984); antes, só o
// administrador emitia. Os módulos que passam a gravar no Omie (contas,
// compras, cobrança, produção, contratos) usam a mesma régua, cada um preso ao
// setor que opera o módulo dele no escritório (`setoresDoModulo`) — o BPO, salvo
// transferência em Setores e módulos.
//
// - `gravar` (incluir, alterar, baixar, emitir): quem atua no setor —
//   `canActOnSector`, o usuário comum inclusive;
// - `desfazer` (cancelar, estornar, desfazer a baixa): o administrador do setor
//   — `canManageSector`, como o cancelamento da NFS-e;
// - módulo desligado: ninguém, o administrador do escritório inclusive;
// - Diretoria (READONLY) e assinatura em somente leitura: nunca gravam.
//
// Função pura, sem banco nem cabeçalho, para a regra ter teste com perfil
// simulado (a conta do Kauan é admin e vê tudo).

import { canActOnSector, canManageSector } from "@/lib/auth/papeis";
import type { AuthContext } from "@/lib/auth/context";

export type NivelDaGravacao = "gravar" | "desfazer";

export type AcessoAGravar = Record<NivelDaGravacao, boolean>;

type Quem = Pick<AuthContext, "role" | "sectors" | "subscriptionReadOnly">;

export function acessoAGravarNoOmie(ctx: Quem, setor: string | readonly string[], ligado: boolean): AcessoAGravar {
  if (!ligado) return { gravar: false, desfazer: false };
  return { gravar: canActOnSector(ctx, setor), desfazer: canManageSector(ctx, setor) };
}

/** A frase da recusa, para a tela. */
export function recusaDaGravacao(nivel: NivelDaGravacao, ligado: boolean, nomeDoModulo: string): string {
  if (!ligado) return `O módulo ${nomeDoModulo} não está ligado.`;
  return nivel === "gravar"
    ? "Só quem é do setor que opera este módulo grava no Omie."
    : "Só o administrador do setor que opera este módulo desfaz no Omie.";
}
