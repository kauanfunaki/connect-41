// O cálculo da apuração trimestral de IRPJ e CSLL (18/12/2026, FUN-900).
//
// Puro, sem banco e sem React: a tela calcula enquanto a pessoa digita e o
// servidor recalcula o mesmo na hora de gravar — o que fica guardado é o que
// saiu daqui, nunca o que o navegador mandou pronto. Dinheiro em centavos
// inteiros; percentuais em pontos-base (ver ./parametros.ts). Cada passo vira
// uma linha da memória de cálculo, que é o que a tela e a apuração salva
// mostram.
//
// Premissas (ver o relatório do FUN-900):
// - Arredondamento ao centavo em cada base e em cada imposto (meio para cima).
// - A compensação de prejuízo é arredondada para baixo: nunca passa dos 30%.
// - Retenção maior que o imposto não vira DARF: fica como saldo a compensar.
// - O acréscimo da LC 224/2025 usa o limite proporcional acumulado no ano
//   (R$ 1,25 milhão por trimestre corrido) e desconta o excedente que os
//   trimestres anteriores já levaram; o "ajuste nos períodos seguintes" do
//   § 5º, I, nunca devolve imposto aqui.

import { feriadosNacionais } from "@/lib/datas/feriadosNacionais";
import { ultimoDiaUtilDoMes } from "@/lib/obrigacoes/calendario";
import { diasNoMes, paraIso } from "@/lib/datas/calendario";
import {
  ABAIXO_DISTO_QUOTA_UNICA,
  ALIQUOTA_ADICIONAL,
  ALIQUOTA_IRPJ,
  ATIVIDADE,
  LIMITE_ANUAL_SEM_ACRESCIMO,
  LIMITE_DA_COMPENSACAO,
  LIMITE_DO_ADICIONAL_POR_MES,
  MAXIMO_DE_QUOTAS,
  QUOTA_MINIMA,
  acrescimoVigente,
  codigoDoDarf,
  inicioDoTrimestre,
  type Atividade,
  type EnquadramentoDoReal,
  type Regime,
  type Trimestre,
  type Tributo,
} from "./parametros";

// ─── Entrada ─────────────────────────────────────────────────────────────────

export type ReceitaDaAtividade = { atividade: Atividade; centavos: number };

export type Retencoes = { irrf: number; csll: number };

type Comum = {
  ano: number;
  trimestre: Trimestre;
  /** Meses do período (1 a 3): menos de 3 só no início ou no fim da empresa no trimestre. */
  meses: number;
  /** Alíquota da CSLL em pontos-base (900 = 9%). */
  aliquotaCsll: number;
  retencoes: Retencoes;
  /** Quotas pedidas (1 a 3); o cálculo reduz quando o valor não comporta. */
  quotas: number;
};

export type EntradaDoPresumido = Comum & {
  regime: "PRESUMIDO";
  receitas: ReceitaDaAtividade[];
  outras: { financeiras: number; ganhosDeCapital: number; demais: number };
  /** O acréscimo da LC 224/2025, quando vigente no trimestre. */
  lc224: {
    /** Desmarcado só para as exceções do art. 4º, § 8º. */
    aplicar: boolean;
    /** Receita bruta dos trimestres anteriores do mesmo ano. */
    receitaAnteriorNoAno: number;
    /** Excedente que os trimestres anteriores já levaram com acréscimo. */
    excedenteJaConsiderado: number;
  };
};

export type EntradaDoReal = Comum & {
  regime: "REAL";
  enquadramento: EnquadramentoDoReal;
  /** Lucro (ou prejuízo, negativo) contábil antes do IRPJ e da CSLL. */
  lucroAntes: number;
  irpj: { adicoes: number; exclusoes: number; prejuizoAnterior: number };
  csll: { adicoes: number; exclusoes: number; baseNegativaAnterior: number };
};

export type EntradaDaApuracao = EntradaDoPresumido | EntradaDoReal;

