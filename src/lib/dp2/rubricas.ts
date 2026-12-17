import type { BaseDeCalculo } from "./basesDeCalculo";
import { TABELA_DE_RUBRICAS_DO_ESOCIAL } from "./esocial/tabelaDeRubricas";
// As rubricas do DP 2 (11/11/2026): a lista padrão que todo escritório ganha no
// primeiro acesso — desde 17/12/2026 (MEL-1422), a tabela de rubricas do eSocial,
// a mesma para todas as empresas — e o vocabulário que o motor entende.
//
// Rubrica com `papel` é do motor: ele sabe calcular (salário do mês, hora extra
// pela convenção, INSS pela tabela…). Rubrica sem papel é livre: o DP informa o
// valor e o motor só soma, respeitando as incidências marcadas nela.
//
// Puro, sem banco.

export type TipoDaRubrica = "PROVENTO" | "DESCONTO" | "INFORMATIVA";
/** PERCENTUAL: rubrica calculada sobre uma base de cálculo do escritório (funcionalidade-862). */
export type LancamentoDaRubrica = "VALOR" | "HORAS" | "DIAS" | "PERCENTUAL";

export type PapelDaRubrica =
  | "SALARIO"
  | "HE50"
  | "HE100"
  | "NOTURNO"
  | "DSR"
  | "INSALUBRIDADE"
  | "PERICULOSIDADE"
  | "SALARIO_FAMILIA"
  | "FALTA"
  | "DSR_FALTA"
  | "ATRASO"
  | "INSS"
  | "IRRF"
  | "VALE_TRANSPORTE"
  | "ADIANTAMENTO"
  | "PENSAO"
  | "PREVIDENCIA_COMPLEMENTAR"
  // Plano de saúde e odontológico (27/11/2026, funcionalidade-762): a parte do empregado e a coparticipação.
  | "PLANO_SAUDE"
  | "PLANO_ODONTO"
  | "COPARTICIPACAO_PLANO"
  | "CONTRIBUICAO_SINDICAL"
  | "FGTS"
  | "DECIMO_PRIMEIRA"
  | "DECIMO_SEGUNDA"
  | "DECIMO_ADIANTADO"
  | "INSS_DECIMO"
  | "IRRF_DECIMO"
  // Rescisão (12/11/2026, eSocial S-2299): as verbas que só existem no desligamento.
  | "AVISO_INDENIZADO"
  | "AVISO_DESCONTO"
  | "FERIAS_VENCIDAS_INDENIZADAS"
  | "FERIAS_PROPORC_INDENIZADAS"
  | "TERCO_FERIAS_INDENIZADAS"
  // Férias gozadas lançadas na folha do mês (25/11/2026, funcionalidade-745).
  | "FERIAS_GOZADAS"
  | "TERCO_FERIAS"
  | "ABONO_FERIAS"
  | "TERCO_ABONO_FERIAS"
  | "FERIAS_LIQUIDO_PAGO"
  | "IRRF_FERIAS"
  // Trabalhador sem vínculo (12/11/2026, fase 3d): o valor do mês de cada categoria.
  | "PRO_LABORE"
  | "BOLSA_ESTAGIO"
  | "SERVICO_AUTONOMO"
  // Diferenças de meses anteriores (26/11/2026, funcionalidade-760): pagas no mês,
  // com o INSS apurado mês a mês (vai no infoPerAnt do S-1200).
  | "DIFERENCA_RETROATIVA"
  | "INSS_DIFERENCA"
  | "SALARIO_FAMILIA_RETROATIVO"
  // Licença-prêmio não gozada paga em dinheiro (27/11/2026, funcionalidade-763): indenizatória.
  | "LICENCA_PREMIO_INDENIZADA"
  // Arredondamento do líquido (30/11/2026, funcionalidade-758): pago no mês, descontado no seguinte.
  | "ARREDONDAMENTO"
  | "ARREDONDAMENTO_ANTERIOR"
  // Intermitente (30/11/2026, funcionalidade-759): férias e 13º proporcionais pagos a cada convocação.
  | "FERIAS_INTERMITENTE"
  | "TERCO_INTERMITENTE"
  | "DECIMO_INTERMITENTE"
  // Afastamento por acidente do trabalho (01/12/2026, funcionalidade-864): só base do FGTS.
  | "BASE_FGTS_ACIDENTE"
  // Empréstimo consignado (01/12/2026, funcionalidade-750): a parcela do contrato, até a margem.
  | "CONSIGNADO"
  // Hora extra de percentual fixo (08/12/2026, MIG-1173): "HE_75" paga 75%, seja qual for a convenção.
  | PapelDeHoraExtraFixa;

