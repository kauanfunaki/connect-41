// Férias no DP 2 (11/11/2026): o recibo de férias de uma pessoa.
//
// - Remuneração: salário cheio + insalubridade/periculosidade + média das
//   variáveis do período aquisitivo.
// - Férias = remuneração ÷ 30 × dias de gozo, mais 1/3 (CF art. 7º, XVII).
// - Abono pecuniário (até 1/3 do direito, CLT art. 143) e o 1/3 dele: sem INSS,
//   IRRF e FGTS (natureza indenizatória).
// - INSS e IRRF das férias calculados em separado do salário do mês (o IRRF
//   das férias é sempre separado; o INSS do mês soma salário e férias, e isso
//   é ajustado quando a competência do mês for calculada — aviso no recibo).
// - Pagamento até 2 dias antes do início (CLT art. 145).
//
// Puro, sem banco.

import { r2 } from "@/lib/rescisao/constantes";
import { diasDeFeriasPorFaltas } from "@/lib/rescisao/constantes";
import { calcularInss, calcularIrrf, type ResultadoInss, type ResultadoIrrf } from "./impostos";
import { feriadosNacionais } from "./calendario";
import { reais, pct } from "./formato";
import { adicionaisFixos, FGTS_ALIQUOTA, FGTS_ALIQUOTA_APRENDIZ, salarioMensalCheio, type VinculoDoMotor } from "./mensal";
import type { TabelasDaCompetencia } from "./tabelas";

export type EntradaDeFerias = {
  inicio: Date;
  diasDeGozo: number;
  diasDeAbono: number;
  /** Faltas injustificadas no período aquisitivo (reduzem o direito, CLT art. 130). */
  faltas: number;
  vinculo: VinculoDoMotor;
  mediaVariaveis: number;
  tabelas: TabelasDaCompetencia;
  /**
   * Os dias de direito quando não são os da tabela do art. 130 inteira: férias
   * coletivas de quem tem menos de 12 meses de casa (CLT art. 140), proporcionais.
   */
  direitoProporcional?: { dias: number; memoria: string } | null;
  /** A 1ª parcela do 13º paga junto (Lei 4.749/1965, art. 2º, § 2º; FUN-1276). */
  decimo?: { valor: number; memoria: string } | null;
};

/** O nome da linha do recibo que paga a 1ª parcela do 13º junto das férias. */
export const LINHA_DO_DECIMO_NAS_FERIAS = "1ª parcela do 13º salário";

export type LinhaDoRecibo = { nome: string; referencia: string; valor: number; tipo: "PROVENTO" | "DESCONTO"; memoria: string };

export type CalculoDeFerias =
  | { ok: false; erro: string }
  | {
      ok: true;
      direito: number;
      fim: Date;
      pagamentoAte: Date;
      remuneracao: number;
      linhas: LinhaDoRecibo[];
      proventos: number;
      descontos: number;
      liquido: number;
      inss: ResultadoInss;
      irrf: ResultadoIrrf;
      baseFgts: number;
      fgts: number;
      /** A 1ª parcela do 13º que entrou no recibo (0 sem ela). */
      decimo: number;
      memoria: string[];
      alertas: string[];
    };

const DIA = 24 * 60 * 60 * 1000;

/**
 * Se o início cai nos dois dias antes do domingo ou de um feriado nacional
 * (CLT art. 134, § 3º). O feriado local e a folga fora do domingo ficam com o DP.
 */
export function comecaPertoDoDescanso(inicio: Date): boolean {
  if (inicio.getUTCDay() === 5 || inicio.getUTCDay() === 6) return true;
  return [1, 2].some((n) => {
    const dia = new Date(inicio.getTime() + n * DIA);
    return feriadosNacionais(dia.getUTCFullYear()).includes(dia.toISOString().slice(0, 10));
  });
}

