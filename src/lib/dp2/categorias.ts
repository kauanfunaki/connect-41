// As categorias de trabalhador do DP 2 (Tabela 1 do eSocial) e o regime de
// cálculo de cada uma (12/11/2026, fase 3d).
//
// - CLT: empregado (101 a 111). Folha completa, FGTS, férias, 13º, rescisão,
//   S-2200/S-2299.
// - CONTRIBUINTE_INDIVIDUAL: sócio com pró-labore (723) e autônomo por RPA
//   (701). INSS de 11% retido até o teto, IRRF pela tabela, 20% patronal (ou
//   no DAS); sem FGTS, férias, 13º e provisões. S-2300/S-2399 (opcionais).
// - ESTAGIARIO: estagiário (901). Bolsa só com IRRF; sem INSS, FGTS e
//   encargos. S-2300/S-2399 obrigatórios.
//
// Puro, sem banco.

export type RegimeDoTrabalhador = "CLT" | "CONTRIBUINTE_INDIVIDUAL" | "ESTAGIARIO";

export const CATEGORIAS: [string, string][] = [
  ["101", "101 · Empregado geral"],
  ["102", "102 · Empregado rural"],
  ["103", "103 · Aprendiz"],
  ["104", "104 · Empregado doméstico"],
  ["105", "105 · Contrato por prazo determinado"],
  ["106", "106 · Contrato temporário"],
  ["111", "111 · Contrato intermitente"],
  ["723", "723 · Sócio com pró-labore"],
  ["701", "701 · Autônomo (RPA)"],
  ["901", "901 · Estagiário"],
];

export function regimeDaCategoria(categoria: string | null | undefined): RegimeDoTrabalhador {
  if (categoria === "901") return "ESTAGIARIO";
  if (categoria === "701" || categoria === "723") return "CONTRIBUINTE_INDIVIDUAL";
  return "CLT";
}

/** Sem vínculo de emprego: não entra em 13º, férias, rescisão, S-2200 e S-2299. */
export const semVinculo = (categoria: string | null | undefined) => regimeDaCategoria(categoria) !== "CLT";

/**
 * Por que o contrato fica fora da folha de 13º (1ª e 2ª parcela), ou null se
 * entra. Bug-1057, 04/12/2026: a tela «Quem entra no 13º» e o cálculo leem
 * esta mesma regra, para a lista não prometer quem o cálculo deixa de fora.
 *
 * - Intermitente (111): recebe o 13º proporcional junto de cada convocação
 *   (CLT, art. 452-A, § 6º, III), então não tem 13º anual.
 * - Estagiário (901): estágio não é emprego (Lei 11.788/2008, art. 3º) e a lei
 *   não prevê 13º; o que ela garante é o recesso (art. 13).
 * - Sócio com pró-labore (723) e autônomo por RPA (701): sem vínculo de
 *   emprego, sem 13º (Lei 4.090/1962 vale só para empregado).
 */
export function motivoForaDoDecimoAnual(categoria: string | null | undefined): string | null {
  if (categoria === "111") return "intermitente: o 13º é pago a cada convocação";
  const regime = regimeDaCategoria(categoria);
  if (regime === "ESTAGIARIO") return "estagiário: estágio não tem 13º";
  if (regime === "CONTRIBUINTE_INDIVIDUAL") return categoria === "701" ? "autônomo: sem vínculo de emprego" : "sócio com pró-labore: sem vínculo de emprego";
  return null;
}

/** Entra na folha de 13º (1ª e 2ª parcela): empregado, exceto o intermitente. */
export const entraNoDecimoAnual = (categoria: string | null | undefined) => motivoForaDoDecimoAnual(categoria) === null;

/**
 * O salário do contrato é obrigatório, exceto no autônomo por RPA (701): ele
 * pode ficar com 0 e ter o serviço de cada mês lançado na rubrica 082 (o
 * S-2300 sai como salário variável). Bug-740, 17/11/2026.
 */
export function salarioValido(salario: number | null, categoria: string | null | undefined): salario is number {
  if (salario === null || salario < 0) return false;
  return salario > 0 || categoria === "701";
}

export const SALARIO_OBRIGATORIO = "Informe o salário (só o autônomo por RPA pode ficar com 0 e lançar o serviço no mês).";

/** A alíquota do INSS retido do contribuinte individual pela empresa (Lei 10.666/2003, art. 4º). */
export const INSS_CONTRIBUINTE_INDIVIDUAL = 11;

/** Empregado doméstico (categoria 104): encargos da LC 150/2015 e o DAE do Simples Doméstico (funcionalidade-777). */
export const ehDomestico = (categoria: string | null | undefined) => categoria === "104";