// ─── Hora extra de percentual fixo (08/12/2026, MIG-1173) ───────────────────
//
// O percentual da hora extra depende do sindicato do colaborador (decisão do
// Kauan: "pode ser 50, 75, 100. É volátil"). As rubricas HE50 e HE100 pagam o
// percentual que a convenção da empresa dá ao dia útil e ao domingo; a hora
// extra aprovada que cai em outro percentual (o sábado a 60%, o excedente a
// 75%…) vai numa rubrica de percentual fixo, criada na primeira vez que o
// escritório precisa dela (`src/lib/dp/horasExtrasServidor.ts`).

export type PapelDeHoraExtraFixa = `HE_${number}`;

const HORA_EXTRA_FIXA = /^HE_(\d{1,3}(?:\.\d{1,2})?)$/;

/** O percentual da rubrica de hora extra fixa ("HE_75" → 75), ou nulo se o papel não é dela. */
export function percentualDaHoraExtraFixa(papel: string | null | undefined): number | null {
  const m = papel ? HORA_EXTRA_FIXA.exec(papel) : null;
  return m ? Number(m[1]) : null;
}

/** O percentual com até duas casas, sem zeros sobrando: 75 → "75"; 62,5 → "62.5". */
const percentualNoPapel = (p: number) => String(Math.round(p * 100) / 100);

export function papelDaHoraExtraFixa(percentual: number): PapelDeHoraExtraFixa {
  return `HE_${percentualNoPapel(percentual)}` as PapelDeHoraExtraFixa;
}

/**
 * A rubrica de hora extra fixa nova: provento em horas, com as incidências e as
 * médias da hora extra de 50% do escritório (a `modelo`), ou as da lista padrão.
 * O código é "HE" e o percentual ("HE75"); a natureza do eSocial, 1003.
 */
export function rubricaDaHoraExtraFixa(percentual: number, modelo?: Pick<RubricaDoMotor, "incideInss" | "incideFgts" | "incideIrrf" | "mediaFerias" | "mediaDecimo" | "mediaRescisao"> | null): RubricaDoMotor & { naturezaEsocial: string } {
  const p = percentualNoPapel(percentual);
  const padrao = PADRAO_DA_HE;
  return {
    codigo: `HE${p}`,
    nome: `Horas extras ${p.replace(".", ",")}%`,
    tipo: "PROVENTO",
    papel: papelDaHoraExtraFixa(percentual),
    lancamento: "HORAS",
    incideInss: modelo?.incideInss ?? padrao.incideInss,
    incideFgts: modelo?.incideFgts ?? padrao.incideFgts,
    incideIrrf: modelo?.incideIrrf ?? padrao.incideIrrf,
    mediaFerias: modelo?.mediaFerias ?? padrao.mediaFerias,
    mediaDecimo: modelo?.mediaDecimo ?? padrao.mediaDecimo,
    mediaRescisao: modelo?.mediaRescisao ?? padrao.mediaRescisao,
    naturezaEsocial: "1003",
  };
}

/** Hora extra, de qualquer percentual: as do motor (HE50, HE100) e as fixas. */
export function ehPapelDeHoraExtra(papel: string | null | undefined): boolean {
  return papel === "HE50" || papel === "HE100" || percentualDaHoraExtraFixa(papel) !== null;
}

/** A rubrica como o motor a recebe. */
export type RubricaDoMotor = {
  codigo: string;
  nome: string;
  tipo: TipoDaRubrica;
  papel: PapelDaRubrica | null;
  lancamento: LancamentoDaRubrica;
  incideInss: boolean;
  incideFgts: boolean;
  incideIrrf: boolean;
  /** Entra na média de férias, de 13º e de rescisão (17/11/2026, melhoria-742). */
  mediaFerias: boolean;
  mediaDecimo: boolean;
  mediaRescisao: boolean;
  /**
   * Integra o valor da hora (17/12/2026): o provento livre de natureza salarial
   * habitual entra, com o salário e os adicionais, na hora da hora extra e do
   * adicional noturno (Súmula 264 do TST). Sem a marcação, fica de fora.
   */
  integraHora?: boolean;
  /** A base de cálculo do escritório, na rubrica lançada em percentual (funcionalidade-862). */
  base?: BaseDeCalculo | null;
};

