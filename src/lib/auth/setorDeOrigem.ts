import type { UserRole } from "@/generated/prisma/enums";

// O setor de origem (02/12/2026, Ajustes Gerais 6D, BUG-963; decisões 25 e 43
// do Kauan). Quem tem acesso a todos os setores — o Administrador e o Super
// Admin — navega "dentro" de qualquer um, e os formulários usavam esse setor
// como o de quem pede: um super admin dentro do Fiscal abria transferência e
// chamado "do Fiscal". Agora o que a pessoa envia sai com o setor real dela.
//
// O valor vem do cadastro (User.originSectorCode), viaja no token da sessão e
// chega pelo cabeçalho que o proxy põe só no escritório de origem: visitando
// outro escritório, onde o código pode nem existir, não há setor de origem e
// vale o seletor de sempre. Puro (sem Prisma): o proxy importa daqui.

/** O cabeçalho que o proxy põe com o setor de origem (e tira se vier do cliente). */
export const HEADER_SETOR_DE_ORIGEM = "x-user-origin-sector";

/** Os papéis que têm setor de origem — e para quem ele é obrigatório no cadastro. */
export const PAPEIS_COM_SETOR_DE_ORIGEM: readonly UserRole[] = ["SUPER_ADMIN", "ADMIN"];

export function temSetorDeOrigem(role: UserRole): boolean {
  return PAPEIS_COM_SETOR_DE_ORIGEM.includes(role);
}

/**
 * O setor que vai como "de quem fez" no que a pessoa envia: o de origem, para
 * o Administrador e o Super Admin que o têm no escritório em que estão. Nulo:
 * não há (outro papel, cadastro sem o campo, visita a outro escritório), e
 * quem chama segue como antes — o setor escolhido ou o ativo.
 */
export function setorDeOrigem(ctx: { role: UserRole; originSector?: string | null }): string | null {
  return temSetorDeOrigem(ctx.role) && ctx.originSector ? ctx.originSector : null;
}
