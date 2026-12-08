/**
 * O grupo "Colaboradores no DP" da aba Contatos da ficha da empresa (Notion
 * 07/12/2026, ponto 27, opção A, MEL-1204). Regra do Kauan: só aparece para
 * quem é do DP ou tem permissão nesse setor — a mesma porta da tela dos
 * Colaboradores (`abrirTelaDoModulo` do módulo da equipe): o setor que opera o
 * módulo no escritório, os setores do "Também em…" e o administrador, com o
 * módulo ligado. Quem não passa não recebe nem a contagem: a ficha não lê as
 * pessoas para ele.
 *
 * Servidor só (lê os setores do módulo); a regra de papel é `alcancaModulo`.
 */
import type { AuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { MODULO_DA_EQUIPE } from "@/lib/pessoas/equipe";

export function veColaboradoresNaFicha(ctx: AuthContext): Promise<boolean> {
  return podeNoModulo(ctx, MODULO_DA_EQUIPE, "ver");
}