export const TIPOS_DE_RUBRICA: readonly TipoDaRubrica[] = ["PROVENTO", "DESCONTO", "INFORMATIVA"];
export const LANCAMENTOS: readonly LancamentoDaRubrica[] = ["VALOR", "HORAS", "DIAS"];

export const NOME_DO_TIPO: Record<TipoDaRubrica, string> = {
  PROVENTO: "Provento",
  DESCONTO: "Desconto",
  INFORMATIVA: "Informativa",
};

export const NOME_DO_LANCAMENTO: Record<LancamentoDaRubrica, string> = {
  VALOR: "Valor (R$)",
  HORAS: "Horas",
  DIAS: "Dias",
  PERCENTUAL: "% sobre uma base",
};

/**
 * Os papéis que o DP lança no mês (os outros o motor calcula sozinho). Lançar
 * horas numa rubrica de valor, ou o contrário, não faz sentido: a tela de
 * eventos só oferece estes e as rubricas livres.
 */
const LANCAVEIS: ReadonlySet<string> = new Set<PapelDaRubrica>([
  "HE50",
  "HE100",
  "NOTURNO",
  "FALTA",
  "DSR_FALTA",
  "ATRASO",
  "ADIANTAMENTO",
  "PENSAO",
  "SERVICO_AUTONOMO",
  // A coparticipação do plano de saúde do mês, que a operadora cobra (funcionalidade-762).
  "COPARTICIPACAO_PLANO",
]);
/** Os lançáveis, com as horas extras de percentual fixo (08/12/2026, MIG-1173). */
export const PAPEIS_LANCAVEIS: { has(papel: string): boolean } = {
  has: (papel) => LANCAVEIS.has(papel) || percentualDaHoraExtraFixa(papel) !== null,
};

type Padrao = Omit<RubricaDoMotor, "incideInss" | "incideFgts" | "incideIrrf" | "mediaFerias" | "mediaDecimo" | "mediaRescisao"> & {
  /** INSS_IRRF: contribuinte individual (sem FGTS); SO_IRRF: bolsa de estágio. */
  incide: "TODAS" | "NENHUMA" | "SO_FGTS" | "INSS_IRRF" | "SO_IRRF" | "INSS_FGTS";
  entraNaMedia?: boolean;
  /**
   * O código da rubrica equivalente na tabela do eSocial (17/12/2026, MEL-1422):
   * dela vêm o código, o nome, a natureza e os códigos de incidência. Sem ele, o
   * papel não tem equivalente na tabela e fica com o código do Connect.
   */
  esocial?: string;
};

