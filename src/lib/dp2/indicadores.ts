// Painel gerencial do DP 2 (01/12/2026, funcionalidade-865): os indicadores
// da folha da empresa mês a mês, nas competências mensais FECHADAS — a série
// do Dashboard Gerencial da Domínio (Utilitários › Dashboard Gerencial).
//
// Os valores em dinheiro são os `totais` que o cálculo gravou na competência
// (os mesmos da tela da competência), para baterem com ela. Horas extras,
// faltas e atrasos saem das linhas do holerite (Dp2Calculo.itens), pela
// referência que o motor escreveu ("10 h", "2 dias").
//
// Puro, sem banco.

import ExcelJS from "exceljs";
import { r2 } from "@/lib/rescisao/constantes";
import { ehPapelDeHoraExtra, type PapelDaRubrica } from "./rubricas";

/** Os totais gravados na competência (TotaisDaCompetencia), no que o painel usa. */
export type TotaisGravados = {
  pessoas?: number;
  proventos?: number;
  descontos?: number;
  liquido?: number;
  inss?: number;
  irrf?: number;
  fgts?: number;
  encargos?: number;
  provisoes?: number;
};

export type ItemDoIndicador = { papel: PapelDaRubrica | string | null; referencia: string; valor: number };

export type CompetenciaDoPainel = {
  id: string;
  ano: number;
  mes: number;
  tipo: string;
  situacao: string;
  totais: TotaisGravados | null;
  /** As linhas do holerite de cada pessoa, com as horas do mês do contrato (220 se não houver). */
  calculos: readonly { horasMensais: number | null; itens: readonly ItemDoIndicador[] }[];
  admissoes: number;
  desligamentos: number;
};

export type IndicadoresDoMes = {
  competenciaId: string;
  /** "AAAA-MM". */
  competencia: string;
  pessoas: number;
  admissoes: number;
  desligamentos: number;
  /** Rotatividade: a média de admissões e desligamentos sobre o quadro, em %. */
  rotatividade: number;
  proventos: number;
  descontos: number;
  liquido: number;
  inss: number;
  irrf: number;
  fgts: number;
  /** Encargos da empresa, com o FGTS (INSS patronal, RAT, terceiros, FGTS). */
  encargos: number;
  provisoes: number;
  /** Custo total da folha para a empresa: proventos + encargos + provisões. */
  custoTotal: number;
  /** O custo total por pessoa. */
  custoPorPessoa: number;
  horasExtras: number;
  valorHorasExtras: number;
  diasDeFalta: number;
  horasDeAtraso: number;
  /** Horas perdidas (faltas e atrasos) sobre as horas contratadas, em %. */
  absenteismo: number;
};

/** Quantos meses fechados o painel mostra. */
export const MESES_DO_PAINEL = 12;

