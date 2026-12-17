// Períodos aquisitivos e a parte das férias de cada mês (25/11/2026,
// funcionalidade-745, entrega 2.1). "Processos › Férias › Períodos Aquisitivos"
// e "Controle de Valores Adicional de 1/3" da Domínio.
//
// - Período aquisitivo: 12 meses a partir da admissão (CLT art. 130); o
//   concessivo são os 12 meses seguintes (art. 134). Passado o concessivo com
//   saldo, as férias são devidas em dobro (art. 137).
// - As férias gravadas abatem o saldo do período (gozo + abono). O direito cai
//   com as faltas injustificadas do período (art. 130).
// - A parte de cada mês: o recibo é pago antes do gozo, mas na folha do mês
//   o salário cai nos dias de férias e as férias entram para o INSS e o FGTS
//   (o IRRF das férias é separado). Gozo que passa para o mês seguinte divide
//   as férias, o 1/3 e o INSS pelos dias corridos de cada mês; abono, 1/3 do
//   abono e IRRF ficam no mês em que o gozo começa (o do pagamento).
//
// Puro, sem banco.

import { avosFeriasProporcionais } from "@/lib/rescisao/avos";
import { diasDeFeriasPorFaltas } from "@/lib/rescisao/constantes";

const DIA = 24 * 60 * 60 * 1000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Mesmo dia, `anos` depois (29/02 cai em 28/02 no ano que não é bissexto). */
function somarAnos(d: Date, anos: number): Date {
  const ano = d.getUTCFullYear() + anos;
  const mes = d.getUTCMonth();
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(ano, mes, Math.min(d.getUTCDate(), ultimo)));
}

export type SituacaoDoPeriodo = "EM_AQUISICAO" | "A_GOZAR" | "EM_DOBRO" | "QUITADO";
export const NOME_DA_SITUACAO_DO_PERIODO: Record<SituacaoDoPeriodo, string> = {
  EM_AQUISICAO: "Em aquisição",
  A_GOZAR: "Vencido, a gozar",
  EM_DOBRO: "Em dobro (passou do concessivo)",
  QUITADO: "Quitado",
};

export type FeriasDoPeriodo = {
  aquisitivoInicio: string;
  /**
   * O fim do período gravado ("AAAA-MM-DD"). Antes dos 12 meses, é o corte das
   * férias coletivas de quem tinha menos de um ano de casa (CLT art. 140): as
   * férias são proporcionais e um período novo começa com o gozo (FUN-1276).
   */
  aquisitivoFim?: string | null;
  diasGozo: number;
  diasAbono: number;
  faltas: number;
  terco: number;
  tercoAbono: number;
};

/**
 * Os dias de férias proporcionais: 1/12 do direito por mês do período ou fração
 * superior a 14 dias (CLT art. 146, parágrafo único). A fração de dia sobe,
 * a favor do empregado (7/12 de 30 = 17,5 → 18).
 */
export function diasProporcionais(avos: number, faltas = 0): number {
  return Math.ceil(Math.round(((diasDeFeriasPorFaltas(faltas) * avos) / 12) * 100) / 100);
}

/** O último dia para começar o gozo do saldo inteiro sem pagar em dobro: o gozo termina até o fim do concessivo. */
export function ultimoInicioSemDobra(p: { concessivoFim: string; saldo: number }): string {
  return iso(new Date(Date.parse(`${p.concessivoFim}T00:00:00.000Z`) - (Math.max(1, p.saldo) - 1) * DIA));
}

export type PeriodoAquisitivo = {
  /** "AAAA-MM-DD". */
  inicio: string;
  fim: string;
  /** Último dia para conceder sem dobra. */
  concessivoFim: string;
  direito: number;
  usados: number;
  saldo: number;
  /** O adicional de 1/3 já pago no período (férias + abono). */
  tercoPago: number;
  situacao: SituacaoDoPeriodo;
};

/** As férias de antes do DP, conferidas na Implantação (FUN-1274). Regras em historicoAnterior.ts. */
export type HistoricoDeFerias = {
  /** "AAAA-MM-DD": os períodos que terminam até este dia estão quitados. */
  quitadasAte: string | null;
  periodos: readonly { inicio: string; fim: string; dias: number; faltas: number }[];
};