const PADRAO: Padrao[] = [
  { codigo: "001", nome: "Salário", tipo: "PROVENTO", papel: "SALARIO", esocial: "1000", lancamento: "VALOR", incide: "TODAS" },
  { codigo: "002", nome: "Horas extras 50%", tipo: "PROVENTO", papel: "HE50", esocial: "1100", lancamento: "HORAS", incide: "TODAS", entraNaMedia: true },
  { codigo: "003", nome: "Horas extras 100%", tipo: "PROVENTO", papel: "HE100", esocial: "1102", lancamento: "HORAS", incide: "TODAS", entraNaMedia: true },
  { codigo: "004", nome: "Adicional noturno", tipo: "PROVENTO", papel: "NOTURNO", esocial: "1130", lancamento: "HORAS", incide: "TODAS", entraNaMedia: true },
  { codigo: "005", nome: "DSR sobre variáveis", tipo: "PROVENTO", papel: "DSR", esocial: "1210", lancamento: "VALOR", incide: "TODAS", entraNaMedia: true },
  { codigo: "006", nome: "Adicional de insalubridade", tipo: "PROVENTO", papel: "INSALUBRIDADE", esocial: "1300", lancamento: "VALOR", incide: "TODAS" },
  { codigo: "007", nome: "Adicional de periculosidade", tipo: "PROVENTO", papel: "PERICULOSIDADE", esocial: "1310", lancamento: "VALOR", incide: "TODAS" },
  { codigo: "008", nome: "Salário-família", tipo: "PROVENTO", papel: "SALARIO_FAMILIA", esocial: "1720", lancamento: "VALOR", incide: "NENHUMA" },
  // Diferenças retroativas (funcionalidade-760): o INSS sai mês a mês na rubrica 066, não na base do mês.
  { codigo: "012", nome: "Diferenças salariais retroativas", tipo: "PROVENTO", papel: "DIFERENCA_RETROATIVA", esocial: "3500", lancamento: "VALOR", incide: "TODAS" },
  { codigo: "013", nome: "Salário-família retroativo", tipo: "PROVENTO", papel: "SALARIO_FAMILIA_RETROATIVO", esocial: "1721", lancamento: "VALOR", incide: "NENHUMA" },
  // Licença-prêmio paga em dinheiro (funcionalidade-763): salário ÷ 30 × dias, sem INSS, FGTS e IRRF.
  // Arredondamento do líquido (funcionalidade-758): sem incidências.
  { codigo: "015", nome: "Arredondamento do líquido", tipo: "PROVENTO", papel: "ARREDONDAMENTO", esocial: "2050", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "077", nome: "Arredondamento do mês anterior", tipo: "DESCONTO", papel: "ARREDONDAMENTO_ANTERIOR", esocial: "5117", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "014", nome: "Licença-prêmio indenizada", tipo: "PROVENTO", papel: "LICENCA_PREMIO_INDENIZADA", lancamento: "DIAS", incide: "NENHUMA" },
  // Férias na folha do mês (funcionalidade-745): o IRRF das férias é separado,
  // então férias e 1/3 entram no INSS e no FGTS do mês, mas não no IRRF.
  { codigo: "040", nome: "Férias", tipo: "PROVENTO", papel: "FERIAS_GOZADAS", esocial: "1910", lancamento: "VALOR", incide: "INSS_FGTS" },
  { codigo: "041", nome: "1/3 de férias", tipo: "PROVENTO", papel: "TERCO_FERIAS", esocial: "1920", lancamento: "VALOR", incide: "INSS_FGTS" },
  { codigo: "042", nome: "Abono pecuniário de férias", tipo: "PROVENTO", papel: "ABONO_FERIAS", esocial: "1930", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "043", nome: "1/3 do abono de férias", tipo: "PROVENTO", papel: "TERCO_ABONO_FERIAS", esocial: "1940", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "044", nome: "Líquido de férias pago", tipo: "DESCONTO", papel: "FERIAS_LIQUIDO_PAGO", esocial: "5030", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "045", nome: "IRRF sobre férias", tipo: "DESCONTO", papel: "IRRF_FERIAS", esocial: "5191", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "046", nome: "Férias proporcionais (intermitente)", tipo: "PROVENTO", papel: "FERIAS_INTERMITENTE", lancamento: "VALOR", incide: "TODAS" },
  { codigo: "047", nome: "1/3 de férias (intermitente)", tipo: "PROVENTO", papel: "TERCO_INTERMITENTE", lancamento: "VALOR", incide: "TODAS" },
  { codigo: "048", nome: "13º proporcional (intermitente)", tipo: "PROVENTO", papel: "DECIMO_INTERMITENTE", lancamento: "VALOR", incide: "SO_FGTS" },
  { codigo: "050", nome: "Faltas", tipo: "DESCONTO", papel: "FALTA", esocial: "5060", lancamento: "DIAS", incide: "TODAS" },
  { codigo: "051", nome: "DSR das faltas", tipo: "DESCONTO", papel: "DSR_FALTA", esocial: "5070", lancamento: "DIAS", incide: "TODAS" },
  { codigo: "052", nome: "Atrasos", tipo: "DESCONTO", papel: "ATRASO", esocial: "5050", lancamento: "HORAS", incide: "TODAS" },
  { codigo: "053", nome: "INSS", tipo: "DESCONTO", papel: "INSS", esocial: "5180", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "054", nome: "IRRF", tipo: "DESCONTO", papel: "IRRF", esocial: "5190", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "055", nome: "Vale-transporte", tipo: "DESCONTO", papel: "VALE_TRANSPORTE", esocial: "5090", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "056", nome: "Adiantamento salarial", tipo: "DESCONTO", papel: "ADIANTAMENTO", esocial: "5020", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "057", nome: "Pensão alimentícia", tipo: "DESCONTO", papel: "PENSAO", esocial: "5110", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "059", nome: "Contribuição sindical", tipo: "DESCONTO", papel: "CONTRIBUICAO_SINDICAL", esocial: "5120", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "060", nome: "13º salário — 1ª parcela", tipo: "PROVENTO", papel: "DECIMO_PRIMEIRA", esocial: "1800", lancamento: "VALOR", incide: "SO_FGTS" },
  { codigo: "061", nome: "13º salário", tipo: "PROVENTO", papel: "DECIMO_SEGUNDA", esocial: "1810", lancamento: "VALOR", incide: "SO_FGTS" },
  { codigo: "062", nome: "Adiantamento do 13º", tipo: "DESCONTO", papel: "DECIMO_ADIANTADO", esocial: "5040", lancamento: "VALOR", incide: "SO_FGTS" },
  { codigo: "063", nome: "INSS sobre o 13º", tipo: "DESCONTO", papel: "INSS_DECIMO", esocial: "5181", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "064", nome: "IRRF sobre o 13º", tipo: "DESCONTO", papel: "IRRF_DECIMO", esocial: "5192", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "065", nome: "Previdência complementar", tipo: "DESCONTO", papel: "PREVIDENCIA_COMPLEMENTAR", esocial: "5150", lancamento: "VALOR", incide: "NENHUMA" },
  // Plano de saúde (funcionalidade-762): sem efeito no INSS, FGTS e IRRF do mês; vai no S-1210.
  { codigo: "067", nome: "Plano de saúde", tipo: "DESCONTO", papel: "PLANO_SAUDE", esocial: "5165", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "068", nome: "Plano odontológico", tipo: "DESCONTO", papel: "PLANO_ODONTO", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "069", nome: "Coparticipação do plano de saúde", tipo: "DESCONTO", papel: "COPARTICIPACAO_PLANO", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "066", nome: "INSS sobre diferenças retroativas", tipo: "DESCONTO", papel: "INSS_DIFERENCA", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "070", nome: "Aviso prévio indenizado", tipo: "PROVENTO", papel: "AVISO_INDENIZADO", esocial: "3030", lancamento: "VALOR", incide: "SO_FGTS" },
  { codigo: "071", nome: "Desconto do aviso prévio", tipo: "DESCONTO", papel: "AVISO_DESCONTO", esocial: "5000", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "072", nome: "Férias vencidas indenizadas", tipo: "PROVENTO", papel: "FERIAS_VENCIDAS_INDENIZADAS", esocial: "3060", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "073", nome: "Férias proporcionais indenizadas", tipo: "PROVENTO", papel: "FERIAS_PROPORC_INDENIZADAS", esocial: "3050", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "074", nome: "1/3 sobre férias indenizadas", tipo: "PROVENTO", papel: "TERCO_FERIAS_INDENIZADAS", esocial: "3070", lancamento: "VALOR", incide: "NENHUMA" },
  { codigo: "080", nome: "Pró-labore", tipo: "PROVENTO", papel: "PRO_LABORE", esocial: "2130", lancamento: "VALOR", incide: "INSS_IRRF" },
  { codigo: "081", nome: "Bolsa de estágio", tipo: "PROVENTO", papel: "BOLSA_ESTAGIO", esocial: "2100", lancamento: "VALOR", incide: "SO_IRRF" },
  { codigo: "082", nome: "Serviço prestado (RPA)", tipo: "PROVENTO", papel: "SERVICO_AUTONOMO", esocial: "2110", lancamento: "VALOR", incide: "INSS_IRRF" },
  { codigo: "090", nome: "FGTS do mês", tipo: "INFORMATIVA", papel: "FGTS", lancamento: "VALOR", incide: "NENHUMA" },
  // Afastamento por acidente do trabalho (funcionalidade-864): a remuneração dos dias pagos pelo INSS, só para o FGTS.
  { codigo: "091", nome: "Base do FGTS no afastamento por acidente", tipo: "INFORMATIVA", papel: "BASE_FGTS_ACIDENTE", esocial: "1740", lancamento: "VALOR", incide: "SO_FGTS" },
  // Empréstimo consignado (funcionalidade-750): a parcela do Crédito do Trabalhador, sem incidências (natureza 9253).
  { codigo: "078", nome: "Empréstimo consignado", tipo: "DESCONTO", papel: "CONSIGNADO", esocial: "9700", lancamento: "VALOR", incide: "NENHUMA" },
];

