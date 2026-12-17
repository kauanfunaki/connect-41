// Preço por item de 2027 a 2033 (17/12/2026, FUN-1434): quanto cobrar por um
// produto ou serviço para manter a margem durante a transição da reforma.
//
// A conta parte do preço e do custo de hoje e acha a margem. Depois refaz o
// preço de cada ano com a mesma margem (ou com a que a pessoa quiser), trocando
// os tributos:
//
//   hoje   receita = serviço/produto − ICMS ou ISS − PIS/Cofins (ou o DAS)
//          margem  = (receita − custo) ÷ receita
//   ano    receita = custo do ano ÷ (1 − margem)
//          na nota = (receita + Imposto Seletivo) ÷ (1 − ICMS ou ISS do ano)
//          total   = na nota + CBS + IBS (+ IPI, onde ele continua)
//
// O que a conta assume (a tela diz):
// - CBS e IBS das compras voltam inteiros como crédito (LC 214/2025, art. 47),
//   então não são custo. A folha não gera crédito e também não muda.
// - O PIS e a Cofins que hoje estão dentro do preço das compras, e que a
//   empresa não recupera, saem desse preço em 2027. Do ICMS não recuperado,
//   sai a parte que acaba em cada ano.
// - A base da CBS e do IBS não tem o ICMS nem o ISS até 2032 (art. 12, § 2º, V)
//   e tem o Imposto Seletivo; a do Seletivo não tem nenhum deles (art. 417).
// - A CBS e o IBS não entram na base do ICMS e do ISS. A lei não resolveu isso.
// - IRPJ e CSLL ficam fora.
// - No Simples com tudo no DAS não há crédito nem destaque: o preço só
//   acompanha o custo.
//
// Alíquotas: as do `cronograma.ts` quando o ano tem número oficial. Nos outros
// anos, a referência que a pessoa informa, sempre marcada como estimativa.
//
// Regras puras, sem rede nem banco: a equipe, o portal, a planilha e os testes
// usam a mesma conta.

import { z } from "zod";
import { lerNumeroDigitado } from "../numeroDigitado";
import { REDUCAO_DA_CBS_2027_2028, REFERENCIA_DA_CBS_2027, anoDoCronograma, type FonteDaAliquota } from "./cronograma";

export const ROTA_DOS_PRECOS = "/calculadora-tributaria/precos";
export const ROTA_DOS_PRECOS_NO_PORTAL = "/portal/calculadora-tributaria/precos";
export const ANO_DE_HOJE = 2026;
export const ANOS_DO_PRECO = [2027, 2028, 2029, 2030, 2031, 2032, 2033] as const;
export const MAXIMO_DE_ITENS_DO_PRECO = 200;

/** A premissa do Comitê Gestor para o IBS cheio. É método de projeção, não alíquota fixada. */
export const REFERENCIA_DO_IBS_ESTIMADA = 18.7;
export const FONTE_DO_IBS_ESTIMADO: FonteDaAliquota = {
  norma: "Resolução CGIBS 14/2026",
  data: "29/07/2026",
  url: "https://www.cgibs.gov.br/upload/arquivos/202607/31144942-resoluc-ao-cgibs-n-14-de-29-de-julho-de-2026-proposta-percentual-ibs-cgibs-2027.pdf",
};

/** O que sobra do ICMS e do ISS em cada ano (EC 132/2023, arts. 128 e 129 do ADCT). */
const RESTO_DO_ICMS_ISS: Readonly<Record<number, number>> = { 2029: 0.9, 2030: 0.8, 2031: 0.7, 2032: 0.6, 2033: 0 };
export const restoDoIcmsIss = (ano: number): number => RESTO_DO_ICMS_ISS[ano] ?? 1;

/**
 * A fatia do DAS que é PIS/Cofins e a que é ICMS ou ISS, na 1ª faixa do Anexo I
 * (produto) e do Anexo III (serviço) da LC 123/2006. As outras faixas mudam
 * pouco. Serve para saber quanto do DAS sai quando a CBS e o IBS vão por fora.
 */
export const FATIAS_DO_DAS = {
  produto: { pisCofins: 0.155, icmsIss: 0.34 },
  servico: { pisCofins: 0.156, icmsIss: 0.335 },
} as const;

// ─── O que se grava ─────────────────────────────────────────────────────────

const pct = z.number().finite().min(0).max(100);
const reais = z.number().finite().min(0).max(1e10);

