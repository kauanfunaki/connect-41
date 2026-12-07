// Utilitários do DP 2 (30/11/2026, funcionalidade-765): vencimento dos
// dependentes, a rotina automática da competência e o simulador de custo.
//
// Puro, sem banco.

import { r2 } from "@/lib/rescisao/constantes";
import type { CalculoDaPessoa } from "./mensal";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** O aniversário de `anos` anos de quem nasceu na data. */
export function aniversario(nascimento: string, anos: number): string {
  const d = dia(nascimento);
  return iso(new Date(Date.UTC(d.getUTCFullYear() + anos, d.getUTCMonth(), d.getUTCDate())));
}

export function idade(nascimento: string, hoje: string): number {
  const n = dia(nascimento);
  const h = dia(hoje);
  let anos = h.getUTCFullYear() - n.getUTCFullYear();
  if (h.getUTCMonth() < n.getUTCMonth() || (h.getUTCMonth() === n.getUTCMonth() && h.getUTCDate() < n.getUTCDate())) anos--;
  return anos;
}

// ─── Dependentes ────────────────────────────────────────────────────────────

/** Salário-família: até completar 14 anos (Lei 8.213/1991, art. 65). */
export const IDADE_LIMITE_SALARIO_FAMILIA = 14;
/** IRRF: filho até 21 anos, ou 24 cursando o ensino superior ou técnico (Lei 9.250/1995, art. 35, § 1º). */
export const IDADE_LIMITE_IRRF = 21;
export const IDADE_LIMITE_IRRF_ESTUDANTE = 24;

export type SituacaoDoVencimento = "EM_DIA" | "VENCE_EM_BREVE" | "VENCIDO" | "SEM_DATA" | "SEM_DIREITO";

export type DependenteParaVencimento = {
  id: string;
  nome: string;
  nascimento: string | null;
  /** O parentesco: só o filho (e o enteado ou tutelado) perde a dependência pela idade. */
  filho: boolean;
  salarioFamilia: boolean;
  irrf: boolean;
  vencimentoSalarioFamilia: string | null;
  vencimentoIrrf: string | null;
};

export type VencimentoDoDependente = {
  id: string;
  nome: string;
  idade: number | null;
  salarioFamilia: { situacao: SituacaoDoVencimento; vence: string | null; comprovante: string } | null;
  irrf: { situacao: SituacaoDoVencimento; vence: string | null; motivo: string } | null;
};

const situacao = (vence: string | null, hoje: string): SituacaoDoVencimento => {
  if (!vence) return "SEM_DATA";
  if (vence < hoje) return "VENCIDO";
  const em30 = iso(new Date(dia(hoje).getTime() + 30 * 86_400_000));
  return vence <= em30 ? "VENCE_EM_BREVE" : "EM_DIA";
};

/**
 * A situação de cada vínculo do dependente: o salário-família pede o atestado
 * de vacinação (até 6 anos, todo ano) ou a frequência escolar (a partir de 7,
 * todo semestre) e acaba aos 14 anos; a dependência no IRRF do filho acaba aos
 * 21 anos (24 se estudante). O vencimento informado vale; sem ele, a idade-limite.
 */
export function vencimentoDoDependente(d: DependenteParaVencimento, hoje: string): VencimentoDoDependente {
  const anos = d.nascimento ? idade(d.nascimento, hoje) : null;
  let salarioFamilia: VencimentoDoDependente["salarioFamilia"] = null;
  if (d.salarioFamilia) {
    const limite = d.nascimento ? aniversario(d.nascimento, IDADE_LIMITE_SALARIO_FAMILIA) : null;
    const comprovante = anos === null ? "Comprovante do salário-família" : anos < 7 ? "Atestado de vacinação (anual)" : "Frequência escolar (semestral)";
    if (limite && limite <= hoje) salarioFamilia = { situacao: "SEM_DIREITO", vence: limite, comprovante: "Completou 14 anos: sai do salário-família" };
    else {
      const vence = d.vencimentoSalarioFamilia && limite ? (d.vencimentoSalarioFamilia < limite ? d.vencimentoSalarioFamilia : limite) : d.vencimentoSalarioFamilia;
      salarioFamilia = { situacao: situacao(vence, hoje), vence, comprovante };
    }
  }
  let irrf: VencimentoDoDependente["irrf"] = null;
  if (d.irrf) {
    if (!d.filho) irrf = { situacao: d.vencimentoIrrf ? situacao(d.vencimentoIrrf, hoje) : "EM_DIA", vence: d.vencimentoIrrf, motivo: "Sem idade-limite (cônjuge, pais…)" };
    else {
      const padrao = d.nascimento ? aniversario(d.nascimento, IDADE_LIMITE_IRRF) : null;
      const vence = d.vencimentoIrrf ?? padrao;
      const motivo = d.vencimentoIrrf && padrao && d.vencimentoIrrf > padrao ? "Estudante: até 24 anos, renovado" : "Filho: até 21 anos (24 se estudante)";
      irrf = { situacao: vence && d.nascimento && vence > aniversario(d.nascimento, IDADE_LIMITE_IRRF_ESTUDANTE) ? "VENCIDO" : situacao(vence, hoje), vence, motivo };
    }
  }
  return { id: d.id, nome: d.nome, idade: anos, salarioFamilia, irrf };
}

