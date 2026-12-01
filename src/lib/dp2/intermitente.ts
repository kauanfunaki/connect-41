// Contrato de trabalho intermitente (categoria 111), 30/11/2026, funcionalidade-759.
//
// CLT art. 452-A: o empregado é convocado com ao menos 3 dias corridos de
// antecedência e responde em 1 dia útil (o silêncio é recusa). Ao fim de cada
// período de prestação (nunca maior que um mês: Portaria MTP 671/2021), recebe
// na hora a remuneração, o DSR, as férias proporcionais com 1/3 e o 13º
// proporcional (§ 6º). O contrato guarda o valor da hora (não pode ficar abaixo
// do salário mínimo-hora nem do dos colegas na mesma função).
//
// Regras do DP 2:
// - A convocação aceita entra na folha do mês em que termina.
// - Remuneração = horas × valor da hora. DSR = remuneração ÷ dias úteis do
//   período × domingos e feriados nacionais do período.
// - Férias proporcionais = (remuneração + DSR) ÷ 12, mais 1/3; 13º = (remuneração
//   + DSR) ÷ 12, com o INSS e o IRRF do 13º calculados à parte.
// - Sem provisões e fora do 13º anual: tudo já foi pago a cada convocação.
//
// Puro, sem banco.

import { r2 } from "@/lib/rescisao/constantes";
import { feriadosNacionais } from "./calendario";
import { reais } from "./formato";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const DIA = 86_400_000;
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const br = (d: string) => d.split("-").reverse().join("/");

/** A antecedência mínima da convocação, em dias corridos (CLT art. 452-A, § 1º). */
export const ANTECEDENCIA_MINIMA = 3;

export type Convocacao = { convocadaEm: string; inicio: string; fim: string; horas: number; descricao: string };

/** Confere a convocação: datas, período de até um mês, horas e a antecedência de 3 dias. */
export function lerConvocacao(e: { convocadaEm: string; inicio: string; fim: string; horas: string; descricao: string }): { ok: true; convocacao: Convocacao } | { ok: false; erro: string } {
  if (!DATA.test(e.convocadaEm)) return { ok: false, erro: "Informe a data em que o empregado foi convocado." };
  if (!DATA.test(e.inicio) || !DATA.test(e.fim)) return { ok: false, erro: "Informe o início e o fim do período de trabalho." };
  if (e.fim < e.inicio) return { ok: false, erro: "O fim do período é antes do início." };
  const limite = new Date(dia(e.inicio));
  limite.setUTCMonth(limite.getUTCMonth() + 1);
  if (dia(e.fim) >= limite) return { ok: false, erro: "O período de uma convocação vai até um mês (Portaria MTP 671/2021): divida em mais de uma." };
  const antecedencia = Math.round((dia(e.inicio).getTime() - dia(e.convocadaEm).getTime()) / DIA);
  if (antecedencia < ANTECEDENCIA_MINIMA) return { ok: false, erro: `A convocação precisa de ${ANTECEDENCIA_MINIMA} dias corridos de antecedência (CLT art. 452-A, § 1º): convocado em ${br(e.convocadaEm)}, o trabalho começa no mínimo em ${br(iso(new Date(dia(e.convocadaEm).getTime() + ANTECEDENCIA_MINIMA * DIA)))}.` };
  const horas = Number(e.horas.replace(",", "."));
  if (!Number.isFinite(horas) || horas <= 0 || horas > 300) return { ok: false, erro: "Informe as horas de trabalho do período (até 300)." };
  return { ok: true, convocacao: { convocadaEm: e.convocadaEm, inicio: e.inicio, fim: e.fim, horas: r2(horas), descricao: e.descricao.trim().slice(0, 160) } };
}

