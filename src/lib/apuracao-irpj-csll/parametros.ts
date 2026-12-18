// Os parâmetros da apuração trimestral de IRPJ e CSLL (18/12/2026, FUN-900).
//
// Puro, sem banco: a tela (cliente), o servidor e os testes leem daqui. Todo
// percentual está em pontos-base (1% = 100), para a conta andar em inteiros:
// base = centavos × pontos ÷ 10.000. O que muda com a lei (acréscimo da
// LC 224/2025, alíquota da CSLL) tem vigência, e a apuração escolhe pela data
// de início do trimestre.
//
// Fontes conferidas em 18/12/2026:
// - Presunção: Lei 9.249/1995, art. 15 (IRPJ) e art. 20 (CSLL); Lei 9.430/1996,
//   arts. 25 e 29 (outras receitas e ganhos de capital somados por inteiro).
// - Alíquotas: Lei 9.249/1995, art. 3º (IRPJ 15% e adicional de 10% sobre o
//   que passar de R$ 20.000 por mês do período); Lei 7.689/1988, art. 3º, com a
//   redação da LC 224/2025, art. 7º (CSLL 9%, 15%, 20% e as transitórias).
// - Acréscimo de presunção: LC 224/2025, art. 4º, § 4º, VII e § 5º (10%; 20%
//   pela LC 239/2026), art. 14 (efeitos); LC 239/2026, art. 15 (efeitos).
// - Pagamento: Lei 9.430/1996, arts. 5º e 6º; Perguntas e Respostas PJ 2021 da
//   Receita, cap. XV (IRPJ, perguntas 001 a 003) e cap. XVI (CSLL, pergunta 015).

export type Tributo = "IRPJ" | "CSLL";
export type Regime = "PRESUMIDO" | "REAL";

export const ROTULO_DO_REGIME: Record<Regime, string> = {
  PRESUMIDO: "Lucro presumido",
  REAL: "Lucro real trimestral",
};

/** A atividade da receita bruta, que escolhe o percentual de presunção. */
export const ATIVIDADES = [
  "COMERCIO_INDUSTRIA",
  "TRANSPORTE_CARGAS",
  "SERVICOS_HOSPITALARES",
  "TRANSPORTE_PASSAGEIROS",
  "REVENDA_COMBUSTIVEIS",
  "SERVICOS_GERAIS",
] as const;
export type Atividade = (typeof ATIVIDADES)[number];

export function ehAtividade(v: unknown): v is Atividade {
  return typeof v === "string" && (ATIVIDADES as readonly string[]).includes(v);
}

/**
 * Presunção por atividade, em pontos-base (Lei 9.249/1995, arts. 15 e 20).
 * Serviços hospitalares a 8%/12% só para sociedade empresária que cumpre as
 * normas da Anvisa (art. 15, § 1º, III, "a"); quem não cumpre usa "Serviços em
 * geral". A presunção de 16% da prestadora de serviço com receita anual até
 * R$ 120 mil (Lei 9.250/1995, art. 40) não entrou: quem tiver, usa o campo à
 * mão e confere.
 */
export const ATIVIDADE: Record<Atividade, { rotulo: string; irpj: number; csll: number }> = {
  COMERCIO_INDUSTRIA: { rotulo: "Comércio e indústria", irpj: 800, csll: 1200 },
  TRANSPORTE_CARGAS: { rotulo: "Transporte de cargas", irpj: 800, csll: 1200 },
  SERVICOS_HOSPITALARES: { rotulo: "Serviços hospitalares", irpj: 800, csll: 1200 },
  TRANSPORTE_PASSAGEIROS: { rotulo: "Transporte de passageiros", irpj: 1600, csll: 1200 },
  REVENDA_COMBUSTIVEIS: { rotulo: "Revenda de combustíveis", irpj: 160, csll: 1200 },
  SERVICOS_GERAIS: { rotulo: "Serviços em geral", irpj: 3200, csll: 3200 },
};

export const ALIQUOTA_IRPJ = 1500;
export const ALIQUOTA_ADICIONAL = 1000;
/** O adicional incide sobre o que passar de R$ 20.000 por mês do período (R$ 60.000 no trimestre). */
export const LIMITE_DO_ADICIONAL_POR_MES = 20_000_00;

/**
 * As alíquotas da CSLL que a pessoa escolhe (Lei 7.689/1988, art. 3º, redação
 * da LC 224/2025, art. 7º, com efeitos desde 01/04/2026). A regra geral é 9%;
 * as outras são das instituições financeiras e equiparadas, e cada uma depende
 * do inciso da LC 105/2001 em que a empresa se encaixa — a tela não adivinha.
 */
export const ALIQUOTAS_DA_CSLL: readonly { pontos: number; rotulo: string }[] = [
  { pontos: 900, rotulo: "9% — regra geral" },
  { pontos: 1200, rotulo: "12% — instituições de pagamento e equiparadas (até 2027)" },
  { pontos: 1500, rotulo: "15% — seguradoras e demais financeiras" },
  { pontos: 1750, rotulo: "17,5% — inciso IV da LC 105 e capitalização (até 2027)" },
  { pontos: 2000, rotulo: "20% — bancos" },
];
export const ALIQUOTA_DA_CSLL_PADRAO = 900;

export function ehAliquotaDaCsll(v: unknown): v is number {
  return typeof v === "number" && ALIQUOTAS_DA_CSLL.some((a) => a.pontos === v);
}