// ─── Saída ───────────────────────────────────────────────────────────────────

export type LinhaDaMemoria = {
  rotulo: string;
  centavos: number;
  /** A conta ou a regra, em texto ("R$ 1.000.000,00 × 32%"). */
  detalhe?: string;
  /** Linha de total: a tela destaca. */
  total?: boolean;
};

export type QuotaDoDarf = { numero: number; vencimento: string; centavos: number; juros: string };

export type DarfCalculado = {
  tributo: Tributo;
  codigo: string;
  descricao: string;
  /** O último dia do trimestre, "AAAA-MM-DD". */
  periodoDeApuracao: string;
  vencimento: string;
  centavos: number;
  quotas: QuotaDoDarf[];
};

export type ResultadoDoTributo = {
  tributo: Tributo;
  base: number;
  /** Imposto antes das retenções (no IRPJ, com o adicional). */
  imposto: number;
  retido: number;
  /** A pagar (nunca negativo). */
  devido: number;
  /** Retenção que passou do imposto: saldo negativo a compensar, sem DARF. */
  saldoNegativo: number;
  memoria: LinhaDaMemoria[];
};

export type ResultadoDaApuracao = {
  regime: Regime;
  irpj: ResultadoDoTributo;
  csll: ResultadoDoTributo;
  darfs: DarfCalculado[];
  avisos: string[];
  /** Só no presumido: a receita bruta do trimestre e o excedente com acréscimo (para os trimestres seguintes). */
  receitaBruta?: number;
  excedenteDoTrimestre?: number;
  /** Só no real: o que sobra de prejuízo e de base negativa para os trimestres seguintes. */
  prejuizoParaFrente?: number;
  baseNegativaParaFrente?: number;
};

// ─── Contas ──────────────────────────────────────────────────────────────────

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export const reais = (centavos: number) => REAIS.format(centavos / 100);
const PERCENTUAL = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
export const pct = (pontos: number) => `${PERCENTUAL.format(pontos / 100)}%`;

/** centavos × pontos-base, ao centavo (meio para cima). */
export function aplicar(centavos: number, pontos: number): number {
  return Math.round((centavos * pontos) / 10_000);
}

const positivo = (n: number) => (Number.isFinite(n) && n > 0 ? Math.round(n) : 0);

/** O percentual com o acréscimo: 3200 com 1000 (10%) → 3520. */
export function presuncaoComAcrescimo(pontos: number, acrescimo: number): number {
  return Math.round((pontos * (10_000 + acrescimo)) / 10_000);
}

/** IRPJ 15% e adicional de 10% sobre o que passar de R$ 20 mil por mês. */
function irpjSobre(base: number, meses: number, memoria: LinhaDaMemoria[]): number {
  const normal = aplicar(base, ALIQUOTA_IRPJ);
  const limite = LIMITE_DO_ADICIONAL_POR_MES * meses;
  const excedente = Math.max(0, base - limite);
  const adicional = aplicar(excedente, ALIQUOTA_ADICIONAL);
  memoria.push({ rotulo: "IRPJ (15%)", centavos: normal, detalhe: `${reais(base)} × ${pct(ALIQUOTA_IRPJ)}` });
  memoria.push({
    rotulo: "Adicional (10%)",
    centavos: adicional,
    detalhe: excedente > 0 ? `(${reais(base)} − ${reais(limite)}) × ${pct(ALIQUOTA_ADICIONAL)}` : `base até ${reais(limite)}: sem adicional`,
  });
  return normal + adicional;
}