/** A data nova de uma renovação, conferida. A do IRRF de filho vai até os 24 anos. */
export function lerRenovacao(e: { vence: string }, hoje: string): { ok: true; vence: string } | { ok: false; erro: string } {
  if (!DATA.test(e.vence)) return { ok: false, erro: "Informe até quando vale a renovação." }; // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos — regex sem quantificador aninhado, sem retrocesso exponencial (MEL-1032)
  if (e.vence <= hoje) return { ok: false, erro: "A renovação vale para uma data futura." };
  return { ok: true, vence: e.vence };
}

/** Quantos dependentes em dia o contrato conta no mês (salário-família e IRRF). */
export function contagensEmDia(lista: readonly VencimentoDoDependente[]): { filhosSalarioFamilia: number; dependentesIrrf: number } {
  const valeSf = (s?: SituacaoDoVencimento) => s === "EM_DIA" || s === "VENCE_EM_BREVE";
  const valeIr = (s?: SituacaoDoVencimento) => s === "EM_DIA" || s === "VENCE_EM_BREVE" || s === "SEM_DATA";
  return {
    filhosSalarioFamilia: lista.filter((d) => d.salarioFamilia && valeSf(d.salarioFamilia.situacao)).length,
    dependentesIrrf: lista.filter((d) => d.irrf && valeIr(d.irrf.situacao)).length,
  };
}

// ─── Rotina automática ──────────────────────────────────────────────────────

export type RotinaDaEmpresa = { companyId: string; dia: number; calcular: boolean; ultima: string | null };

/** Lê o dia da rotina (1 a 28, para caber em todo mês; em branco = sem rotina). */
export function lerRotina(diaTxt: string): { ok: true; dia: number | null } | { ok: false; erro: string } {
  if (!diaTxt.trim()) return { ok: true, dia: null };
  const d = Number(diaTxt);
  if (!Number.isInteger(d) || d < 1 || d > 28) return { ok: false, erro: "O dia da rotina vai de 1 a 28 (para existir em todo mês)." };
  return { ok: true, dia: d };
}

/** A rotina roda no dia configurado (ou depois, se o servidor estava parado), uma vez por mês. */
export function rotinaDeveRodar(r: RotinaDaEmpresa, hoje: string): { roda: boolean; competencia: string } {
  const competencia = hoje.slice(0, 7);
  const diaDeHoje = Number(hoje.slice(8, 10));
  return { roda: diaDeHoje >= r.dia && r.ultima !== competencia, competencia };
}

// ─── Simulador de custo ─────────────────────────────────────────────────────

export type CustoSimulado = {
  bruto: number;
  liquido: number;
  inss: number;
  irrf: number;
  fgts: number;
  encargos: number;
  provisoes: number;
  /** O custo do mês para a empresa: o bruto, os encargos (com o FGTS) e as provisões de férias e 13º. */
  custoMensal: number;
  custoAnual: number;
};

export function custoDoCalculo(c: CalculoDaPessoa): CustoSimulado {
  const custoMensal = r2(c.proventos + c.encargos.total + c.provisoes.total);
  return {
    bruto: c.proventos,
    liquido: c.liquido,
    inss: c.inss?.valor ?? 0,
    irrf: c.irrf?.valor ?? 0,
    fgts: c.fgts,
    encargos: c.encargos.total,
    provisoes: c.provisoes.total,
    custoMensal,
    custoAnual: r2(custoMensal * 12),
  };
}