/**
 * O acréscimo dos percentuais de presunção do lucro presumido sobre a parcela
 * da receita bruta que passa de R$ 5 milhões no ano (LC 224/2025, art. 4º,
 * § 4º, VII e § 5º). Em percentual do próprio percentual: 10% faz 32% virar
 * 35,2%.
 *
 * Vigência (premissa, ver o relatório do FUN-900): o IRPJ não espera os 90
 * dias (Constituição, art. 150, § 1º), então vale desde 01/01/2026; a CSLL
 * espera (art. 195, § 6º), desde 01/04/2026. A LC 239/2026 (DOU de
 * 24/11/2026) subiu o acréscimo para 20%, com efeitos em 01/01/2027 para o
 * IRPJ e 01/04/2027 para a CSLL (art. 15). As exceções do art. 4º, § 8º
 * (imunes, sem fins lucrativos, Zona Franca etc.) a pessoa marca na apuração.
 */
export const ACRESCIMO_DA_PRESUNCAO: readonly { tributo: Tributo; desde: string; pontos: number; fonte: string }[] = [
  { tributo: "IRPJ", desde: "2026-01-01", pontos: 1000, fonte: "LC 224/2025, art. 4º, § 4º, VII" },
  { tributo: "CSLL", desde: "2026-04-01", pontos: 1000, fonte: "LC 224/2025, art. 4º, § 4º, VII" },
  { tributo: "IRPJ", desde: "2027-01-01", pontos: 2000, fonte: "LC 224/2025, art. 4º, § 4º, VII (redação da LC 239/2026)" },
  { tributo: "CSLL", desde: "2027-04-01", pontos: 2000, fonte: "LC 224/2025, art. 4º, § 4º, VII (redação da LC 239/2026)" },
];

/** O limite anual da receita bruta sem o acréscimo (LC 224/2025, art. 4º, § 5º). */
export const LIMITE_ANUAL_SEM_ACRESCIMO = 5_000_000_00;

/** O acréscimo que vale no trimestre que começa em `inicio` ("AAAA-MM-DD"), ou `null`. */
export function acrescimoVigente(tributo: Tributo, inicio: string): { pontos: number; fonte: string } | null {
  let achado: { pontos: number; fonte: string } | null = null;
  for (const a of ACRESCIMO_DA_PRESUNCAO) {
    if (a.tributo === tributo && a.desde <= inicio) achado = { pontos: a.pontos, fonte: a.fonte };
  }
  return achado;
}

/**
 * Os códigos de receita do DARF (Perguntas e Respostas PJ da Receita, cap. XV,
 * pergunta 003, e cap. XVI, pergunta 015). No real trimestral, o IRPJ de quem
 * é obrigado ao lucro real é 0220 e o de quem optou é 3373; financeira é 1599
 * (IRPJ) e 2030 (CSLL).
 */
export type EnquadramentoDoReal = "OBRIGADA" | "OPTANTE" | "FINANCEIRA";

export const ROTULO_DO_ENQUADRAMENTO: Record<EnquadramentoDoReal, string> = {
  OBRIGADA: "Obrigada ao lucro real",
  OPTANTE: "Optante pelo lucro real",
  FINANCEIRA: "Instituição financeira",
};

export function codigoDoDarf(tributo: Tributo, regime: Regime, enquadramento: EnquadramentoDoReal = "OBRIGADA"): { codigo: string; descricao: string } {
  if (regime === "PRESUMIDO") {
    return tributo === "IRPJ"
      ? { codigo: "2089", descricao: "IRPJ — lucro presumido" }
      : { codigo: "2372", descricao: "CSLL — lucro presumido ou arbitrado" };
  }
  if (tributo === "IRPJ") {
    if (enquadramento === "FINANCEIRA") return { codigo: "1599", descricao: "IRPJ — instituições financeiras, apuração trimestral" };
    if (enquadramento === "OPTANTE") return { codigo: "3373", descricao: "IRPJ — optantes pelo lucro real, apuração trimestral" };
    return { codigo: "0220", descricao: "IRPJ — obrigadas ao lucro real, apuração trimestral" };
  }
  if (enquadramento === "FINANCEIRA") return { codigo: "2030", descricao: "CSLL — entidades financeiras, apuração trimestral" };
  return { codigo: "6012", descricao: "CSLL — não financeiras, lucro real trimestral" };
}

/** Pagamento em quotas (Lei 9.430/1996, art. 5º, §§ 1º a 4º). */
export const QUOTA_MINIMA = 1_000_00;
export const ABAIXO_DISTO_QUOTA_UNICA = 2_000_00;
export const MAXIMO_DE_QUOTAS = 3;

/** Compensação de prejuízo fiscal e base negativa: até 30% do lucro do período (Lei 9.065/1995, arts. 15 e 16). */
export const LIMITE_DA_COMPENSACAO = 3000;

export const TRIMESTRES = [1, 2, 3, 4] as const;
export type Trimestre = (typeof TRIMESTRES)[number];

export function ehTrimestre(v: unknown): v is Trimestre {
  return v === 1 || v === 2 || v === 3 || v === 4;
}

/** "1º trimestre de 2026". */
export function rotuloDoPeriodo(ano: number, trimestre: number): string {
  return `${trimestre}º trimestre de ${ano}`;
}

/** As competências "AAAA-MM" do trimestre. */
export function competenciasDoTrimestre(ano: number, trimestre: Trimestre): string[] {
  const primeiro = (trimestre - 1) * 3 + 1;
  return [0, 1, 2].map((i) => `${ano}-${String(primeiro + i).padStart(2, "0")}`);
}

/** O primeiro dia do trimestre, "AAAA-MM-DD". */
export function inicioDoTrimestre(ano: number, trimestre: Trimestre): string {
  return `${competenciasDoTrimestre(ano, trimestre)[0]}-01`;
}

export const ROTA_DA_APURACAO = "/apuracao-irpj-csll";
export const MODULO_DA_APURACAO = "contabil_apuracao_irpj_csll";