export const REGIMES = ["simples", "presumido", "real"] as const;
export type RegimeDoPreco = (typeof REGIMES)[number];
export const REDUCOES = [0, 30, 60, 100] as const;
export type ReducaoDoItem = (typeof REDUCOES)[number];

const perfilSchema = z.object({
  regime: z.enum(REGIMES),
  /** Simples: CBS e IBS dentro do DAS ou por fora (regime regular, LC 214/2025, art. 41, § 3º). */
  simplesPorFora: z.boolean(),
  dasProduto: pct.max(99),
  dasServico: pct.max(99),
  pisCofins: pct.max(50),
  icms: pct.max(50),
  iss: pct.max(5),
  /** PIS/Cofins que está no preço das compras e a empresa não recupera hoje. */
  comprasPisCofins: pct.max(50),
  /** Quanto os custos sobem por ano. */
  aumentoDosCustos: z.number().finite().min(-50).max(100),
  cbsReferencia: pct,
  ibsReferencia: pct,
});
export type PerfilDoPreco = z.infer<typeof perfilSchema>;

const itemSchema = z.object({
  id: z.string().min(1).max(40),
  nome: z.string().trim().min(1).max(160),
  tipo: z.enum(["produto", "servico"]),
  precoHoje: reais,
  custo: reais,
  /** Parte do custo que é folha de pagamento: não gera crédito. */
  folha: pct,
  /** `null` mantém a margem de hoje. */
  margem: z.number().finite().min(-1000).max(99).nullable(),
  reducao: z.union([z.literal(0), z.literal(30), z.literal(60), z.literal(100)]),
  seletivo: pct,
  ipiHoje: pct,
  ipiDepois: pct,
  /** `null` usa o imposto da empresa. Zero: ICMS-ST ou PIS/Cofins monofásico, já pagos na compra. */
  icmsIss: pct.max(50).nullable(),
  pisCofins: pct.max(50).nullable(),
  /** ICMS que está no custo e a empresa não recupera. */
  comprasIcms: pct.max(50),
});
export type ItemDoPreco = z.infer<typeof itemSchema>;

export const simulacaoSchema = z.object({
  versao: z.literal(1),
  perfil: perfilSchema,
  itens: z.array(itemSchema).max(MAXIMO_DE_ITENS_DO_PRECO),
});
export type SimulacaoDePreco = z.infer<typeof simulacaoSchema>;

// ─── As alíquotas de cada ano ───────────────────────────────────────────────

export type OrigemNoPreco = "oficial" | "estimativa";
export type AliquotasDoPreco = { ano: number; cbs: number; ibs: number; origemCbs: OrigemNoPreco; origemIbs: OrigemNoPreco };

const arredondar = (v: number, casas: number) => Math.round((v + Math.sign(v) * 1e-9) * 10 ** casas) / 10 ** casas;

/** O número oficial do ano, quando existe; senão, a referência informada na proporção da transição. */
export function aliquotasDoPreco(ano: number, perfil: Pick<PerfilDoPreco, "cbsReferencia" | "ibsReferencia">): AliquotasDoPreco {
  const a = anoDoCronograma(ano);
  const ibsOficial = a && a.ibsUf.valor !== null && a.ibsMun.valor !== null ? a.ibsUf.valor + a.ibsMun.valor : null;
  const cbsEstimada = Math.max(0, perfil.cbsReferencia - (ano <= 2028 ? REDUCAO_DA_CBS_2027_2028 : 0));
  return {
    ano,
    cbs: arredondar(a?.cbs.valor ?? cbsEstimada, 4),
    ibs: arredondar(ibsOficial ?? perfil.ibsReferencia * (1 - restoDoIcmsIss(ano)), 4),
    origemCbs: a?.cbs.valor != null ? "oficial" : "estimativa",
    origemIbs: ibsOficial !== null ? "oficial" : "estimativa",
  };
}

// ─── A conta ────────────────────────────────────────────────────────────────

export type PrecoDoAno = {
  ano: number;
  aliquotas: AliquotasDoPreco;
  /** O custo do item no ano, sem os tributos que voltam como crédito. */
  custo: number;
  /** O valor do item na nota, com ICMS ou ISS (ou DAS) e Seletivo dentro, sem CBS, IBS e IPI. */
  naNota: number;
  icmsIss: number;
  seletivo: number;
  cbs: number;
  ibs: number;
  ipi: number;
  total: number;
  /** O que o comprador gasta de fato quando aproveita a CBS e o IBS como crédito. */
  custoParaQuemCredita: number;
  /** CBS e IBS das compras, que a empresa abate do que tem a pagar. */
  credito: number;
  /** total ÷ preço de hoje − 1, em %. */
  variacao: number;
};

