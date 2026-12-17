// Férias coletivas e férias em grupo (17/12/2026, FUN-1276): vários
// colaboradores com o gozo começando no mesmo dia.
//
// Coletivas (CLT arts. 139 a 141):
// - Todos os empregados, ou os de estabelecimentos ou setores (art. 139).
// - Até 2 períodos por ano, nenhum com menos de 10 dias corridos (§ 1º).
// - Comunicação ao Ministério do Trabalho, cópia ao sindicato e aviso no local
//   de trabalho com 15 dias de antecedência (§§ 2º e 3º).
// - Quem tem menos de 12 meses de casa goza férias proporcionais, e um período
//   aquisitivo novo começa (art. 140). O que passar do direito não é férias: a
//   empresa está parada, e a folha do mês paga os dias como salário.
// - Abono nas coletivas só por acordo coletivo (art. 143, § 2º): aqui não entra.
//
// Em grupo: cada um no seu período aquisitivo completo, como nas individuais.
//
// O que fica de fora, de propósito:
// - Período que passou do concessivo, ou gozo que passa dele: a dobra do
//   art. 137 ainda não é calculada no DP.
// - Nas coletivas, quem tem mais de 12 meses de casa e nenhum período completo
//   com saldo: o art. 140 só trata dos contratados há menos de 12 meses.
//
// Puro, sem banco.

import { avosFeriasProporcionais } from "@/lib/rescisao/avos";
import { diasDeFeriasPorFaltas } from "@/lib/rescisao/constantes";
import { diasProporcionais, type PeriodoAquisitivo } from "./periodosDeFerias";

export type TipoDoGrupo = "COLETIVAS" | "GRUPO";
export const lerTipoDoGrupo = (v: string | null | undefined): TipoDoGrupo => (v === "GRUPO" ? "GRUPO" : "COLETIVAS");

/** O mínimo de cada período de férias coletivas (CLT art. 139, § 1º). */
export const MINIMO_DAS_COLETIVAS = 10;
/** A antecedência da comunicação das coletivas, em dias (CLT art. 139, §§ 2º e 3º). */
export const ANTECEDENCIA_DAS_COLETIVAS = 15;

const DIA = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const data = (s: string) => new Date(`${s}T00:00:00.000Z`);
const br = (s: string) => s.split("-").reverse().join("/");
const maisDias = (s: string, n: number) => iso(new Date(data(s).getTime() + n * DIA));

/** O que barra o grupo inteiro, antes de olhar cada pessoa. */
export function recusaDoGrupo(e: { tipo: TipoDoGrupo; inicio: string; dias: number }): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.inicio)) return "Informe o início do gozo.";
  if (e.dias < 1 || e.dias > 30) return "Informe os dias de gozo, até 30.";
  if (e.tipo === "COLETIVAS" && e.dias < MINIMO_DAS_COLETIVAS) return `As férias coletivas têm no mínimo ${MINIMO_DAS_COLETIVAS} dias corridos (CLT art. 139, § 1º).`;
  if (e.tipo === "GRUPO" && e.dias < 5) return "As férias precisam ter ao menos 5 dias corridos (CLT art. 134, § 1º).";
  return null;
}

/** O que a empresa precisa fazer ou conferir nas coletivas, para a janela mostrar. */
export function avisosDasColetivas(e: { inicio: string; hoje: string; iniciosNoAno: readonly string[] }): string[] {
  const avisos: string[] = [];
  const limite = maisDias(e.inicio, -ANTECEDENCIA_DAS_COLETIVAS);
  avisos.push(
    e.hoje > limite
      ? `A comunicação ao Ministério do Trabalho, ao sindicato e o aviso no local de trabalho deviam ter saído até ${br(limite)}, 15 dias antes do início (CLT art. 139, §§ 2º e 3º).`
      : `Comunique o Ministério do Trabalho e o sindicato e afixe o aviso no local de trabalho até ${br(limite)}, 15 dias antes do início (CLT art. 139, §§ 2º e 3º). O Connect não faz essa comunicação.`
  );
  const outros = new Set(e.iniciosNoAno.filter((i) => i !== e.inicio));
  if (outros.size >= 2) avisos.push(`A empresa já tem ${outros.size} períodos de férias coletivas no ano, e o limite é de 2 (CLT art. 139, § 1º). Confira se são dos mesmos setores.`);
  return avisos;
}

export type PeriodoDoGrupo = { tipo: "COMPLETO" | "PROPORCIONAL"; periodo: PeriodoAquisitivo; fim: string; aviso?: string | null };