/**
 * Os períodos aquisitivos da admissão até hoje, do mais antigo ao mais novo,
 * com o que as férias gravadas e as de antes do DP já usaram. Desligado: só
 * até o desligamento.
 */
export function periodosAquisitivos(admissao: Date, hoje: Date, ferias: readonly FeriasDoPeriodo[], desligamento?: Date | null, historico?: HistoricoDeFerias | null): PeriodoAquisitivo[] {
  const limite = desligamento && desligamento < hoje ? desligamento : hoje;
  const periodos: PeriodoAquisitivo[] = [];
  // A contagem parte da admissão e, depois do corte das férias coletivas
  // (CLT art. 140), do primeiro dia daquele gozo.
  let ancora = admissao;
  let k = 0;
  for (let voltas = 0; voltas < 80; voltas++) {
    const inicio = somarAnos(ancora, k);
    if (inicio > limite) break;
    const fimNormal = new Date(somarAnos(ancora, k + 1).getTime() - DIA);
    // O período de antes do DP que começa no meio deste (afastamento, CLT art.
    // 133; coletivas, art. 140) manda: a contagem segue dele. Começando nos
    // últimos dias, é só a conta do outro sistema: este fica, mais curto.
    const anterior = historico?.periodos.find((h) => h.inicio === iso(inicio));
    const outro = anterior ? undefined : historico?.periodos.filter((h) => h.inicio > iso(inicio) && h.inicio <= iso(fimNormal)).sort((a, b) => a.inicio.localeCompare(b.inicio))[0];
    const inicioDoOutro = outro ? new Date(`${outro.inicio}T00:00:00.000Z`) : null;
    const emenda = inicioDoOutro && fimNormal.getTime() - inicioDoOutro.getTime() < 5 * DIA ? iso(new Date(inicioDoOutro.getTime() - DIA)) : null;
    if (inicioDoOutro && !emenda) {
      ancora = inicioDoOutro;
      k = 0;
      continue;
    }
    const doPeriodo = ferias.filter((f) => f.aquisitivoInicio === iso(inicio));
    const corteAnterior = emenda ?? (anterior && anterior.fim < iso(fimNormal) ? anterior.fim : null);
    const corte = corteAnterior ?? doPeriodo.find((f) => f.aquisitivoFim && f.aquisitivoFim >= iso(inicio) && f.aquisitivoFim < iso(fimNormal))?.aquisitivoFim ?? null;
    const fim = corte ? new Date(`${corte}T00:00:00.000Z`) : fimNormal;
    const novaAncora = new Date(fim.getTime() + DIA);
    const concessivoFim = new Date((corte ? somarAnos(novaAncora, 1) : somarAnos(ancora, k + 2)).getTime() - DIA);
    // As férias gravadas no DP já levam as faltas de antes somadas (faltasNoPeriodo).
    const faltas = Math.max(0, anterior?.faltas ?? 0, ...doPeriodo.map((f) => f.faltas));
    const direito = corte ? diasProporcionais(avosFeriasProporcionais(inicio, fim), faltas) : diasDeFeriasPorFaltas(faltas);
    const lancados = (anterior?.dias ?? 0) + doPeriodo.reduce((s, f) => s + f.diasGozo + f.diasAbono, 0);
    const usados = historico?.quitadasAte && iso(fim) <= historico.quitadasAte ? Math.max(direito, lancados) : lancados;
    const saldo = Math.max(0, direito - usados);
    const tercoPago = r2(doPeriodo.reduce((s, f) => s + f.terco + f.tercoAbono, 0));
    const situacao: SituacaoDoPeriodo = hoje <= fim ? "EM_AQUISICAO" : saldo <= 0 ? "QUITADO" : hoje > concessivoFim ? "EM_DOBRO" : "A_GOZAR";
    periodos.push({ inicio: iso(inicio), fim: iso(fim), concessivoFim: iso(concessivoFim), direito, usados, saldo, tercoPago, situacao });
    if (corte) {
      ancora = novaAncora;
      k = 0;
    } else k++;
  }
  return periodos;
}