export type ResultadoDoItem = {
  /** A margem de hoje, em % da receita sem impostos. */
  margemHoje: number;
  margemUsada: number;
  lucroHoje: number;
  impostosHoje: number;
  anos: PrecoDoAno[];
  /** Por que o preço de 2033 é diferente do de hoje: as três partes somam a diferença. */
  diferenca2033: { reforma: number; custo: number; margem: number; total: number };
};

export type CalculoDoItem = { ok: true; resultado: ResultadoDoItem } | { ok: false; campo: "precoHoje" | "custo" | "margem" | "das"; mensagem: string };

const centavos = (v: number) => arredondar(v, 2);

type Tributos = { icmsIss: number; pisCofins: number; das: number };

function tributosDeHoje(perfil: PerfilDoPreco, item: ItemDoPreco): Tributos {
  if (perfil.regime === "simples") return { icmsIss: 0, pisCofins: 0, das: (item.tipo === "produto" ? perfil.dasProduto : perfil.dasServico) / 100 };
  return {
    icmsIss: (item.icmsIss ?? (item.tipo === "produto" ? perfil.icms : perfil.iss)) / 100,
    pisCofins: (item.pisCofins ?? perfil.pisCofins) / 100,
    das: 0,
  };
}

/** Quanto sobra de cada real da nota de hoje, sem o IPI. O ICMS sai da base do PIS/Cofins (STF, Tema 69); o ISS, não. */
function sobraDeHoje(t: Tributos, tipo: ItemDoPreco["tipo"]): number {
  if (t.das > 0) return 1 - t.das;
  return tipo === "produto" ? (1 - t.icmsIss) * (1 - t.pisCofins) : 1 - t.icmsIss - t.pisCofins;
}

type Exato = Omit<PrecoDoAno, "aliquotas" | "variacao" | "custoParaQuemCredita">;

function exatoDoAno(perfil: PerfilDoPreco, item: ItemDoPreco, t: Tributos, aliquotas: AliquotasDoPreco, margem: number, crescimento: number): Exato {
  const { ano } = aliquotas;
  const resto = restoDoIcmsIss(ano);
  const simples = perfil.regime === "simples";
  const tudoNoDas = simples && !perfil.simplesPorFora;

  const folha = item.custo * (item.folha / 100);
  const compras = item.custo - folha;
  const semImpostoAntigo = tudoNoDas ? 1 : (1 - perfil.comprasPisCofins / 100) * (1 - (item.comprasIcms / 100) * (1 - resto));
  const comprasDoAno = compras * semImpostoAntigo * crescimento;
  const custo = comprasDoAno + folha * crescimento;

  // A fatia de ICMS/ISS e a do resto do DAS dentro do valor da nota.
  const fatias = FATIAS_DO_DAS[item.tipo];
  const icmsIss = simples ? t.das * fatias.icmsIss * resto : t.icmsIss * resto;
  const restoDoDas = !simples ? 0 : tudoNoDas ? t.das - icmsIss : t.das * (1 - fatias.pisCofins - fatias.icmsIss);

  const receita = custo / (1 - margem);
  const seletivo = receita * (item.seletivo / 100);
  const naNota = (receita + seletivo) / (1 - icmsIss - restoDoDas);
  const valorDoIcmsIss = naNota * icmsIss;
  const ipi = naNota * (item.ipiDepois / 100);
  const paga = tudoNoDas ? 0 : 1 - item.reducao / 100;
  const base = naNota - valorDoIcmsIss;
  const cbs = base * (aliquotas.cbs / 100) * paga;
  const ibs = base * (aliquotas.ibs / 100) * paga;
  return {
    ano,
    custo,
    naNota,
    icmsIss: valorDoIcmsIss,
    seletivo,
    cbs,
    ibs,
    ipi,
    total: naNota + cbs + ibs + ipi,
    credito: tudoNoDas ? 0 : comprasDoAno * ((aliquotas.cbs + aliquotas.ibs) / 100),
  };
}

