// Cadastro dos dependentes pelo nome no DP 2 (07/12/2026, achados da validação
// das funcionalidades 762 e 776). Antes, o dependente só entrava pelo link de
// admissão ou pela importação do eSocial; o contrato guardava só a quantidade
// (IRRF e salário-família), e o plano de saúde, a ficha de registro e o S-1210
// não tinham quem listar.
//
// Puro, sem banco.

import { cpfValido } from "./esocial/documentos";

export const PARENTESCOS = {
  FILHO: "Filho(a)",
  ENTEADO: "Enteado(a)",
  CONJUGE: "Cônjuge",
  COMPANHEIRO: "Companheiro(a)",
  PAIS: "Pai/Mãe",
  OUTRO: "Outro",
} as const;
export type Parentesco = keyof typeof PARENTESCOS;

export type DependenteLido = {
  nome: string;
  cpf: string | null;
  nascimento: string | null;
  parentesco: Parentesco;
  irrf: boolean;
  salarioFamilia: boolean;
};

const ehParentesco = (v: string): v is Parentesco => v in PARENTESCOS;

/** Confere o formulário do dependente. Nascimento em AAAA-MM-DD, até hoje. */
export function lerDependente(
  e: { nome: string; cpf: string; nascimento: string; parentesco: string; irrf: boolean; salarioFamilia: boolean },
  hoje: string
): { ok: true; dependente: DependenteLido } | { ok: false; erro: string } {
  const nome = e.nome.trim().replace(/\s+/g, " ").slice(0, 180);
  if (nome.length < 3) return { ok: false, erro: "Informe o nome do dependente." };
  if (!ehParentesco(e.parentesco)) return { ok: false, erro: "Escolha o parentesco." };
  const cpf = e.cpf.replace(/\D/g, "");
  if (cpf && !cpfValido(cpf)) return { ok: false, erro: "O CPF do dependente não confere: confira os 11 algarismos." };
  const nascimento = e.nascimento.trim();
  if (nascimento && !/^\d{4}-\d{2}-\d{2}$/.test(nascimento)) return { ok: false, erro: "Informe a data de nascimento." };
  if (nascimento && nascimento > hoje) return { ok: false, erro: "A data de nascimento é depois de hoje." };
  // O salário-família é dos filhos e enteados (Lei 8.213, art. 65); o eSocial
  // pede o CPF de todo dependente no IRRF e no salário-família.
  if (e.salarioFamilia && e.parentesco !== "FILHO" && e.parentesco !== "ENTEADO") return { ok: false, erro: "O salário-família é só de filho ou enteado." };
  if ((e.irrf || e.salarioFamilia) && !cpf) return { ok: false, erro: "Para o IRRF e o salário-família, o eSocial pede o CPF do dependente." };
  if (e.salarioFamilia && !nascimento) return { ok: false, erro: "Para o salário-família, informe a data de nascimento (vale até os 14 anos)." };
  return { ok: true, dependente: { nome, cpf: cpf || null, nascimento: nascimento || null, parentesco: e.parentesco, irrf: e.irrf, salarioFamilia: e.salarioFamilia } };
}