function fecharTributo(tributo: Tributo, base: number, imposto: number, retido: number, memoria: LinhaDaMemoria[]): ResultadoDoTributo {
  const devido = Math.max(0, imposto - retido);
  const saldoNegativo = Math.max(0, retido - imposto);
  if (retido > 0) memoria.push({ rotulo: tributo === "IRPJ" ? "(−) IRRF retido na fonte" : "(−) CSLL retida na fonte", centavos: -retido });
  memoria.push({ rotulo: `${tributo} a pagar`, centavos: devido, total: true });
  if (saldoNegativo > 0) memoria.push({ rotulo: "Saldo negativo a compensar", centavos: saldoNegativo, detalhe: "retenção maior que o imposto; não gera DARF" });
  return { tributo, base, imposto, retido, devido, saldoNegativo, memoria };
}

// ─── Lucro presumido ─────────────────────────────────────────────────────────

/**
 * O excedente do trimestre acima do limite proporcional (LC 224/2025, art. 4º,
 * § 5º, I): o acumulado do ano até o trimestre, menos R$ 1,25 milhão por
 * trimestre corrido, menos o que os anteriores já levaram. Nunca negativo e
 * nunca maior que a receita do trimestre.
 */
export function excedenteDoTrimestre(p: { trimestre: number; receitaDoTrimestre: number; receitaAnteriorNoAno: number; excedenteJaConsiderado: number }): number {
  const limiteAcumulado = Math.round((LIMITE_ANUAL_SEM_ACRESCIMO * p.trimestre) / 4);
  const acumulado = positivo(p.receitaAnteriorNoAno) + positivo(p.receitaDoTrimestre);
  const excedenteAcumulado = Math.max(0, acumulado - limiteAcumulado);
  return Math.min(positivo(p.receitaDoTrimestre), Math.max(0, excedenteAcumulado - positivo(p.excedenteJaConsiderado)));
}

function basePresumida(tributo: Tributo, e: EntradaDoPresumido, receitaBruta: number, excedente: number, acrescimo: number | null, memoria: LinhaDaMemoria[]): number {
  let base = 0;
  let distribuido = 0;
  const comReceita = e.receitas.filter((r) => r.centavos > 0);
  comReceita.forEach((r, i) => {
    const percentual = tributo === "IRPJ" ? ATIVIDADE[r.atividade].irpj : ATIVIDADE[r.atividade].csll;
    const nome = ATIVIDADE[r.atividade].rotulo;
    // O excedente se reparte pela receita de cada atividade (§ 5º, II); a
    // última leva a sobra do arredondamento, para a soma fechar.
    let acima = 0;
    if (acrescimo !== null && excedente > 0) {
      acima = i === comReceita.length - 1 ? excedente - distribuido : Math.round((excedente * r.centavos) / receitaBruta);
      distribuido += acima;
    }
    const ate = r.centavos - acima;
    const parcela = aplicar(ate, percentual);
    memoria.push({ rotulo: `${nome}`, centavos: parcela, detalhe: `${reais(ate)} × ${pct(percentual)}` });
    base += parcela;
    if (acima > 0 && acrescimo !== null) {
      const maior = presuncaoComAcrescimo(percentual, acrescimo);
      const extra = aplicar(acima, maior);
      memoria.push({ rotulo: `${nome} — parcela acima do limite`, centavos: extra, detalhe: `${reais(acima)} × ${pct(maior)} (${pct(percentual)} + ${pct(acrescimo)})` });
      base += extra;
    }
  });
  const { financeiras, ganhosDeCapital, demais } = e.outras;
  if (financeiras > 0) memoria.push({ rotulo: "Receitas financeiras", centavos: financeiras, detalhe: "somadas por inteiro" });
  if (ganhosDeCapital > 0) memoria.push({ rotulo: "Ganhos de capital", centavos: ganhosDeCapital, detalhe: "somados por inteiro" });
  if (demais > 0) memoria.push({ rotulo: "Demais receitas", centavos: demais, detalhe: "somadas por inteiro" });
  base += positivo(financeiras) + positivo(ganhosDeCapital) + positivo(demais);
  memoria.push({ rotulo: `Base de cálculo da ${tributo}`, centavos: base, total: true });
  return base;
}