export function calcularPrecoDoItem(perfil: PerfilDoPreco, informado: ItemDoPreco): CalculoDoItem {
  // No Simples o IPI vai no DAS: o que ficou no item de quando o regime era outro não conta.
  const item = perfil.regime === "simples" ? { ...informado, ipiHoje: 0, ipiDepois: 0 } : informado;
  if (item.precoHoje <= 0) return { ok: false, campo: "precoHoje", mensagem: "Informe o preço de hoje, maior que zero." };
  if (item.custo <= 0) return { ok: false, campo: "custo", mensagem: "Informe o custo, maior que zero: é dele que sai a margem." };

  const t = tributosDeHoje(perfil, item);
  if (perfil.regime === "simples" && t.das === 0) {
    return { ok: false, campo: "das", mensagem: `Informe o DAS dos ${item.tipo === "produto" ? "produtos" : "serviços"} em “Impostos da empresa hoje” para ver os preços.` };
  }
  const sobra = sobraDeHoje(t, item.tipo);
  if (sobra <= 0) return { ok: false, campo: "precoHoje", mensagem: "Os impostos de hoje passam do preço. Confira as alíquotas." };

  const semIpi = item.precoHoje / (1 + item.ipiHoje / 100);
  const receitaHoje = semIpi * sobra;
  const margemHoje = (receitaHoje - item.custo) / receitaHoje;
  const margem = item.margem === null ? margemHoje : item.margem / 100;
  if (margem >= 1) return { ok: false, campo: "margem", mensagem: "A margem precisa ser menor que 100%." };

  const crescimento = (ano: number) => (1 + perfil.aumentoDosCustos / 100) ** (ano - ANO_DE_HOJE);
  const anos = ANOS_DO_PRECO.map((ano): PrecoDoAno => {
    const aliquotas = aliquotasDoPreco(ano, perfil);
    const e = exatoDoAno(perfil, item, t, aliquotas, margem, crescimento(ano));
    const naNota = centavos(e.naNota);
    const cbs = centavos(e.cbs);
    const ibs = centavos(e.ibs);
    const ipi = centavos(e.ipi);
    // O total soma as parcelas já em centavos, como na nota.
    const total = centavos(naNota + cbs + ibs + ipi);
    return {
      ano,
      aliquotas,
      custo: centavos(e.custo),
      naNota,
      icmsIss: centavos(e.icmsIss),
      seletivo: centavos(e.seletivo),
      cbs,
      ibs,
      ipi,
      total,
      custoParaQuemCredita: centavos(total - cbs - ibs),
      credito: centavos(e.credito),
      variacao: arredondar((total / item.precoHoje - 1) * 100, 2),
    };
  });

  // As três partes da diferença de 2033, uma de cada vez: a margem escolhida
  // nos impostos de hoje, depois a reforma, depois o aumento do custo.
  const ultimo = anos[anos.length - 1];
  const hojeComAMargem = (item.custo / (1 - margem) / sobra) * (1 + item.ipiHoje / 100);
  const semAumento = exatoDoAno(perfil, item, t, ultimo.aliquotas, margem, 1).total;
  const parteDaMargem = centavos(hojeComAMargem - item.precoHoje);
  const parteDaReforma = centavos(semAumento - hojeComAMargem);
  const total = centavos(ultimo.total - item.precoHoje);

  return {
    ok: true,
    resultado: {
      margemHoje: arredondar(margemHoje * 100, 2),
      margemUsada: arredondar(margem * 100, 2),
      lucroHoje: centavos(receitaHoje - item.custo),
      impostosHoje: centavos(item.precoHoje - receitaHoje),
      anos,
      diferenca2033: { margem: parteDaMargem, reforma: parteDaReforma, custo: centavos(total - parteDaMargem - parteDaReforma), total },
    },
  };
}

// ─── O que a pessoa digita ──────────────────────────────────────────────────

export type PerfilDigitado = {
  regime: RegimeDoPreco;
  simplesPorFora: boolean;
} & Record<"dasProduto" | "dasServico" | "pisCofins" | "icms" | "iss" | "comprasPisCofins" | "aumentoDosCustos" | "cbsReferencia" | "ibsReferencia", string>;

export type ItemDigitadoDoPreco = {
  id: string;
  nome: string;
  tipo: "produto" | "servico";
  reducao: ReducaoDoItem;
} & Record<"precoHoje" | "custo" | "folha" | "margem" | "seletivo" | "ipiHoje" | "ipiDepois" | "icmsIss" | "pisCofins" | "comprasIcms", string>;

