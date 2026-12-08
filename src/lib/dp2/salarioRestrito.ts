// Quem vê o salário no DP — regra pura, sem banco.
//
// Duas portas abriam o salário a quem não devia ver:
//
// 1. A etapa 2 do DP único copiou o "Também em…" do antigo Quadro de pessoal
//    para DP › Colaboradores: um setor como o Recrutamento, que via a lista de
//    pessoas, passou a ver o salário do contrato. Decisão do Kauan (08/12/2026):
//    "a opção de privar ou não pro setor que tem permissão nessa tela". Cada
//    setor do "Também em…" de uma tela com salário (`TELAS_COM_SALARIO`) tem a
//    opção "Ver salário" (`TenantModuleSector.verSalario`, Configurações ›
//    Setores e módulos), **desligada por padrão**. Desligada, quem entra só
//    pelo "Também em…" vê "Restrito", mesmo com a permissão de ver salário;
//    ligada, vê quem também tem a permissão (Configurações › Permissões ›
//    Dados sensíveis). O setor dono (DP), o Administrador, o Super Admin e a
//    Diretoria seguem como antes.
// 2. A etapa 4 trouxe a empresa do escritório para o DP: o salário da equipe é
//    dado sensível. Quem não tem a permissão vê "Restrito" — no contrato, na
//    competência e no holerite dessa empresa.
//
// A tela, as ações e as rotas de arquivo leem a resposta daqui
// (`salarioRestritoServidor.ts` junta o banco).

import { isFullAccess } from "@/lib/auth/papeis";
import type { AuthContext } from "@/lib/auth/context";

/**
 * As telas que mostram salário e valores da folha: o "Também em…" delas ganha
 * a opção "Ver salário" em Configurações › Setores e módulos. O Painel do DP
 * entrou em 08/12/2026 (BUG-1273): os Indicadores e o relatório montado, que
 * moram nele, mostram o salário e os valores da folha por pessoa. Férias e
 * Rescisões também (decisão do Kauan, 08/12/2026, BUG-1273, item 13): a
 * simulação e as gravadas são tiradas do salário.
 */
export const TELAS_COM_SALARIO: ReadonlySet<string> = new Set(["dp2_colaboradores", "dp2_competencia", "dp2_decimo", "dp2_painel", "dp2_ferias", "dp2_rescisoes"]);

/**
 * Por que o salário fica restrito: nada (null); a tela pelo "Também em…" com
 * a opção desligada; o setor liberado, mas a pessoa sem a permissão; ou a
 * equipe do escritório sem a permissão.
 */
export type MotivoDoSalarioRestrito = "tambem-em" | "sem-permissao" | "equipe" | null;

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

/**
 * Se algum setor da pessoa que abre a tela pelo "Também em…" tem a opção
 * "Ver salário" ligada. Basta um: quem é do Recrutamento e do Comercial vê se
 * um dos dois foi liberado.
 */
export function tambemEmLiberaOSalario(ctx: Pick<AuthContext, "sectors">, setoresDaTela: readonly string[], liberados: ReadonlySet<string>): boolean {
  const compartilhados = setoresDaTela.slice(1);
  return ctx.sectors.some((s) => compartilhados.includes(s) && liberados.has(s));
}

export function motivoDoSalarioRestrito(p: { temPermissaoDeSalario: boolean; soPeloTambemEm: boolean; tambemEmLiberado: boolean; daEquipe: boolean }): MotivoDoSalarioRestrito {
  if (p.soPeloTambemEm) {
    if (!p.tambemEmLiberado) return "tambem-em";
    if (!p.temPermissaoDeSalario) return "sem-permissao";
    return null;
  }
  if (p.daEquipe && !p.temPermissaoDeSalario) return "equipe";
  return null;
}

/** A frase que a tela e as ações mostram no lugar do contrato e dos valores. */
export const TEXTO_DO_SALARIO_RESTRITO: Record<Exclude<MotivoDoSalarioRestrito, null>, string> = {
  "tambem-em":
    "O salário é dado sensível: o seu setor usa esta tela pelo “Também em…”, sem a opção “Ver salário”. O contrato e os valores da folha abrem para o setor do DP; o Administrador libera o seu setor em Configurações › Setores e módulos.",
  "sem-permissao":
    "O salário é dado sensível: o seu setor vê o salário nesta tela, mas só quem tem a permissão de ver salário (Configurações › Permissões › Dados sensíveis).",
  equipe:
    "O salário da equipe do escritório é dado sensível: o contrato e os valores da folha abrem só para quem tem a permissão de ver salário (Configurações › Permissões › Dados sensíveis).",
};