/**
 * As naturezas da Tabela 3 do eSocial que integram o valor da hora (17/12/2026):
 * as parcelas salariais habituais que a Súmula 264 do TST manda somar na hora
 * extra — gratificação de função (1201), adicional por tempo de serviço (1206,
 * Súmula 226), gratificação por acordo ou convenção (1210) e as gratificações
 * de natureza permanente (1211). Ficam de fora os prêmios (2501, CLT art. 457,
 * § 2º), as gratificações transitórias e a semestral (Súmula 253). Insalubridade
 * e periculosidade já entram pelo contrato. É o padrão; o escritório muda na rubrica.
 */
export const NATUREZAS_QUE_INTEGRAM_A_HORA: ReadonlySet<string> = new Set(["1201", "1206", "1210", "1211"]);

/** A rubrica da lista padrão, com o que vai no S-1010 (17/12/2026, MEL-1422). */
export type RubricaPadrao = RubricaDoMotor & {
  naturezaEsocial: string | null;
  codIncCP: string | null;
  codIncIRRF: string | null;
  codIncFGTS: string | null;
};

const NA_TABELA = new Map(TABELA_DE_RUBRICAS_DO_ESOCIAL.map((l) => [l[0], l]));
const TIPO_NA_TABELA: Record<1 | 2 | 3 | 4, TipoDaRubrica> = { 1: "PROVENTO", 2: "DESCONTO", 3: "INFORMATIVA", 4: "INFORMATIVA" };