export function apurarPresumido(e: EntradaDoPresumido): ResultadoDaApuracao {
  const avisos: string[] = [];
  const inicio = inicioDoTrimestre(e.ano, e.trimestre);
  const receitaBruta = e.receitas.reduce((s, r) => s + positivo(r.centavos), 0);
  const acIrpj = e.lc224.aplicar ? acrescimoVigente("IRPJ", inicio) : null;
  const acCsll = e.lc224.aplicar ? acrescimoVigente("CSLL", inicio) : null;
  const excedente =
    acIrpj || acCsll
      ? excedenteDoTrimestre({ trimestre: e.trimestre, receitaDoTrimestre: receitaBruta, receitaAnteriorNoAno: e.lc224.receitaAnteriorNoAno, excedenteJaConsiderado: e.lc224.excedenteJaConsiderado })
      : 0;
  if (excedente > 0) {
    avisos.push(
      `A receita bruta do ano passou do limite proporcional de R$ 5 milhões: ${reais(excedente)} deste trimestre levam o acréscimo da LC 224/2025 na presunção. Confira a receita dos trimestres anteriores.`,
    );
  }
  if (!e.lc224.aplicar && (acrescimoVigente("IRPJ", inicio) || acrescimoVigente("CSLL", inicio))) {
    avisos.push("O acréscimo da LC 224/2025 foi desmarcado. Isso só vale para as exceções do art. 4º, § 8º: guarde o motivo.");
  }

  const memIrpj: LinhaDaMemoria[] = [{ rotulo: "Receita bruta do trimestre", centavos: receitaBruta }];
  const baseIrpj = basePresumida("IRPJ", e, receitaBruta, excedente, acIrpj?.pontos ?? null, memIrpj);
  const impostoIrpj = irpjSobre(baseIrpj, e.meses, memIrpj);
  const irpj = fecharTributo("IRPJ", baseIrpj, impostoIrpj, positivo(e.retencoes.irrf), memIrpj);

  const memCsll: LinhaDaMemoria[] = [{ rotulo: "Receita bruta do trimestre", centavos: receitaBruta }];
  const baseCsll = basePresumida("CSLL", e, receitaBruta, excedente, acCsll?.pontos ?? null, memCsll);
  const impostoCsll = aplicar(baseCsll, e.aliquotaCsll);
  memCsll.push({ rotulo: `CSLL (${pct(e.aliquotaCsll)})`, centavos: impostoCsll, detalhe: `${reais(baseCsll)} × ${pct(e.aliquotaCsll)}` });
  const csll = fecharTributo("CSLL", baseCsll, impostoCsll, positivo(e.retencoes.csll), memCsll);

  return {
    regime: "PRESUMIDO",
    irpj,
    csll,
    darfs: darfs(e, irpj, csll, avisos),
    avisos,
    receitaBruta,
    excedenteDoTrimestre: excedente,
  };
}

// ─── Lucro real trimestral ───────────────────────────────────────────────────

/** Lucro ajustado, compensação limitada a 30% e o que sobra para a frente. */
function compensar(ajustado: number, saldoAnterior: number, nomeDoSaldo: string, memoria: LinhaDaMemoria[]): { base: number; paraFrente: number } {
  const saldo = positivo(saldoAnterior);
  if (ajustado <= 0) {
    if (ajustado < 0) memoria.push({ rotulo: `${nomeDoSaldo} do trimestre`, centavos: -ajustado, detalhe: "soma-se ao saldo para os próximos períodos" });
    return { base: 0, paraFrente: saldo - ajustado };
  }
  const teto = Math.floor((ajustado * LIMITE_DA_COMPENSACAO) / 10_000);
  const compensado = Math.min(saldo, teto);
  if (saldo > 0) {
    memoria.push({
      rotulo: `(−) Compensação de ${nomeDoSaldo.toLowerCase()}`,
      centavos: -compensado,
      detalhe: compensado < saldo ? `limitada a 30% de ${reais(ajustado)} = ${reais(teto)}` : `saldo de ${reais(saldo)}, dentro do limite de ${reais(teto)}`,
    });
  }
  return { base: ajustado - compensado, paraFrente: saldo - compensado };
}