/**
 * O período aquisitivo em que o gozo do grupo entra para uma pessoa, ou o
 * motivo de ela ficar de fora. `periodos` vem no dia em que o gozo começa.
 */
export function periodoNoGrupo(e: { tipo: TipoDoGrupo; inicio: string; admissao: Date | null; periodos: readonly PeriodoAquisitivo[] }): PeriodoDoGrupo | { motivo: string } {
  if (!e.admissao) return { motivo: "Sem data de admissão no cadastro." };
  if (iso(e.admissao) >= e.inicio) return { motivo: "Admissão no início do gozo ou depois dele." };
  const emDobro = e.periodos.find((p) => p.situacao === "EM_DOBRO");
  const completo = e.periodos.find((p) => p.situacao === "A_GOZAR");
  // Como na janela individual: o período dentro do prazo serve, e o atrasado vira aviso. Pode
  // ser férias gozadas antes do Connect, que ninguém gravou aqui.
  if (completo) return { tipo: "COMPLETO", periodo: completo, fim: completo.fim, aviso: emDobro ? `Há um período mais antigo sem férias gravadas (${br(emDobro.inicio)}), já em dobro: confira se foi gozado antes do Connect.` : null };
  if (emDobro) return { motivo: `O período de ${br(emDobro.inicio)} passou do concessivo: é devido em dobro (CLT art. 137), que o DP ainda não calcula.` };
  const atual = e.periodos.find((p) => p.situacao === "EM_AQUISICAO");
  if (e.tipo === "COLETIVAS" && atual && atual.inicio === iso(e.admissao)) return { tipo: "PROPORCIONAL", periodo: atual, fim: maisDias(e.inicio, -1) };
  return {
    motivo:
      e.tipo === "COLETIVAS"
        ? "Mais de 12 meses de casa e nenhum período completo com saldo: o art. 140 da CLT só trata de quem tem menos de 12 meses. Decida com o cliente."
        : "Nenhum período aquisitivo completo com saldo no início do gozo.",
  };
}

export type LinhaDoGrupo = {
  aquisitivoInicio: string;
  aquisitivoFim: string;
  /** Os dias de férias desta pessoa: os do grupo, até o saldo dela. */
  dias: number;
  /** Menos de 12 meses de casa (CLT art. 140): os dias de direito e a conta. */
  proporcional: { dias: number; memoria: string } | null;
  saldoDepois: number;
  /** Nas coletivas, os dias parados além do direito: a folha paga como salário. */
  diasComoSalario: number;
  aviso: string | null;
};

/** Os dias de férias da pessoa no grupo, pelo período e pelas faltas dele. */
export function linhaDoGrupo(e: { tipo: TipoDoGrupo; inicio: string; dias: number; alvo: PeriodoDoGrupo; faltas: number }): LinhaDoGrupo | { motivo: string } {
  const { periodo, fim } = e.alvo;
  let saldo: number;
  let proporcional: LinhaDoGrupo["proporcional"] = null;
  if (e.alvo.tipo === "PROPORCIONAL") {
    const avos = avosFeriasProporcionais(data(periodo.inicio), data(fim));
    const dias = diasProporcionais(avos, e.faltas);
    proporcional = { dias, memoria: `Direito proporcional: ${avos}/12 de ${diasDeFeriasPorFaltas(e.faltas)} dias = ${dias} dias, menos de 12 meses de casa (CLT art. 140)` };
    saldo = dias;
  } else {
    saldo = Math.max(0, Math.min(periodo.saldo, diasDeFeriasPorFaltas(e.faltas) - periodo.usados));
  }
  const dias = Math.min(e.dias, saldo);
  if (dias < 1) return { motivo: e.alvo.tipo === "PROPORCIONAL" ? "Ainda sem avo de férias: os dias parados seguem como salário na folha." : "Sem saldo de férias depois das faltas do período." };
  if (!proporcional && dias < 5) return { motivo: `Só ${dias} dia(s) de saldo, abaixo do mínimo de 5 (CLT art. 134, § 1º).` };
  const fimDoGozo = maisDias(e.inicio, dias - 1);
  if (e.alvo.tipo === "COMPLETO" && fimDoGozo > periodo.concessivoFim) {
    return { motivo: `O gozo passa do fim do concessivo (${br(periodo.concessivoFim)}): os dias depois dele são devidos em dobro (CLT art. 137), que o DP ainda não calcula.` };
  }
  return { aquisitivoInicio: periodo.inicio, aquisitivoFim: fim, dias, proporcional, saldoDepois: saldo - dias, diasComoSalario: e.tipo === "COLETIVAS" ? e.dias - dias : 0, aviso: e.alvo.aviso ?? null };
}