/** O PIS/Cofins que cada regime paga na venda e o que fica preso nas compras. */
export const PADRAO_DO_REGIME: Readonly<Record<RegimeDoPreco, { pisCofins: string; comprasPisCofins: string }>> = {
  simples: { pisCofins: "0", comprasPisCofins: "3,65" },
  presumido: { pisCofins: "3,65", comprasPisCofins: "3,65" },
  real: { pisCofins: "9,25", comprasPisCofins: "0" },
};

export function perfilInicial(): PerfilDigitado {
  return {
    regime: "presumido",
    simplesPorFora: false,
    dasProduto: "",
    dasServico: "",
    ...PADRAO_DO_REGIME.presumido,
    icms: "18",
    iss: "5",
    aumentoDosCustos: "0",
    cbsReferencia: noCampo(REFERENCIA_DA_CBS_2027),
    ibsReferencia: noCampo(REFERENCIA_DO_IBS_ESTIMADA),
  };
}

export function itemInicial(id: string, tipo: "produto" | "servico" = "produto"): ItemDigitadoDoPreco {
  return {
    id,
    nome: "",
    tipo,
    precoHoje: "",
    custo: "",
    folha: "20",
    margem: "",
    reducao: 0,
    seletivo: "",
    ipiHoje: "",
    ipiDepois: "",
    icmsIss: "",
    pisCofins: "",
    comprasIcms: "",
  };
}

export function noCampo(v: number | null): string {
  return v === null ? "" : String(v).replace(".", ",");
}

export type ProblemaDoPreco = { item: string | null; campo: string; mensagem: string };
export type Leitura<T> = { ok: true; dados: T } | { ok: false; problemas: ProblemaDoPreco[] };

type Limites = { min: number; max: number; vazio: number | null; dinheiro?: boolean };

function lerCampo(texto: string, rotulo: string, l: Limites): { valor: number | null } | { erro: string } {
  if (texto.trim() === "") return { valor: l.vazio };
  const n = lerNumeroDigitado(texto, l.dinheiro ?? false);
  if (typeof n !== "number") return { erro: `${rotulo}: digite um número.` };
  if (n < l.min || n > l.max) return { erro: `${rotulo}: de ${noCampo(l.min)} a ${noCampo(l.max)}.` };
  return { valor: n };
}

const CAMPOS_DO_PERFIL = {
  dasProduto: ["DAS dos produtos", { min: 0, max: 99, vazio: 0 }],
  dasServico: ["DAS dos serviços", { min: 0, max: 99, vazio: 0 }],
  pisCofins: ["PIS e Cofins", { min: 0, max: 50, vazio: 0 }],
  icms: ["ICMS", { min: 0, max: 50, vazio: 0 }],
  iss: ["ISS", { min: 0, max: 5, vazio: 0 }],
  comprasPisCofins: ["PIS e Cofins nas compras", { min: 0, max: 50, vazio: 0 }],
  aumentoDosCustos: ["Aumento dos custos", { min: -50, max: 100, vazio: 0 }],
  cbsReferencia: ["CBS de referência", { min: 0, max: 100, vazio: REFERENCIA_DA_CBS_2027 }],
  ibsReferencia: ["IBS de referência", { min: 0, max: 100, vazio: REFERENCIA_DO_IBS_ESTIMADA }],
} as const satisfies Record<string, readonly [string, Limites]>;

export function lerPerfil(d: PerfilDigitado): Leitura<PerfilDoPreco> {
  const problemas: ProblemaDoPreco[] = [];
  const numeros = {} as Record<keyof typeof CAMPOS_DO_PERFIL, number>;
  for (const campo of Object.keys(CAMPOS_DO_PERFIL) as (keyof typeof CAMPOS_DO_PERFIL)[]) {
    const [rotulo, limites] = CAMPOS_DO_PERFIL[campo];
    // O campo que o regime não usa não barra a conta: some da tela.
    const usado = d.regime === "simples" ? !["pisCofins", "icms", "iss"].includes(campo) : !["dasProduto", "dasServico"].includes(campo);
    const r = lerCampo(d[campo], rotulo, limites);
    if ("erro" in r) {
      if (usado) problemas.push({ item: null, campo, mensagem: r.erro });
      numeros[campo] = 0;
    } else numeros[campo] = r.valor ?? 0;
  }
  if (problemas.length > 0) return { ok: false, problemas };
  return { ok: true, dados: { regime: d.regime, simplesPorFora: d.regime === "simples" && d.simplesPorFora, ...numeros } };
}