/** As rubricas do motor, com o código, o nome e as incidências do eSocial da equivalente na tabela. */
const DO_MOTOR: RubricaPadrao[] = PADRAO.map(({ incide, entraNaMedia, esocial, ...r }) => {
  const t = esocial ? NA_TABELA.get(esocial) : undefined;
  if (esocial && !t) throw new Error(`Rubrica ${esocial} do papel ${r.papel} fora da tabela do eSocial.`);
  return {
    ...r,
    codigo: t?.[0] ?? r.codigo,
    nome: t?.[1] ?? r.nome,
    incideInss: incide === "TODAS" || incide === "INSS_IRRF" || incide === "INSS_FGTS",
    incideFgts: incide === "TODAS" || incide === "SO_FGTS" || incide === "INSS_FGTS",
    incideIrrf: incide === "TODAS" || incide === "INSS_IRRF" || incide === "SO_IRRF",
    // As variáveis da lista padrão entram nas três médias; o escritório separa depois.
    mediaFerias: entraNaMedia ?? false,
    mediaDecimo: entraNaMedia ?? false,
    mediaRescisao: entraNaMedia ?? false,
    // As do motor calculam o próprio valor; insalubridade e periculosidade já entram na hora pelo contrato.
    integraHora: false,
    naturezaEsocial: t?.[2] ?? null,
    codIncCP: t?.[4] ?? null,
    codIncIRRF: t?.[5] ?? null,
    codIncFGTS: t?.[6] ?? null,
  };
});

/**
 * As incidências que o motor soma na folha do mês, pelo código do eSocial:
 * INSS 11 (base mensal), 13 e 15 (exclusivas do empregador e do segurado) e 21
 * (salário-maternidade); IRRF 11 (remuneração mensal); FGTS 11 (mensal) e 21
 * (aviso prévio indenizado). As do 13º, das férias e da PLR o motor apura à parte.
 */
const INSS_NO_MES = new Set(["11", "13", "15", "21"]);
const FGTS_NO_MES = new Set(["11", "21"]);

const CODIGOS_DO_MOTOR = new Set(DO_MOTOR.map((r) => r.codigo));

/** As outras rubricas da tabela do eSocial: livres, lançadas por valor. */
const LIVRES: RubricaPadrao[] = TABELA_DE_RUBRICAS_DO_ESOCIAL.filter((l) => !CODIGOS_DO_MOTOR.has(l[0])).map(([codigo, nome, natureza, tp, cp, irrf, fgts, repercute]) => {
  const tipo = TIPO_NA_TABELA[tp];
  const provento = tipo === "PROVENTO";
  return {
    codigo,
    nome,
    tipo,
    papel: null,
    lancamento: "VALOR",
    incideInss: INSS_NO_MES.has(cp),
    incideFgts: FGTS_NO_MES.has(fgts),
    incideIrrf: irrf === "11",
    // A repercussão da tabela: a variável que reflete nas férias, no 13º e na rescisão entra na média.
    mediaFerias: provento && repercute.includes("F"),
    mediaDecimo: provento && repercute.includes("D"),
    mediaRescisao: provento && repercute.includes("R"),
    integraHora: provento && NATUREZAS_QUE_INTEGRAM_A_HORA.has(natureza),
    naturezaEsocial: natureza,
    codIncCP: cp,
    codIncIRRF: irrf,
    codIncFGTS: fgts,
  };
});

