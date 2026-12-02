// Quem faz o quê no Repositório de fluxos (10/11/2026, pedido do Kauan). Puro.
//
// As mesmas regras do Repositório de manuais, o vizinho do Apoio:
// - ver o repositório de um setor: quem vê o setor (`canViewSector`) — a
//   Diretoria lê desde 02/12/2026 (FUN-962), como nos manuais; até então era
//   quem age no setor, e ela não via nada;
// - criar pasta e fluxo, salvar versão e anexar: quem pode agir no setor;
// - excluir pasta, fluxo e anexo: só o Administrador ou o Super Admin
//   (`podeExcluir`), e no setor que ele gerencia.

import { canActOnSector, canManageSector, canViewSector, podeExcluir } from "@/lib/auth/papeis";
import type { AuthContext } from "@/lib/auth/context";

export const MODULO_FLUXOS = "bpo_fluxos";

type Quem = Pick<AuthContext, "role" | "sectors" | "subscriptionReadOnly">;

export const podeVerOsFluxos = (ctx: Quem, setor: string) => canViewSector(ctx, setor);
export const podeEditarOsFluxos = (ctx: Quem, setor: string) => canActOnSector(ctx, setor);
export const podeExcluirDosFluxos = (ctx: Quem, setor: string) => podeExcluir(ctx) && canManageSector(ctx, setor);

/**
 * Excluir um fluxo: quem exclui no setor, ou o autor do fluxo ainda em versão 0
 * — o rascunho que ele gerou com a Ceci e desistiu (decisão 31, 02/12/2026,
 * funcionalidade-983). Depois da versão 1, só quem exclui no setor.
 */
export const podeExcluirEsteFluxo = (ctx: Quem & { userId: string | null }, setor: string, fluxo: { versao: number; criadoPorId: string | null }) =>
  podeExcluirDosFluxos(ctx, setor) || (fluxo.versao === 0 && !!ctx.userId && fluxo.criadoPorId === ctx.userId && podeEditarOsFluxos(ctx, setor));

/** "AAAA-MM-DD" de uma coluna `@db.Date` (o Prisma devolve meia-noite UTC). */
export const dataDoBanco = (d: Date | null | undefined): string | null => (d ? d.toISOString().slice(0, 10) : null);

/** A data do formulário ("AAAA-MM-DD") para a coluna `@db.Date`; vazia ou inválida vira nula. */
export function dataParaOBanco(valor: string | null | undefined): Date | null {
  if (!valor || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null;
  const d = new Date(`${valor}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== valor ? null : d;
}
