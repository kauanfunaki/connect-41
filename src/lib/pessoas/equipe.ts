/**
 * Quem vê a equipe do escritório (06/12/2026, MEL-1141, alternativa A do
 * Kauan). Até aqui, "Pessoas" (Geral › Cadastros) listava as fichas internas
 * (`Person.isInternal`) com CPF e dados trabalhistas, e todo usuário abria a
 * lista e a ficha. Agora a ficha interna é do módulo dos Colaboradores: vê
 * quem alcança esse módulo (o setor dono, os setores com quem ele foi
 * compartilhado pelo "Também em…" e o administrador). O contato das empresas
 * clientes, que era a ideia de "Pessoas", virou o cadastro de Contatos.
 *
 * Só regra, sem Prisma: a consulta é `scopedPersonWhere` (src/lib/auth/scope.ts).
 */

/** O módulo dos Colaboradores. O código ficou o de antes para não perder a ordem do menu e os módulos ligados. */
export const MODULO_DA_EQUIPE = "recrutamento_colaboradores_clientes";

/**
 * O recorte das pessoas que a consulta pode trazer: o escritório inteiro para
 * quem vê a equipe; para os outros, só quem não é da equipe interna.
 */
export function ondeAsPessoasVisiveis(tenantId: string, veAEquipe: boolean): { tenantId: string; isInternal?: false } {
  return veAEquipe ? { tenantId } : { tenantId, isInternal: false };
}