/** O período em que as férias novas entram: o mais antigo já vencido com saldo. */
export function periodoSugerido(periodos: readonly PeriodoAquisitivo[]): PeriodoAquisitivo | null {
  return periodos.find((p) => p.situacao !== "EM_AQUISICAO" && p.situacao !== "QUITADO") ?? null;
}

export type FeriasGravadasParaOMes = {
  inicioGozo: Date;
  diasGozo: number;
  ferias: number;
  terco: number;
  abono: number;
  tercoAbono: number;
  inss: number;
  irrf: number;
  /** A 1ª parcela do 13º paga junto (FUN-1276): entra no mês em que o gozo começa, como o abono. */
  decimo?: number;
};

export type FeriasNoMes = {
  /** Dias de férias no mês comercial de 30 dias: o salário do mês paga 30 − isto. */
  diasDeFerias: number;
  /** Dias corridos de gozo no mês, para a memória. */
  diasCorridos: number;
  primeiroMes: boolean;
  ferias: number;
  terco: number;
  abono: number;
  tercoAbono: number;
  /** A 1ª parcela do 13º paga no recibo (FUN-1276): só FGTS. */
  decimo?: number;
  /** INSS das férias já descontado no recibo, na parte deste mês. */
  inssRetido: number;
  /** IRRF das férias (separado, no mês do pagamento). */
  irrfRetido: number;
  /** O que o recibo já pagou desta parte: entra como desconto na folha. */
  liquidoPago: number;
  /** "dd/mm a dd/mm", o gozo inteiro. */
  periodo: string;
  /** O trecho do gozo dentro do mês ("AAAA-MM-DD"), para os dias úteis do vale-transporte (MEL-1106). */
  de?: string;
  ate?: string;
};

const ddmm = (d: Date) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

/** A parte das férias que cai no mês, ou null se o gozo não passa por ele. */
export function feriasNoMes(f: FeriasGravadasParaOMes, ano: number, mes: number): FeriasNoMes | null {
  const inicio = f.inicioGozo;
  const fim = new Date(inicio.getTime() + (f.diasGozo - 1) * DIA);
  const mesIni = new Date(Date.UTC(ano, mes - 1, 1));
  const mesFim = new Date(Date.UTC(ano, mes, 0));
  if (fim < mesIni || inicio > mesFim) return null;
  const de = inicio > mesIni ? inicio : mesIni;
  const ate = fim < mesFim ? fim : mesFim;
  const diasCorridos = Math.round((ate.getTime() - de.getTime()) / DIA) + 1;
  // Mês comercial: dias antes do gozo + dias depois dele, contados até o dia 30.
  const antes = inicio > mesIni ? inicio.getUTCDate() - 1 : 0;
  const depois = fim < mesFim ? Math.max(0, 30 - fim.getUTCDate()) : 0;
  const diasDeFerias = Math.max(0, 30 - Math.min(30, antes + depois));

  const primeiroMes = inicio >= mesIni;
  // O mês do início leva a fração dos dias dele; o outro, o resto (a soma fecha com o recibo).
  const diasNoPrimeiro = primeiroMes ? diasCorridos : f.diasGozo - diasCorridos;
  const parte = (total: number) => {
    const doPrimeiro = r2((total * diasNoPrimeiro) / f.diasGozo);
    return primeiroMes ? doPrimeiro : r2(total - doPrimeiro);
  };
  const ferias = parte(f.ferias);
  const terco = parte(f.terco);
  const inssRetido = parte(f.inss);
  const abono = primeiroMes ? f.abono : 0;
  const tercoAbono = primeiroMes ? f.tercoAbono : 0;
  const irrfRetido = primeiroMes ? f.irrf : 0;
  const decimo = primeiroMes ? (f.decimo ?? 0) : 0;
  return {
    diasDeFerias,
    diasCorridos,
    primeiroMes,
    ferias,
    terco,
    abono,
    tercoAbono,
    ...(decimo > 0 ? { decimo } : {}),
    inssRetido,
    irrfRetido,
    liquidoPago: r2(ferias + terco + abono + tercoAbono + decimo - inssRetido - irrfRetido),
    periodo: `${ddmm(inicio)} a ${ddmm(fim)}`,
    de: de.toISOString().slice(0, 10),
    ate: ate.toISOString().slice(0, 10),
  };
}
