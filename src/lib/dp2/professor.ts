// Professores (30/11/2026, funcionalidade-773).
//
// Como na Domínio (Processos › Alteração Valor Horas-Aulas e Resilição
// Professor):
// - Reajuste da hora-aula, individual ou em grupo: um percentual ou o valor
//   novo da aula, a partir de uma data, com o histórico salarial e o S-2206.
// - Resilição: a redução das aulas por semana (OJ 244 da SDI-1 do TST; as
//   convenções de professores tratam como dispensa parcial). A parte reduzida
//   é paga como numa rescisão: férias vencidas e proporcionais com 1/3 e, se a
//   convenção manda, o aviso prévio, na folha do mês da redução; o 13º
//   proporcional da parte reduzida entra no 13º do ano.
//
// Puro, sem banco.

import { r2 } from "@/lib/rescisao/constantes";
import { avosDecimoTerceiro, contarAvos, diasDeAvisoPrevio } from "@/lib/rescisao/avos";
import { lerNumero } from "./entrada";
import { reais } from "./formato";
import { salarioDoProfessor } from "./mensal";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const dataBr = (iso: string) => iso.split("-").reverse().join("/");
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const isoDe = (d: Date) => d.toISOString().slice(0, 10);

/** A hora-atividade do contrato, em % (em branco = não tem). */
export function lerHoraAtividade(bruto: string): { ok: true; valor: number | null } | { ok: false; erro: string } {
  if (!bruto.trim()) return { ok: true, valor: null };
  const v = lerNumero(bruto);
  if (v === null || v < 0 || v > 50) return { ok: false, erro: "A hora-atividade vai de 0% a 50% do mês das aulas." };
  return { ok: true, valor: v === 0 ? null : r2(v) };
}

// ─── Reajuste da hora-aula ──────────────────────────────────────────────────

export type ReajusteDaHoraAula = { percentual: number | null; novoValor: number | null; data: string; motivo: string };

export function lerReajusteDaHoraAula(e: { percentual: string; novoValor: string; data: string; motivo: string }): { ok: true; reajuste: ReajusteDaHoraAula } | { ok: false; erro: string } {
  const percentual = lerNumero(e.percentual);
  const novoValor = lerNumero(e.novoValor);
  if ((percentual === null) === (novoValor === null)) return { ok: false, erro: "Informe o percentual do reajuste ou o valor novo da hora-aula (um dos dois)." };
  if (percentual !== null && (percentual <= 0 || percentual > 100)) return { ok: false, erro: "O percentual vai de 0 a 100." };
  if (novoValor !== null && novoValor <= 0) return { ok: false, erro: "O valor novo da hora-aula tem de ser maior que zero." };
  if (!DATA.test(e.data)) return { ok: false, erro: "Informe a data em que o valor novo vale." };
  return { ok: true, reajuste: { percentual, novoValor: novoValor === null ? null : r2(novoValor), data: e.data, motivo: e.motivo.trim().slice(0, 120) || "Reajuste da hora-aula" } };
}

export type ProfessorParaReajuste = { personId: string; nome: string; valor: number; aulas: number; horaAtividade: number };
export type PrevisaoDaHoraAula = { personId: string; nome: string; antes: number; depois: number; mesAntes: number; mesDepois: number };

/** Quem muda e de quanto para quanto (a aula e o mês), só os que mudam. */
export function preverReajusteDaHoraAula(professores: readonly ProfessorParaReajuste[], r: Pick<ReajusteDaHoraAula, "percentual" | "novoValor">): PrevisaoDaHoraAula[] {
  return professores
    .map((p) => {
      const depois = r.novoValor ?? r2(p.valor * (1 + (r.percentual ?? 0) / 100));
      return {
        personId: p.personId,
        nome: p.nome,
        antes: p.valor,
        depois,
        mesAntes: salarioDoProfessor(p.valor, p.aulas, p.horaAtividade).total,
        mesDepois: salarioDoProfessor(depois, p.aulas, p.horaAtividade).total,
      };
    })
    .filter((x) => x.depois !== x.antes);
}

