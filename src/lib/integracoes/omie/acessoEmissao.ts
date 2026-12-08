// Quem vê, quem emite e quem cancela NFS-e pelo Connect (Fase 2 do Omie, 13/10/2026).
//
// O plano de 23/09 pedia "só administrador do setor emite". Em 02/12/2026
// (melhoria-984) o Kauan abriu a emissão para o usuário comum do setor: no BPO
// é ele quem emite a nota no dia a dia. Cancelar continua com o administrador
// do setor — a regra de 13/10 tira do usuário comum o desfazer. Ver a lista do
// que foi emitido é como ver qualquer tela do setor. Função pura, sem banco nem
// cabeçalho, para a regra ter teste com perfil simulado (a conta do Kauan é
// admin e vê tudo).
//
// Os níveis são os de sempre (`canViewSector`/`canActOnSector`/
// `canManageSector`), presos ao setor que opera o módulo neste escritório — o
// BPO, salvo transferência.

import { canViewSector } from "@/lib/auth/papeis";
import type { AuthContext } from "@/lib/auth/context";
import { acessoAGravarNoOmie } from "./permissaoDeGravacao";

export const MODULO_EMITIR_NFSE = "bpo_emitir_nfse";

export type AcessoAEmissao = { ver: boolean; emitir: boolean; cancelar: boolean };

/**
 * - módulo desligado: ninguém, administrador do escritório inclusive;
 * - administrador do setor (e do escritório): vê, emite e cancela;
 * - usuário comum do setor: vê e emite, mas não cancela;
 * - leitura geral (READONLY): só vê;
 * - outro setor: nem vê;
 * - assinatura vencida: vê, mas não emite nem cancela.
 *
 * Emitir e cancelar são o "gravar" e o "desfazer" da regra geral de gravação
 * no Omie (`permissaoDeGravacao.ts`, 08/12/2026, MEL-1150), que nasceu desta.
 */
export function acessoAEmissao(
  ctx: Pick<AuthContext, "role" | "sectors" | "subscriptionReadOnly">,
  setor: string | readonly string[],
  ligado: boolean
): AcessoAEmissao {
  if (!ligado) return { ver: false, emitir: false, cancelar: false };
  const grava = acessoAGravarNoOmie(ctx, setor, ligado);
  return { ver: canViewSector(ctx, setor), emitir: grava.gravar, cancelar: grava.desfazer };
}