const CAMPOS_DO_ITEM = {
  precoHoje: ["Preço de hoje", { min: 0, max: 1e10, vazio: 0, dinheiro: true }],
  custo: ["Custo", { min: 0, max: 1e10, vazio: 0, dinheiro: true }],
  folha: ["Folha no custo", { min: 0, max: 100, vazio: 20 }],
  margem: ["Margem desejada", { min: -1000, max: 99, vazio: null }],
  seletivo: ["Imposto Seletivo", { min: 0, max: 100, vazio: 0 }],
  ipiHoje: ["IPI de hoje", { min: 0, max: 100, vazio: 0 }],
  ipiDepois: ["IPI depois de 2027", { min: 0, max: 100, vazio: 0 }],
  icmsIss: ["ICMS ou ISS do item", { min: 0, max: 50, vazio: null }],
  pisCofins: ["PIS e Cofins do item", { min: 0, max: 50, vazio: null }],
  comprasIcms: ["ICMS nas compras", { min: 0, max: 50, vazio: 0 }],
} as const satisfies Record<string, readonly [string, Limites]>;

export function lerItem(d: ItemDigitadoDoPreco): Leitura<ItemDoPreco> {
  const problemas: ProblemaDoPreco[] = [];
  const anotar = (campo: string, mensagem: string) => problemas.push({ item: d.id, campo, mensagem });
  const nome = d.nome.trim();
  if (!nome) anotar("nome", "Dê um nome ao item.");
  else if (nome.length > 160) anotar("nome", "O nome vai até 160 letras.");
  const numeros = {} as Record<keyof typeof CAMPOS_DO_ITEM, number | null>;
  for (const campo of Object.keys(CAMPOS_DO_ITEM) as (keyof typeof CAMPOS_DO_ITEM)[]) {
    const [rotulo, limites] = CAMPOS_DO_ITEM[campo];
    const r = lerCampo(d[campo], rotulo, limites);
    if ("erro" in r) anotar(campo, r.erro);
    else numeros[campo] = r.valor;
  }
  if (problemas.length === 0) {
    if (!numeros.precoHoje) anotar("precoHoje", "Informe o preço de hoje, maior que zero.");
    if (!numeros.custo) anotar("custo", "Informe o custo, maior que zero: é dele que sai a margem.");
    if (d.tipo === "servico" && (numeros.icmsIss ?? 0) > 5) anotar("icmsIss", "O ISS vai até 5%.");
  }
  if (problemas.length > 0) return { ok: false, problemas };
  const dados = itemSchema.safeParse({ id: d.id, nome, tipo: d.tipo, reducao: d.reducao, ...numeros });
  if (!dados.success) return { ok: false, problemas: [{ item: d.id, campo: "nome", mensagem: "Confira os dados do item." }] };
  return { ok: true, dados: dados.data };
}

export function perfilParaDigitar(p: PerfilDoPreco): PerfilDigitado {
  return {
    regime: p.regime,
    simplesPorFora: p.simplesPorFora,
    dasProduto: noCampo(p.dasProduto),
    dasServico: noCampo(p.dasServico),
    pisCofins: noCampo(p.pisCofins),
    icms: noCampo(p.icms),
    iss: noCampo(p.iss),
    comprasPisCofins: noCampo(p.comprasPisCofins),
    aumentoDosCustos: noCampo(p.aumentoDosCustos),
    cbsReferencia: noCampo(p.cbsReferencia),
    ibsReferencia: noCampo(p.ibsReferencia),
  };
}

const DUAS_CASAS = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const doisDecimais = (v: number) => DUAS_CASAS.format(v);
const semZero = (v: number) => (v === 0 ? "" : noCampo(v));

export function itemParaDigitar(i: ItemDoPreco): ItemDigitadoDoPreco {
  return {
    id: i.id,
    nome: i.nome,
    tipo: i.tipo,
    precoHoje: doisDecimais(i.precoHoje),
    custo: doisDecimais(i.custo),
    folha: noCampo(i.folha),
    margem: noCampo(i.margem),
    reducao: i.reducao,
    seletivo: semZero(i.seletivo),
    ipiHoje: semZero(i.ipiHoje),
    ipiDepois: semZero(i.ipiDepois),
    icmsIss: noCampo(i.icmsIss),
    pisCofins: noCampo(i.pisCofins),
    comprasIcms: semZero(i.comprasIcms),
  };
}

export const ROTULO_DO_REGIME: Readonly<Record<RegimeDoPreco, string>> = {
  simples: "Simples Nacional",
  presumido: "Lucro Presumido",
  real: "Lucro Real",
};