/** O valor da hora-aula que dá o piso mensal com as aulas e a hora-atividade do contrato. */
export function horaAulaDoPiso(piso: number, aulas: number, horaAtividadePct = 0): number {
  const fator = aulas * 4.5 * (1 + Math.max(0, horaAtividadePct) / 100) * (7 / 6);
  return fator > 0 ? Math.ceil((piso / fator) * 100) / 100 : 0;
}

// ─── Resilição ──────────────────────────────────────────────────────────────

export type Resilicao = { data: string; aulasDepois: number; motivo: string; avisoPrevio: boolean };

/** Lê a redução: vale do 1º dia de um mês, e o professor fica com ao menos uma aula. */
export function lerResilicao(e: { data: string; aulasDepois: string; motivo: string; avisoPrevio: boolean }, aulasAntes: number): { ok: true; resilicao: Resilicao } | { ok: false; erro: string } {
  if (!DATA.test(e.data)) return { ok: false, erro: "Informe a partir de quando as aulas diminuem." }; // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos — regex sem quantificador aninhado, sem retrocesso exponencial (MEL-1032)
  if (!e.data.endsWith("-01")) return { ok: false, erro: "A redução vale a partir do 1º dia de um mês (o mês inteiro já sai com as aulas novas)." };
  const aulasDepois = Number(e.aulasDepois);
  if (!Number.isInteger(aulasDepois) || aulasDepois < 1) return { ok: false, erro: "Informe as aulas por semana que ficam (ao menos 1; sem aulas, é rescisão)." };
  if (aulasDepois >= aulasAntes) return { ok: false, erro: `O professor tem ${aulasAntes} aula(s) por semana: a resilição reduz esse número.` };
  return { ok: true, resilicao: { data: e.data, aulasDepois, motivo: e.motivo.trim().slice(0, 160) || "Redução da carga horária", avisoPrevio: e.avisoPrevio } };
}

export type PeriodoParaResilicao = { inicio: string; situacao: string; saldo: number };

export type VerbasDaResilicao = {
  aulasReduzidas: number;
  /** O mês da parte reduzida (aulas reduzidas × 4,5 × valor + hora-atividade + DSR). */
  parteMensal: number;
  aviso: { dias: number; valor: number } | null;
  feriasVencidas: { dias: number; valor: number; terco: number };
  feriasProporcionais: { avos: number; valor: number; terco: number };
  /** Pago no 13º do ano. */
  decimo: { avos: number; valor: number };
  /** O que entra na folha do mês: aviso, férias e terços. */
  naFolha: number;
  memoria: string[];
};

/**
 * As verbas da parte reduzida até a véspera da redução. Os períodos de férias
 * são os da pessoa na véspera (periodosAquisitivos).
 */