export function apurarReal(e: EntradaDoReal): ResultadoDaApuracao {
  const avisos: string[] = [];
  const lucro = Math.round(e.lucroAntes);

  const memIrpj: LinhaDaMemoria[] = [{ rotulo: lucro >= 0 ? "Lucro antes do IRPJ e da CSLL" : "Prejuízo contábil antes do IRPJ e da CSLL", centavos: lucro }];
  if (e.irpj.adicoes > 0) memIrpj.push({ rotulo: "(+) Adições", centavos: positivo(e.irpj.adicoes) });
  if (e.irpj.exclusoes > 0) memIrpj.push({ rotulo: "(−) Exclusões", centavos: -positivo(e.irpj.exclusoes) });
  const ajustadoIrpj = lucro + positivo(e.irpj.adicoes) - positivo(e.irpj.exclusoes);
  memIrpj.push({ rotulo: "Lucro real antes da compensação", centavos: ajustadoIrpj });
  const ci = compensar(ajustadoIrpj, e.irpj.prejuizoAnterior, "Prejuízo fiscal", memIrpj);
  memIrpj.push({ rotulo: "Lucro real", centavos: ci.base, total: true });
  const impostoIrpj = ci.base > 0 ? irpjSobre(ci.base, e.meses, memIrpj) : 0;
  const irpj = fecharTributo("IRPJ", ci.base, impostoIrpj, positivo(e.retencoes.irrf), memIrpj);

  const memCsll: LinhaDaMemoria[] = [{ rotulo: lucro >= 0 ? "Lucro antes do IRPJ e da CSLL" : "Prejuízo contábil antes do IRPJ e da CSLL", centavos: lucro }];
  if (e.csll.adicoes > 0) memCsll.push({ rotulo: "(+) Adições", centavos: positivo(e.csll.adicoes) });
  if (e.csll.exclusoes > 0) memCsll.push({ rotulo: "(−) Exclusões", centavos: -positivo(e.csll.exclusoes) });
  const ajustadoCsll = lucro + positivo(e.csll.adicoes) - positivo(e.csll.exclusoes);
  memCsll.push({ rotulo: "Resultado ajustado antes da compensação", centavos: ajustadoCsll });
  const cc = compensar(ajustadoCsll, e.csll.baseNegativaAnterior, "Base negativa", memCsll);
  memCsll.push({ rotulo: "Base de cálculo da CSLL", centavos: cc.base, total: true });
  const impostoCsll = aplicar(cc.base, e.aliquotaCsll);
  if (cc.base > 0) memCsll.push({ rotulo: `CSLL (${pct(e.aliquotaCsll)})`, centavos: impostoCsll, detalhe: `${reais(cc.base)} × ${pct(e.aliquotaCsll)}` });
  const csll = fecharTributo("CSLL", cc.base, impostoCsll, positivo(e.retencoes.csll), memCsll);

  if (ci.paraFrente > 0) avisos.push(`Fica ${reais(ci.paraFrente)} de prejuízo fiscal para os próximos trimestres. Registre no controle do Lalur (parte B).`);
  if (cc.paraFrente > 0) avisos.push(`Fica ${reais(cc.paraFrente)} de base negativa da CSLL para os próximos trimestres. Registre no controle do Lacs (parte B).`);

  return {
    regime: "REAL",
    irpj,
    csll,
    darfs: darfs(e, irpj, csll, avisos),
    avisos,
    prejuizoParaFrente: ci.paraFrente,
    baseNegativaParaFrente: cc.paraFrente,
  };
}

export function apurar(e: EntradaDaApuracao): ResultadoDaApuracao {
  return e.regime === "PRESUMIDO" ? apurarPresumido(e) : apurarReal(e);
}