/**
 * A lista padrão de todas as empresas (17/12/2026, MEL-1422): a tabela de
 * rubricas do eSocial, com as do motor ligadas à equivalente, e os papéis sem
 * equivalente na tabela com o código do Connect.
 */
export const RUBRICAS_PADRAO: readonly RubricaPadrao[] = [...DO_MOTOR, ...LIVRES].sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }));

/** Os códigos da tabela do eSocial: o escritório que já tem um deles já passou para a tabela. */
export const CODIGOS_DA_TABELA: ReadonlySet<string> = new Set(TABELA_DE_RUBRICAS_DO_ESOCIAL.map((l) => l[0]));

/**
 * As rubricas livres da lista padrão antiga do Connect (até 17/12/2026), que a
 * tabela do eSocial substituiu: ao passar para a tabela, as sem uso ficam inativas.
 */
export const LIVRES_DA_LISTA_ANTIGA: readonly { codigo: string; nome: string }[] = [
  { codigo: "009", nome: "Comissões" },
  { codigo: "010", nome: "Gratificação" },
  { codigo: "011", nome: "Prêmio" },
  { codigo: "058", nome: "Desconto diverso" },
];

/** A hora extra de 50% da lista padrão: o modelo da hora extra de percentual fixo. */
const PADRAO_DA_HE: RubricaDoMotor = RUBRICAS_PADRAO.find((r) => r.papel === "HE50")!;

export const PAPEIS: ReadonlySet<string> = new Set(RUBRICAS_PADRAO.map((r) => r.papel).filter((p): p is PapelDaRubrica => p !== null));

/** Papel do motor: os da lista padrão e as horas extras de percentual fixo ("HE_75"). */
export function ehPapel(v: unknown): v is PapelDaRubrica {
  return typeof v === "string" && (PAPEIS.has(v) || percentualDaHoraExtraFixa(v) !== null);
}

/**
 * Se a rubrica pode ser lançada pelo DP (no mês ou como fixa do contrato) e se
 * vai por quantidade (horas ou dias) ou por valor (19/11/2026, funcionalidade-767).
 */
export function regraDeLancamento(r: { papel: string | null; tipo: string; lancamento: string }): { lancavel: boolean; porQuantidade: boolean } {
  const lancavel = r.papel ? ehPapel(r.papel) && PAPEIS_LANCAVEIS.has(r.papel) : r.tipo !== "INFORMATIVA";  return { lancavel, porQuantidade: (r.papel !== null && r.lancamento !== "VALOR") || r.lancamento === "PERCENTUAL" };
}

/**
 * As rubricas do motor que o escritório ainda não tem (pelo papel): a
 * semeadura do primeiro acesso, e a de quando uma rubrica de papel nova entra
 * no código. As livres da lista padrão só entram na primeira vez.
 */
export function rubricasQueFaltam(existentes: readonly { codigo: string; papel: string | null }[]): RubricaPadrao[] {
  const papeis = new Set(existentes.map((r) => r.papel).filter(Boolean));
  const codigos = new Set(existentes.map((r) => r.codigo));
  const primeiraVez = existentes.length === 0;
  return RUBRICAS_PADRAO.filter((r) => {
    if (r.papel === null) return primeiraVez;
    if (papeis.has(r.papel)) return false;
    return !codigos.has(r.codigo) || primeiraVez;
  });
}

/** A unidade do lançamento da rubrica nas telas: horas, dias, % (sobre a base) ou valor (nulo). */
export function unidadeDoLancamento(r: { papel: string | null; tipo: string; lancamento: string }): "horas" | "dias" | "%" | null {
  if (!regraDeLancamento(r).porQuantidade) return null;
  return r.lancamento === "PERCENTUAL" ? "%" : r.lancamento === "DIAS" ? "dias" : "horas";
}
