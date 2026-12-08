// Quem vê o salário no DP (08/12/2026) — regra pura, sem banco.
//
// PROVISÓRIO, até a decisão do Kauan. Duas portas abriam o salário a quem não
// devia ver:
//
// 1. A etapa 2 do DP único copiou o "Também em…" do antigo Quadro de pessoal
//    para DP › Colaboradores: um setor como o Recrutamento, que via a lista de
//    pessoas, passou a ver o salário do contrato. Quem entra na tela **só pelo
//    "Também em…"** (não é do setor dono, nem Administrador/Diretoria) e não
//    tem a permissão de ver salário (Configurações › Permissões › Dados
//    sensíveis) fica com o salário "Restrito".
// 2. A etapa 4 trouxe a empresa do escritório para o DP: o salário da equipe é
//    dado sensível. Quem não tem a permissão vê "Restrito" — agora também na
//    competência e no holerite dessa empresa (a etapa 4 deixou "a confirmar").
//
// Para mudar a decisão, mude só `motivoDoSalarioRestrito` (por exemplo, para
// liberar o "Também em…" sem a permissão, devolva null no primeiro caso): a
// tela, as ações e as rotas de arquivo leem a resposta daqui.

import { isFullAccess } from "@/lib/auth/papeis";
import type { AuthContext } from "@/lib/auth/context";

/** Por que o salário fica restrito: nada (null), a tela pelo "Também em…" ou a equipe do escritório. */
export type MotivoDoSalarioRestrito = "tambem-em" | "equipe" | null;

/**
 * Se a pessoa entra na tela só pelo "Também em…": não é do setor dono (o
 * primeiro de `setoresDaTela`) e não é Administrador, Super Admin ou Diretoria
 * (que veem todos os setores).
 */
export function entraSoPeloTambemEm(ctx: Pick<AuthContext, "role" | "sectors">, setoresDaTela: readonly string[]): boolean {
  if (isFullAccess(ctx.role)) return false;
  const dono = setoresDaTela[0];
  if (!dono) return false;
  return !ctx.sectors.includes(dono);
}

export function motivoDoSalarioRestrito(p: { temPermissaoDeSalario: boolean; soPeloTambemEm: boolean; daEquipe: boolean }): MotivoDoSalarioRestrito {
  if (p.temPermissaoDeSalario) return null;
  if (p.soPeloTambemEm) return "tambem-em";
  if (p.daEquipe) return "equipe";
  return null;
}

/** A frase que a tela e as ações mostram no lugar do contrato e dos valores. */
export const TEXTO_DO_SALARIO_RESTRITO: Record<Exclude<MotivoDoSalarioRestrito, null>, string> = {
  "tambem-em":
    "O salário é dado sensível: o seu setor usa esta tela pelo “Também em…”, e o contrato e os valores da folha abrem só para o setor do DP ou para quem tem a permissão de ver salário (Configurações › Permissões › Dados sensíveis).",
  equipe:
    "O salário da equipe do escritório é dado sensível: o contrato e os valores da folha abrem só para quem tem a permissão de ver salário (Configurações › Permissões › Dados sensíveis).",
};