export function calcularFerias(e: EntradaDeFerias): CalculoDeFerias {
  const direito = e.direitoProporcional ? e.direitoProporcional.dias : diasDeFeriasPorFaltas(Math.max(0, e.faltas));
  if (direito === 0) return { ok: false, erro: "Mais de 32 faltas injustificadas no período: não há direito a férias (CLT art. 130)." };
  // O mínimo de 5 dias é do fracionamento (art. 134, § 1º); nas proporcionais do art. 140 vale o que houver.
  if (e.diasDeGozo < 1 || (!e.direitoProporcional && e.diasDeGozo < 5)) return { ok: false, erro: "As férias precisam ter ao menos 5 dias corridos (CLT art. 134, § 1º)." };
  if (e.diasDeAbono < 0 || e.diasDeAbono > Math.floor(direito / 3)) {
    return { ok: false, erro: `O abono vai até 1/3 do direito: no máximo ${Math.floor(direito / 3)} dias.` };
  }
  if (e.diasDeGozo + e.diasDeAbono > direito) {
    return { ok: false, erro: `Gozo e abono somam ${e.diasDeGozo + e.diasDeAbono} dias, mas o direito é de ${direito}.` };
  }

  const v = e.vinculo;
  const { insalubridade, periculosidade } = adicionaisFixos(v, e.tabelas.salarioMinimo.dados.valor);
  const cheio = salarioMensalCheio(v);
  const remuneracao = r2(cheio + insalubridade + periculosidade + e.mediaVariaveis);
  const dia = remuneracao / 30;
  const memoria = [
    e.direitoProporcional?.memoria ?? `Direito: ${direito} dias${e.faltas > 5 ? ` (${e.faltas} faltas no período)` : ""}`,
    `Remuneração ${reais(remuneracao)} = salário ${reais(cheio)}${insalubridade ? ` + insalubridade ${reais(insalubridade)}` : ""}${periculosidade ? ` + periculosidade ${reais(periculosidade)}` : ""}${e.mediaVariaveis ? ` + média de variáveis ${reais(e.mediaVariaveis)}` : ""}`,
  ];

  const ferias = r2(dia * e.diasDeGozo);
  const terco = r2(ferias / 3);
  const abono = r2(dia * e.diasDeAbono);
  const tercoAbono = r2(abono / 3);
  const linhas: LinhaDoRecibo[] = [
    { nome: "Férias", referencia: `${e.diasDeGozo} dias`, valor: ferias, tipo: "PROVENTO", memoria: `${reais(remuneracao)} ÷ 30 × ${e.diasDeGozo}` },
    { nome: "1/3 constitucional", referencia: "1/3", valor: terco, tipo: "PROVENTO", memoria: `${reais(ferias)} ÷ 3` },
  ];
  if (abono > 0) {
    linhas.push({ nome: "Abono pecuniário", referencia: `${e.diasDeAbono} dias`, valor: abono, tipo: "PROVENTO", memoria: `${reais(remuneracao)} ÷ 30 × ${e.diasDeAbono} (isento)` });
    linhas.push({ nome: "1/3 do abono", referencia: "1/3", valor: tercoAbono, tipo: "PROVENTO", memoria: `${reais(abono)} ÷ 3 (isento)` });
  }

  const tributavel = r2(ferias + terco);
  const inss = calcularInss(tributavel, e.tabelas.inss.dados);
  if (inss.valor > 0) linhas.push({ nome: "INSS sobre férias", referencia: "", valor: inss.valor, tipo: "DESCONTO", memoria: inss.memoria.join("; ") });
  const irrf = calcularIrrf({ rendimentos: tributavel, inss: inss.valor, dependentes: v.dependentesIrrf, pensao: 0 }, e.tabelas.irrf.dados);
  if (irrf.valor > 0) linhas.push({ nome: "IRRF sobre férias", referencia: pct(irrf.aliquota), valor: irrf.valor, tipo: "DESCONTO", memoria: irrf.memoria.join("; ") });

  // 1ª parcela do 13º: sem INSS e IRRF (saem na 2ª, sobre o 13º inteiro); com FGTS.
  const decimo = r2(Math.max(0, e.decimo?.valor ?? 0));
  if (decimo > 0) linhas.push({ nome: LINHA_DO_DECIMO_NAS_FERIAS, referencia: "", valor: decimo, tipo: "PROVENTO", memoria: `${e.decimo!.memoria}; abate na 2ª parcela` });

  const aliquotaFgts = v.aprendiz ? FGTS_ALIQUOTA_APRENDIZ : FGTS_ALIQUOTA;
  const baseFgts = r2(tributavel + decimo);
  const fgts = r2((baseFgts * aliquotaFgts) / 100);
  const proventos = r2(ferias + terco + abono + tercoAbono + decimo);
  const descontos = r2(inss.valor + irrf.valor);
  const fim = new Date(e.inicio.getTime() + (e.diasDeGozo - 1) * DIA);
  const pagamentoAte = new Date(e.inicio.getTime() - 2 * DIA);
  const alertas = ["O INSS do mês soma o salário e as férias: a competência do mês ajusta a diferença."];
  if (comecaPertoDoDescanso(e.inicio)) {
    alertas.push("Férias não podem começar nos dois dias antes de feriado ou do descanso semanal (CLT art. 134, § 3º).");
  }
  if (decimo > 0 && pagamentoAte.getUTCMonth() !== e.inicio.getUTCMonth()) {
    alertas.push("O gozo começa no dia 1º ou 2: o 13º adiantado pode ser pago no mês anterior, e a folha o lança no mês em que o gozo começa. Confira a competência do FGTS.");
  }
  return {
    ok: true,
    direito,
    fim,
    pagamentoAte,
    remuneracao,
    linhas,
    proventos,
    descontos,
    liquido: r2(proventos - descontos),
    inss,
    irrf,
    baseFgts,
    fgts,
    decimo,
    memoria,
    alertas,
  };
}