// ─── DARF e quotas ───────────────────────────────────────────────────────────

/** O mês `n` meses depois do último mês do trimestre: { ano, mes }. */
function mesDepois(ano: number, trimestre: Trimestre, n: number): { ano: number; mes: number } {
  const total = trimestre * 3 + n; // meses desde janeiro do ano (1 = janeiro)
  return { ano: ano + Math.floor((total - 1) / 12), mes: ((total - 1) % 12) + 1 };
}

/** O último dia útil do mês, com os feriados nacionais (DARF é federal). */
export function ultimoDiaUtil(ano: number, mes: number): string {
  return ultimoDiaUtilDoMes(ano, mes, new Set(feriadosNacionais(ano).map((f) => f.data)));
}

/**
 * Quantas quotas o valor comporta: abaixo de R$ 2.000, uma; senão até 3, sem
 * nenhuma abaixo de R$ 1.000 (Lei 9.430/1996, art. 5º, §§ 1º e 2º).
 */
export function quotasPossiveis(centavos: number, pedidas: number): number {
  if (centavos < ABAIXO_DISTO_QUOTA_UNICA) return 1;
  const pedido = Math.min(MAXIMO_DE_QUOTAS, Math.max(1, Math.floor(pedidas)));
  return Math.max(1, Math.min(pedido, Math.floor(centavos / QUOTA_MINIMA)));
}

const JUROS_DA_QUOTA = [
  "Sem juros, paga até o vencimento",
  "Mais 1% de juros no mês do pagamento",
  "Mais a Selic do 2º mês depois do trimestre e 1% no mês do pagamento",
];

function darfDoTributo(e: EntradaDaApuracao, t: ResultadoDoTributo): DarfCalculado | null {
  if (t.devido <= 0) return null;
  const { codigo, descricao } = codigoDoDarf(t.tributo, e.regime, e.regime === "REAL" ? e.enquadramento : undefined);
  const fimDoTrimestre = paraIso({ ano: e.ano, mes: e.trimestre * 3, dia: diasNoMes(e.ano, e.trimestre * 3) });
  const n = quotasPossiveis(t.devido, e.quotas);
  // Quotas iguais; os centavos que sobram da divisão vão na primeira.
  const cada = Math.floor(t.devido / n);
  const quotas: QuotaDoDarf[] = Array.from({ length: n }, (_, i) => {
    const m = mesDepois(e.ano, e.trimestre, i + 1);
    return { numero: i + 1, vencimento: ultimoDiaUtil(m.ano, m.mes), centavos: i === 0 ? t.devido - cada * (n - 1) : cada, juros: JUROS_DA_QUOTA[i] };
  });
  return { tributo: t.tributo, codigo, descricao, periodoDeApuracao: fimDoTrimestre, vencimento: quotas[0].vencimento, centavos: t.devido, quotas };
}

function darfs(e: EntradaDaApuracao, irpj: ResultadoDoTributo, csll: ResultadoDoTributo, avisos: string[]): DarfCalculado[] {
  const lista = [darfDoTributo(e, irpj), darfDoTributo(e, csll)].filter((d): d is DarfCalculado => d !== null);
  const pediuQuotas = e.quotas > 1;
  if (pediuQuotas && lista.some((d) => d.quotas.length < Math.min(e.quotas, MAXIMO_DE_QUOTAS))) {
    avisos.push("Algum tributo saiu com menos quotas que o pedido: abaixo de R$ 2.000 é quota única, e nenhuma quota fica abaixo de R$ 1.000.");
  }
  if (lista.some((d) => d.quotas.length > 1)) {
    avisos.push("A 2ª e a 3ª quota levam juros: 1% no mês do pagamento e, na 3ª, também a Selic do mês anterior. O Connect não calcula a Selic: some os juros no DARF de cada quota (Sicalc).");
  }
  return lista;
}
