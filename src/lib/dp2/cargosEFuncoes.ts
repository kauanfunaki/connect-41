// Cargos e funções do DP 2 (30/11/2026, funcionalidade-758).
//
// Como na Domínio (Arquivo › Cargos e Funções): o cargo (o catálogo de cargos
// da empresa, o mesmo do RH) e a função, cada um com o CBO 2002. O contrato
// escolhe os dois, e o S-2200 leva nmCargo/CBOCargo e nmFuncao/CBOFuncao.
//
// Puro, sem banco.

/** O CBO 2002 tem 6 dígitos ("4110-10" vira "411010"). */
export function lerCbo(v: string): string | null {
  const d = v.replace(/\D/g, "");
  return d.length === 6 ? d : null;
}

const ERRO_DO_CBO = "O CBO 2002 tem 6 dígitos (ex.: 4110-10).";

/**
 * O CBO de um cargo já cadastrado (bug-1074, 04/12/2026): vazio tira o CBO do
 * cargo, para desfazer um código posto por engano; preenchido, 6 dígitos. O
 * cargo novo e a função continuam exigindo o CBO (lerCargoOuFuncao).
 */
export function lerCboDoCargo(v: string): { ok: true; cbo: string | null } | { ok: false; erro: string } {
  if (!v.trim()) return { ok: true, cbo: null };
  const cbo = lerCbo(v);
  return cbo ? { ok: true, cbo } : { ok: false, erro: ERRO_DO_CBO };
}

export function lerCargoOuFuncao(e: { nome: string; cbo: string; descricao: string }): { ok: true; dados: { nome: string; cbo: string; descricao: string | null } } | { ok: false; erro: string } {
  const nome = e.nome.trim().slice(0, 100);
  if (nome.length < 2) return { ok: false, erro: "Informe o nome." };
  const cbo = lerCbo(e.cbo);
  if (!cbo) return { ok: false, erro: ERRO_DO_CBO };
  return { ok: true, dados: { nome, cbo, descricao: e.descricao.trim().slice(0, 999) || null } };
}

/** O CBO que vai no S-2200: o informado no contrato; sem ele, o do cargo. */
export const cboDoCargo = (doContrato: string | null | undefined, doCargo: string | null | undefined) => doContrato || doCargo || null;