export function verbasDaResilicao(e: {
  valorHoraAula: number;
  horaAtividade: number;
  aulasAntes: number;
  aulasDepois: number;
  admissao: string;
  data: string;
  periodos: readonly PeriodoParaResilicao[];
  avisoPrevio: boolean;
}): VerbasDaResilicao {
  const reduzidas = e.aulasAntes - e.aulasDepois;
  const parte = salarioDoProfessor(e.valorHoraAula, reduzidas, e.horaAtividade).total;
  const vespera = new Date(dia(e.data).getTime() - 86_400_000);
  const admissao = dia(e.admissao);
  const memoria = [`Parte reduzida: ${e.aulasAntes} → ${e.aulasDepois} aulas/semana; ${reduzidas} aula(s) × 4,5 × ${reais(e.valorHoraAula)}${e.horaAtividade ? " + hora-atividade" : ""} + 1/6 de DSR = ${reais(parte)} por mês`];

  let aviso: VerbasDaResilicao["aviso"] = null;
  if (e.avisoPrevio) {
    const dias = diasDeAvisoPrevio(admissao, vespera);
    aviso = { dias, valor: r2((parte / 30) * dias) };
    memoria.push(`Aviso prévio indenizado da parte reduzida: ${dias} dias × ${reais(parte)} ÷ 30 = ${reais(aviso.valor)}`);
  }

  const diasVencidos = e.periodos.filter((p) => p.situacao === "A_GOZAR" || p.situacao === "EM_DOBRO").reduce((s, p) => s + p.saldo, 0);
  const vencidasValor = r2((parte / 30) * diasVencidos);
  const feriasVencidas = { dias: diasVencidos, valor: vencidasValor, terco: r2(vencidasValor / 3) };
  if (diasVencidos > 0) memoria.push(`Férias vencidas da parte reduzida: ${diasVencidos} dias × ${reais(parte)} ÷ 30 = ${reais(vencidasValor)} + 1/3 ${reais(feriasVencidas.terco)}`);

  const emAquisicao = e.periodos.find((p) => p.situacao === "EM_AQUISICAO");
  const avosFerias = emAquisicao ? Math.min(12, contarAvos(dia(emAquisicao.inicio), vespera)) : 0;
  const proporcionaisValor = r2((parte * avosFerias) / 12);
  const feriasProporcionais = { avos: avosFerias, valor: proporcionaisValor, terco: r2(proporcionaisValor / 3) };
  if (avosFerias > 0) memoria.push(`Férias proporcionais da parte reduzida: ${avosFerias}/12 × ${reais(parte)} = ${reais(proporcionaisValor)} + 1/3 ${reais(feriasProporcionais.terco)}`);

  // O 13º do ano da redução: numa redução em 1º de janeiro, a véspera é do ano
  // anterior, que já foi pago com as aulas cheias.
  const mesmoAno = vespera.getUTCFullYear() === dia(e.data).getUTCFullYear();
  const avosDecimo = mesmoAno ? avosDecimoTerceiro(admissao, vespera) : 0;
  const decimo = { avos: avosDecimo, valor: r2((parte * avosDecimo) / 12) };
  if (avosDecimo > 0) memoria.push(`13º proporcional da parte reduzida: ${avosDecimo}/12 × ${reais(parte)} = ${reais(decimo.valor)}, pago no 13º de ${dia(e.data).getUTCFullYear()}`);

  const naFolha = r2((aviso?.valor ?? 0) + feriasVencidas.valor + feriasVencidas.terco + feriasProporcionais.valor + feriasProporcionais.terco);
  return { aulasReduzidas: reduzidas, parteMensal: parte, aviso, feriasVencidas, feriasProporcionais, decimo, naFolha, memoria };
}

/** Lê as verbas gravadas na resilição. */
export function verbasGravadas(bruto: unknown): VerbasDaResilicao | null {
  if (!bruto || typeof bruto !== "object") return null;
  const v = bruto as VerbasDaResilicao;
  return typeof v.parteMensal === "number" && v.feriasProporcionais && v.feriasVencidas && v.decimo ? v : null;
}

export type ResilicaoGravada = { data: string; aulasAntes: number; decimoValor: number };

/**
 * As aulas por semana que valem no mês: antes de uma resilição com data depois
 * do mês, as aulas de antes dela; senão, as do contrato. Assim recalcular um
 * mês antigo usa as aulas daquele mês.
 */
export function aulasNoMes(resilicoes: readonly ResilicaoGravada[], ano: number, mes: number, doContrato: number): number {
  const fimDoMes = isoDe(new Date(Date.UTC(ano, mes, 0)));
  const depois = [...resilicoes].filter((r) => r.data > fimDoMes).sort((a, b) => a.data.localeCompare(b.data));
  return depois.length ? depois[0].aulasAntes : doContrato;
}

/** O 13º da parte reduzida das resilições do ano, para o cálculo do 13º. */
export function decimoDasResilicoes(resilicoes: readonly ResilicaoGravada[], ano: number): { valor: number; memoria: string | null } {
  const doAno = resilicoes.filter((r) => r.data.startsWith(`${ano}-`) && r.decimoValor > 0);
  const valor = r2(doAno.reduce((s, r) => s + r.decimoValor, 0));
  return { valor, memoria: valor > 0 ? `13º das aulas reduzidas (resilição em ${doAno.map((r) => dataBr(r.data)).join(", ")}): ${reais(valor)}` : null };
}