/** O número da referência do holerite: "10,5 h" → 10.5; "2 dias" → 2; "1.234,5 h" → 1234.5. Sem número, 0. */
export function quantidadeDaReferencia(referencia: string): number {
  const m = /^\s*(-?[\d.]*\d(?:,\d+)?)\s*(h|dias?)\b/i.exec(referencia ?? "");
  if (!m) return 0;
  const n = Number(m[1].replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

const competenciaTexto = (ano: number, mes: number) => `${ano}-${String(mes).padStart(2, "0")}`;

/** As últimas `quantas` competências mensais fechadas, da mais antiga para a mais recente. */
export function ultimasFechadas<T extends Pick<CompetenciaDoPainel, "ano" | "mes" | "tipo" | "situacao">>(competencias: readonly T[], quantas = MESES_DO_PAINEL): T[] {
  return competencias
    .filter((c) => c.tipo === "MENSAL" && c.situacao === "FECHADA")
    .sort((a, b) => b.ano - a.ano || b.mes - a.mes)
    .slice(0, quantas)
    .reverse();
}

const pct = (parte: number, todo: number) => (todo > 0 ? r2((parte / todo) * 100) : 0);

export function indicadoresDoMes(c: CompetenciaDoPainel): IndicadoresDoMes {
  const t = c.totais ?? {};
  const pessoas = t.pessoas ?? c.calculos.length;
  const proventos = r2(t.proventos ?? 0);
  const encargos = r2(t.encargos ?? 0);
  const provisoes = r2(t.provisoes ?? 0);
  const custoTotal = r2(proventos + encargos + provisoes);

  let horasExtras = 0;
  let valorHorasExtras = 0;
  let diasDeFalta = 0;
  let horasDeAtraso = 0;
  let horasPerdidas = 0;
  let horasContratadas = 0;
  for (const calc of c.calculos) {
    const horasDoMes = calc.horasMensais && calc.horasMensais > 0 ? calc.horasMensais : 220;
    horasContratadas += horasDoMes;
    for (const item of calc.itens) {
      // Toda hora extra, de qualquer percentual (a de percentual fixo desde 08/12/2026, MIG-1173).
      if (ehPapelDeHoraExtra(item.papel)) {
        horasExtras += quantidadeDaReferencia(item.referencia);
        valorHorasExtras += item.valor;
      } else if (item.papel === "FALTA") {
        // O DSR perdido pela falta (DSR_FALTA) não é ausência: fica de fora.
        const dias = quantidadeDaReferencia(item.referencia);
        diasDeFalta += dias;
        horasPerdidas += (dias * horasDoMes) / 30;
      } else if (item.papel === "ATRASO") {
        const horas = quantidadeDaReferencia(item.referencia);
        horasDeAtraso += horas;
        horasPerdidas += horas;
      }
    }
  }

  return {
    competenciaId: c.id,
    competencia: competenciaTexto(c.ano, c.mes),
    pessoas,
    admissoes: c.admissoes,
    desligamentos: c.desligamentos,
    rotatividade: pct((c.admissoes + c.desligamentos) / 2, pessoas),
    proventos,
    descontos: r2(t.descontos ?? 0),
    liquido: r2(t.liquido ?? 0),
    inss: r2(t.inss ?? 0),
    irrf: r2(t.irrf ?? 0),
    fgts: r2(t.fgts ?? 0),
    encargos,
    provisoes,
    custoTotal,
    custoPorPessoa: pessoas > 0 ? r2(custoTotal / pessoas) : 0,
    horasExtras: r2(horasExtras),
    valorHorasExtras: r2(valorHorasExtras),
    diasDeFalta: r2(diasDeFalta),
    horasDeAtraso: r2(horasDeAtraso),
    absenteismo: pct(horasPerdidas, horasContratadas),
  };
}

export type ResumoDoPeriodo = {
  meses: number;
  custoTotal: number;
  encargos: number;
  proventos: number;
  admissoes: number;
  desligamentos: number;
  horasExtras: number;
  valorHorasExtras: number;
  /** O quadro no último mês e a média do período. */
  pessoasNoFim: number;
  mediaDePessoas: number;
  /** A variação do custo total do primeiro para o último mês, em %; null com menos de dois meses. */
  variacaoDoCusto: number | null;
  absenteismoMedio: number;
};

export function resumoDoPeriodo(meses: readonly IndicadoresDoMes[]): ResumoDoPeriodo {
  const soma = (f: (m: IndicadoresDoMes) => number) => r2(meses.reduce((s, m) => s + f(m), 0));
  const primeiro = meses[0];
  const ultimo = meses[meses.length - 1];
  return {
    meses: meses.length,
    custoTotal: soma((m) => m.custoTotal),
    encargos: soma((m) => m.encargos),
    proventos: soma((m) => m.proventos),
    admissoes: soma((m) => m.admissoes),
    desligamentos: soma((m) => m.desligamentos),
    horasExtras: soma((m) => m.horasExtras),
    valorHorasExtras: soma((m) => m.valorHorasExtras),
    pessoasNoFim: ultimo?.pessoas ?? 0,
    mediaDePessoas: meses.length ? r2(soma((m) => m.pessoas) / meses.length) : 0,
    variacaoDoCusto: meses.length >= 2 && primeiro.custoTotal > 0 ? r2(((ultimo.custoTotal - primeiro.custoTotal) / primeiro.custoTotal) * 100) : null,
    absenteismoMedio: meses.length ? r2(soma((m) => m.absenteismo) / meses.length) : 0,
  };
}

// ─── Planilha ────────────────────────────────────────────────────────────────

const MOEDA = "#,##0.00;[Red]-#,##0.00";
const DECIMAL = "#,##0.00";
const PERCENTUAL = '0.00"%"';

/** As colunas da planilha e da tabela da tela, na mesma ordem. */
export const COLUNAS_DOS_INDICADORES: readonly { chave: keyof IndicadoresDoMes; titulo: string; formato: "inteiro" | "moeda" | "decimal" | "percentual" }[] = [
  { chave: "pessoas", titulo: "Pessoas", formato: "inteiro" },
  { chave: "admissoes", titulo: "Admissões", formato: "inteiro" },
  { chave: "desligamentos", titulo: "Desligamentos", formato: "inteiro" },
  { chave: "rotatividade", titulo: "Rotatividade", formato: "percentual" },
  { chave: "proventos", titulo: "Proventos", formato: "moeda" },
  { chave: "descontos", titulo: "Descontos", formato: "moeda" },
  { chave: "liquido", titulo: "Líquido", formato: "moeda" },
  { chave: "inss", titulo: "INSS dos empregados", formato: "moeda" },
  { chave: "irrf", titulo: "IRRF", formato: "moeda" },
  { chave: "fgts", titulo: "FGTS", formato: "moeda" },
  { chave: "encargos", titulo: "Encargos (com o FGTS)", formato: "moeda" },
  { chave: "provisoes", titulo: "Provisões", formato: "moeda" },
  { chave: "custoTotal", titulo: "Custo total", formato: "moeda" },
  { chave: "custoPorPessoa", titulo: "Custo por pessoa", formato: "moeda" },
  { chave: "horasExtras", titulo: "Horas extras (h)", formato: "decimal" },
  { chave: "valorHorasExtras", titulo: "Horas extras (R$)", formato: "moeda" },
  { chave: "diasDeFalta", titulo: "Faltas (dias)", formato: "decimal" },
  { chave: "horasDeAtraso", titulo: "Atrasos (h)", formato: "decimal" },
  { chave: "absenteismo", titulo: "Absenteísmo", formato: "percentual" },
];

const NUMFMT = { inteiro: "0", moeda: MOEDA, decimal: DECIMAL, percentual: PERCENTUAL } as const;

export async function planilhaDosIndicadores(titulo: string, meses: readonly IndicadoresDoMes[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Connect · DP";
  const ws = wb.addWorksheet("Indicadores");
  ws.addRow([titulo]).font = { bold: true, size: 12 };
  ws.addRow([`Competências mensais fechadas: ${meses.length}. Custo total = proventos + encargos (com o FGTS) + provisões.`]);
  ws.addRow([]);
  const cab = ws.addRow(["Competência", ...COLUNAS_DOS_INDICADORES.map((c) => c.titulo)]);
  cab.font = { bold: true };
  for (const m of meses) {
    const [a, mm] = m.competencia.split("-");
    ws.addRow([`${mm}/${a}`, ...COLUNAS_DOS_INDICADORES.map((c) => m[c.chave] as number)]);
  }
  if (meses.length > 0) {
    const somaveis = new Set<keyof IndicadoresDoMes>(["admissoes", "desligamentos", "proventos", "descontos", "liquido", "inss", "irrf", "fgts", "encargos", "provisoes", "custoTotal", "horasExtras", "valorHorasExtras", "diasDeFalta", "horasDeAtraso"]);
    const total = ws.addRow(["Total", ...COLUNAS_DOS_INDICADORES.map((c) => (somaveis.has(c.chave) ? r2(meses.reduce((s, m) => s + (m[c.chave] as number), 0)) : null))]);
    total.font = { bold: true };
  }
  ws.getColumn(1).width = 12;
  COLUNAS_DOS_INDICADORES.forEach((c, i) => {
    const col = ws.getColumn(i + 2);
    col.width = Math.max(12, c.titulo.length + 2);
    col.numFmt = NUMFMT[c.formato];
  });
  ws.views = [{ state: "frozen", ySplit: 4, xSplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