/** O prazo da resposta: 1 dia útil depois da convocação (sábado útil, sem domingo e feriado nacional). */
export function prazoDaResposta(convocadaEm: string): string {
  let d = new Date(dia(convocadaEm).getTime() + DIA);
  const feriados = new Set([...feriadosNacionais(d.getUTCFullYear()), ...feriadosNacionais(d.getUTCFullYear() + 1)]);
  while (d.getUTCDay() === 0 || feriados.has(iso(d))) d = new Date(d.getTime() + DIA);
  return iso(d);
}

/** Dias úteis (segunda a sábado) e de descanso (domingos e feriados nacionais) do período. */
export function diasDoPeriodo(inicio: string, fim: string): { uteis: number; descanso: number } {
  let uteis = 0;
  let descanso = 0;
  const feriados = new Set<string>();
  for (let a = dia(inicio).getUTCFullYear(); a <= dia(fim).getUTCFullYear(); a++) for (const f of feriadosNacionais(a)) feriados.add(f);
  for (let d = dia(inicio); d <= dia(fim); d = new Date(d.getTime() + DIA)) {
    if (d.getUTCDay() === 0 || feriados.has(iso(d))) descanso++;
    else uteis++;
  }
  return { uteis, descanso };
}

export type PagamentoDaConvocacao = {
  inicio: string;
  fim: string;
  horas: number;
  remuneracao: number;
  dsr: number;
  ferias: number;
  terco: number;
  decimo: number;
  memoria: string;
};

/** O que a convocação paga: remuneração, DSR, férias proporcionais com 1/3 e 13º proporcional. */
export function pagamentoDaConvocacao(valorHora: number, c: Pick<Convocacao, "inicio" | "fim" | "horas">): PagamentoDaConvocacao {
  const remuneracao = r2(c.horas * valorHora);
  const { uteis, descanso } = diasDoPeriodo(c.inicio, c.fim);
  const dsr = uteis > 0 ? r2((remuneracao / uteis) * descanso) : 0;
  const base = r2(remuneracao + dsr);
  const ferias = r2(base / 12);
  const terco = r2(ferias / 3);
  const decimo = r2(base / 12);
  return {
    inicio: c.inicio,
    fim: c.fim,
    horas: c.horas,
    remuneracao,
    dsr,
    ferias,
    terco,
    decimo,
    memoria: `${br(c.inicio)} a ${br(c.fim)}: ${String(c.horas).replace(".", ",")} h × ${reais(valorHora)} = ${reais(remuneracao)}; DSR ${reais(remuneracao)} ÷ ${uteis} dias úteis × ${descanso} domingos e feriados = ${reais(dsr)}`,
  };
}

/** As convocações que entram na folha do mês: as aceitas que terminam nele. */
export function convocacoesDoMes<T extends { fim: string; situacao: string }>(convocacoes: readonly T[], ano: number, mes: number): T[] {
  const prefixo = `${ano}-${String(mes).padStart(2, "0")}-`;
  return convocacoes.filter((c) => c.situacao === "ACEITA" && c.fim.startsWith(prefixo));
}

export type TotalDoMes = { remuneracao: number; dsr: number; ferias: number; terco: number; decimo: number; memorias: string[] };

export function totalDoMes(valorHora: number, convocacoes: readonly Pick<Convocacao, "inicio" | "fim" | "horas">[]): TotalDoMes {
  const pagamentos = convocacoes.map((c) => pagamentoDaConvocacao(valorHora, c));
  const soma = (k: "remuneracao" | "dsr" | "ferias" | "terco" | "decimo") => r2(pagamentos.reduce((s, p) => s + p[k], 0));
  return { remuneracao: soma("remuneracao"), dsr: soma("dsr"), ferias: soma("ferias"), terco: soma("terco"), decimo: soma("decimo"), memorias: pagamentos.map((p) => p.memoria) };
}

/** A situação da convocação pela resposta e pelo prazo. */
export type SituacaoDaConvocacao = "AGUARDANDO" | "ACEITA" | "RECUSADA";
export const NOME_DA_SITUACAO: Record<SituacaoDaConvocacao, string> = { AGUARDANDO: "Aguardando resposta", ACEITA: "Aceita", RECUSADA: "Recusada" };
