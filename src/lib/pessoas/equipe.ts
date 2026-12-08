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

/**
 * O módulo dos Colaboradores do DP. Até 07/12/2026 era o do Quadro de pessoal
 * (`recrutamento_colaboradores_clientes`); na etapa 2 do DP único (MIG-1173,
 * decisão 1: uma lista só) o Quadro juntou-se aos Colaboradores do DP
 * (`dp2_colaboradores`), e a migration 20261208010000_dp_unico_etapa_2 passou
 * o "Também em…" de um para o outro — quem via a equipe continua vendo.
 */
export const MODULO_DA_EQUIPE = "dp2_colaboradores";

/**
 * O recorte das pessoas que a consulta pode trazer: o escritório inteiro para
 * quem vê a equipe; para os outros, só quem não é da equipe interna.
 */
export function ondeAsPessoasVisiveis(tenantId: string, veAEquipe: boolean): { tenantId: string; isInternal?: false } {
  return veAEquipe ? { tenantId } : { tenantId, isInternal: false };
}
