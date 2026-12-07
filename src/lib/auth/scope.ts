import { isFullAccess, scopedSectors, type AuthContext } from "@/lib/auth/context";
import { ondeAsVagasVisiveis, regraDoRecrutador } from "@/lib/recrutamento/acessoVagas";
import { podeNoModulo } from "@/lib/auth/modulo";
import { MODULO_DA_EQUIPE, ondeAsPessoasVisiveis } from "@/lib/pessoas/equipe";

// Filtro de setor de uma consulta, já considerando o SETOR ATIVO (subworkspace).
// Sem setor ativo o resultado é idêntico ao que era antes: tenant inteiro para
// full access, setores da pessoa para os demais.
//
// `__none__` é sentinela para "não pode ver nada" — sem ele, um `in: []` do
// Prisma devolveria zero linhas por acidente em vez de por decisão, e a
// diferença some no dia em que alguém "otimizar" o array vazio.
function sectorWhere(ctx: AuthContext) {
  const codes = scopedSectors(ctx);
  if (codes === null) return { tenantId: ctx.tenantId };
  if (codes.length === 0) return { tenantId: ctx.tenantId, sectorCode: "__none__" };
  return { tenantId: ctx.tenantId, sectorCode: { in: codes } };
}

// Empresas são conhecimento geral da empresa — qualquer usuário autenticado
// do tenant pode VISUALIZAR qualquer uma, independente de setor. O que é
// restrito por papel (não por setor) é CRIAR/EDITAR/EXCLUIR, já controlado
// separadamente por canWrite() nas actions e nas telas.
export async function scopedCompanyWhere(ctx: AuthContext) {
  return { tenantId: ctx.tenantId };
}

// Pessoas também, menos a equipe do próprio escritório (06/12/2026, MEL-1141):
// a ficha interna, com CPF e dados trabalhistas, só para quem alcança o módulo
// dos Colaboradores — ver src/lib/pessoas/equipe.ts. Quem junta outro filtro de
// `isInternal` põe o espalhamento deste DEPOIS, para o recorte valer.
export async function scopedPersonWhere(ctx: AuthContext) {
  // O administrador vê mesmo com o módulo desligado: é quem liga a conta de acesso.
  return ondeAsPessoasVisiveis(ctx.tenantId, isFullAccess(ctx.role) || (await podeNoModulo(ctx, MODULO_DA_EQUIPE, "ver")));
}

/** Abrir um link de Kanban usa permissões, sem o filtro de navegação do setor ativo. */
export function accessiblePipelineWhere(ctx: AuthContext) {
  return sectorWhere({ ...ctx, activeSector: null });
}

export function scopedPipelineWhere(ctx: AuthContext) {
  return sectorWhere(ctx);
}

// Vaga é setor-scoped como Pipeline (mesmo campo sectorCode livre, sem FK), com
// uma exceção: desde 28/09/2026 o Recrutamento vê as vagas de todos os setores,
// menos as que o coordenador dele restringir — ver src/lib/recrutamento/acessoVagas.ts.
export function scopedVagaWhere(ctx: AuthContext) {
  return ondeAsVagasVisiveis(ctx.tenantId, scopedSectors(ctx), regraDoRecrutador(ctx));
}

// Space é setor-scoped como Pipeline/Vaga (mesmo campo sectorCode livre, sem FK).
export function scopedSpaceWhere(ctx: AuthContext) {
  return sectorWhere(ctx);
}

// AssessmentLink (Testes) é setor-scoped como Vaga/Space — campo sectorCode
// próprio, não derivado de Candidatura→Vaga, porque Person não é setor-scoped
// (atravessa DP e Recrutamento) e o teste pode ser gerado direto da ficha do
// candidato, sem candidatura.
export function scopedAssessmentLinkWhere(ctx: AuthContext) {
  return sectorWhere(ctx);
}

// Handoff NÃO acompanha o setor ativo — de propósito, e isto não é descuido.
//
// Transferência é setor↔setor por natureza: se ela sumisse ao trocar o setor
// ativo, o handoff que chega de outro setor ficaria invisível e a transferência
// morreria parada, sem ninguém receber erro. Escopo de handoff continua sendo
// só UserSector ∩ RBAC.
//
// Handoff: ADMIN/SUPER_ADMIN/READONLY (gerência geral) enxergam tudo; quem
// abriu a transferência (controladoria) sempre a enxerga; e membros de
// qualquer setor envolvido (origem ou destino, via handoff_sectors) também.
export function scopedHandoffWhere(ctx: AuthContext) {
  if (isFullAccess(ctx.role)) return { tenantId: ctx.tenantId };
  if (ctx.sectors.length === 0) return { tenantId: ctx.tenantId, requestedBy: ctx.userId };
  return {
    tenantId: ctx.tenantId,
    OR: [
      { fromSector: { in: ctx.sectors } },
      { sectors: { some: { sectorCode: { in: ctx.sectors } } } },
      { requestedBy: ctx.userId },
    ],
  };
}
