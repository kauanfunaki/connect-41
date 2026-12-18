import { z } from "zod";

// Decimal fixo. Valores persistidos e transportados como texto; nenhuma conta fiscal usa float.
export function unidades(valor: string, casas = 2): bigint {
  if (!/^-?\d+(\.\d+)?$/.test(valor)) throw new Error(`Número decimal inválido: ${valor}`);
  const negativo = valor.startsWith("-");
  const [inteiro, fracao = ""] = valor.replace(/^-/, "").split(".");
  const n = BigInt(inteiro) * BigInt(10) ** BigInt(casas) + BigInt((fracao + "0".repeat(casas)).slice(0, casas) || "0") + (Number(fracao[casas] ?? "0") >= 5 ? BigInt(1) : BigInt(0));
  return negativo ? -n : n;
}
export function decimal(n: bigint, casas = 2): string {
  const a = n < BigInt(0) ? -n : n;
  const d = BigInt(10) ** BigInt(casas);
  return `${n < BigInt(0) ? "-" : ""}${a / d}.${String(a % d).padStart(casas, "0")}`;
}
export const somar = (valores: readonly string[]) => decimal(valores.reduce((s, v) => s + unidades(v), BigInt(0)));
export function reaisExatos(valor: string | null): string {
  if (valor === null) return "Não levantado";
  const [inteiro, fracao] = decimal(unidades(valor)).split(".");
  return `${inteiro.startsWith("-") ? "-" : ""}R$ ${inteiro.replace(/^-/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${fracao}`;
}
export function percentual(base: string, aliquota: string): string {
  const n = unidades(base) * unidades(aliquota, 4);
  return decimal((n + (n < BigInt(0) ? -BigInt(500000) : BigInt(500000))) / BigInt(1000000));
}
export const dinheiroSchema = z.string().regex(/^\d{1,14}(\.\d{1,2})?$/, "Informe um valor decimal positivo (ex.: 1234.56).");
export const periodoSchema = z.string().regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/);
export const obrigacaoSchema = z.enum(["icms_ipi", "contribuicoes"]);
export type Obrigacao = z.infer<typeof obrigacaoSchema>;
export const tributoSchema = z.object({ cst: z.string().regex(/^\d{0,3}$/).default(""), base: dinheiroSchema.nullable(), aliquota: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/).nullable(), valor: dinheiroSchema.nullable() });
export const tributacaoSchema = z.object({ icms: tributoSchema.optional(), ipi: tributoSchema.optional(), pis: tributoSchema.optional(), cofins: tributoSchema.optional() }).refine(v => Object.keys(v).length > 0, "Informe os tributos a decidir.");
export const itemSchema = z.object({
  ordem: z.number().int().positive(), codigo: z.string().max(120), descricao: z.string().max(500), ncm: z.string().max(8).default(""),
  cfop: z.string().regex(/^\d{4}$/).nullable(), tipoItem: z.string().default("99"), quantidade: z.string().default("1"),
  valor: dinheiroSchema, icms: tributoSchema, ipi: tributoSchema, pis: tributoSchema, cofins: tributoSchema,
});
export type ItemFiscal = z.infer<typeof itemSchema>;
export const documentoSchema = z.object({
  identidade: z.string().max(160), tipo: z.enum(["NFE", "NFCE", "CTE", "NFSE"]), numero: z.string(), serie: z.string().default(""),
  emitente: z.string(), destinatario: z.string(), nomeEmitente: z.string(), nomeDestinatario: z.string().default(""),
  emitidoEm: z.string(), competencia: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), valor: dinheiroSchema,
  cancelado: z.boolean().default(false), fonte: z.enum(["xml", "txt"]), completo: z.boolean(), itens: z.array(itemSchema),
  referencias: z.record(z.string(), z.string()).default({}),
  // A finalidade da NF-e e as notas de crédito/débito da reforma (19/11/2026, ver
  // src/lib/fiscal/finalidade.ts). `finalidadeNfe` e não `finalidade`, para não
  // confundir com a `finalidade` do pacote. Com default: documento gravado antes
  // (e o do TXT, que não traz) vale como normal, sem ajuste nem referenciadas.
  finalidadeNfe: z.enum(["1", "2", "3", "4", "5", "6"]).default("1"),
  /** Motivo da nota 5 (`tpNFCredito`) ou 6 (`tpNFDebito`); vazio nas outras. */
  tipoAjuste: z.string().regex(/^(\d{2})?$/).default(""),
  /** Chaves das notas referenciadas (`NFref/refNFe`). */
  referenciadas: z.array(z.string().regex(/^\d{44}$/)).default([]),
  /** Totais de IBS e CBS (`total/IBSCBSTot`); `null` quando a nota não tem o grupo. */
  valorIbs: dinheiroSchema.nullable().default(null),
  valorCbs: dinheiroSchema.nullable().default(null),
});
export type DocumentoFiscal = z.infer<typeof documentoSchema>;
/**
 * Nota de crédito ou de débito (finNFe 5/6): ajusta só IBS/CBS de uma nota
 * anterior e fica fora do faturamento, dos produtos e da apuração de
 * ICMS/IPI/PIS/COFINS — vai à parte em `ajustesIbsCbs`. Ver src/lib/fiscal/finalidade.ts.
 */
export const ajustaSoIbsCbs = (d: Pick<DocumentoFiscal, "finalidadeNfe">) => d.finalidadeNfe === "5" || d.finalidadeNfe === "6";
/**
 * O sentido do documento na escrituração de uma empresa (06/11/2026). Emitido
 * por outro é entrada. Emitido pela própria empresa é saída, menos a nota de
 * entrada de emissão própria (`tpNF` 0: compra de produtor rural, importação,
 * devolução de quem não emite): o CFOP dela é de entrada (1, 2 ou 3), e a
 * SEFAZ recusa NF-e em que o CFOP contradiz o `tpNF`. Sem CFOP (NFS-e) ou com
 * CFOP misturado, fica a regra de quem emitiu. Antes, toda nota da própria
 * empresa virava saída — achado no teste com o motor (sped_generator#59).
 */
export function sentidoNaEmpresa(documento: { emitente: string; itens: { cfop: string | null }[] }, cnpjEmpresa: string): "entrada" | "saida" {
  if (documento.emitente !== cnpjEmpresa) return "entrada";
  const cfops = documento.itens.map(i => i.cfop).filter((c): c is string => !!c);
  return cfops.length > 0 && cfops.every(c => /^[123]/.test(c)) ? "entrada" : "saida";
}
export const perfilSchema = z.object({
  uf: z.string().regex(/^[A-Z]{2}$/), regime: z.enum(["simples", "presumido", "real"]),
  obrigacoes: z.array(obrigacaoSchema).min(1), inscricaoEstadual: z.string().max(30).default(""),
  // O cadastro do arquivo (0000, 0005, 0100 e E116), 06/11/2026: o motor gera só
  // pelo pacote. Opcionais: sem eles o motor recusa e diz o que falta.
  codigoMunicipio: z.string().regex(/^(\d{7})?$/, "Código do município (IBGE): 7 dígitos.").default(""),
  indPerfil: z.enum(["", "A", "B", "C"]).default(""),
  indAtiv: z.enum(["", "0", "1"]).default(""),
  contadorNome: z.string().max(100).default(""),
  contadorCpf: z.string().regex(/^(\d{11})?$/, "CPF do contador: 11 dígitos.").default(""),
  contadorCrc: z.string().max(20).default(""),
  icmsCodReceita: z.string().max(10).default(""),
  icmsDiaVencimento: z.string().regex(/^((0?[1-9])|([12]\d)|(3[01]))?$/, "Dia do vencimento do ICMS: de 1 a 31.").default(""),
  codCta: z.string().max(60).default(""),
  codInf: z.string().max(60).default(""),
});
export type PerfilFiscal = z.infer<typeof perfilSchema>;
// O que vem do cadastro da empresa (UF, IE, regime e os dados do arquivo) não é
// pedido de novo no SPED. O perfil guardado aqui tem as obrigações e o que o
// cadastro não tem (código de receita e vencimento do ICMS). Perfis antigos com
// os outros campos ainda servem de reserva quando o cadastro está vazio.
export const perfilGuardadoSchema = perfilSchema.partial().extend({ obrigacoes: z.array(obrigacaoSchema).default([]) });
export const obrigacoesDoPerfilSchema = perfilSchema.pick({ icmsCodReceita: true, icmsDiaVencimento: true }).extend({ obrigacoes: z.array(obrigacaoSchema).min(1) });
export type CadastroFiscal = {
  stateCode: string | null; stateRegistration: string | null; taxRegimeKind: string | null;
  codMunicipioIbge?: string | null; spedIndPerfil?: string | null; spedIndAtividade?: string | null;
  contabilistaNome?: string | null; contabilistaCpf?: string | null; contabilistaCrc?: string | null;
  spedContaContabilPadrao?: string | null; spedCodObservacaoPadrao?: string | null;
};
const REGIME_DO_CADASTRO: Record<string, PerfilFiscal["regime"]> = { SIMPLES_NACIONAL: "simples", MEI: "simples", LUCRO_PRESUMIDO: "presumido", LUCRO_REAL: "real" };
const so = <T extends string>(v: string | null | undefined, validos: readonly T[]) => (validos as readonly string[]).includes(v ?? "") ? v as T : undefined;
export type ContabilistaDoCadastro = Pick<CadastroFiscal, "contabilistaNome" | "contabilistaCpf" | "contabilistaCrc">;
/**
 * O contabilista do arquivo (0100) vem inteiro de uma fonte só — nunca o nome
 * de um com o CRC de outro: o da empresa; senão o do perfil antigo; senão o
 * padrão do escritório, que só vem preenchido em empresa nova e por isso
 * precisa valer para as que já existiam.
 */
function contabilistaDoArquivo(cadastro: CadastroFiscal, guardado: z.infer<typeof perfilGuardadoSchema>, padrao: ContabilistaDoCadastro | null) {
  const tem = (c: ContabilistaDoCadastro | null) => !!(c?.contabilistaNome?.trim() || c?.contabilistaCpf?.trim() || c?.contabilistaCrc?.trim());
  const doGuardado = { contabilistaNome: guardado.contadorNome, contabilistaCpf: guardado.contadorCpf, contabilistaCrc: guardado.contadorCrc };
  const fonte = tem(cadastro) ? cadastro : tem(doGuardado) ? doGuardado : padrao;
  const cpf = fonte?.contabilistaCpf?.replace(/\D/g, "") ?? "";
  return { contadorNome: fonte?.contabilistaNome?.trim() ?? "", contadorCpf: /^\d{11}$/.test(cpf) ? cpf : "", contadorCrc: fonte?.contabilistaCrc?.trim() ?? "" };
}
/** Junta o cadastro da empresa com o perfil guardado no SPED. `faltando` diz o que completar no cadastro. */
export function perfilDaEmpresa(cadastro: CadastroFiscal, guardado: z.infer<typeof perfilGuardadoSchema> = { obrigacoes: [] }, contabilistaPadrao: ContabilistaDoCadastro | null = null) {
  const uf = cadastro.stateCode?.trim().toUpperCase() ?? "";
  const regime = cadastro.taxRegimeKind ? REGIME_DO_CADASTRO[cadastro.taxRegimeKind] ?? null : null;
  const faltando: string[] = [];
  if (!/^[A-Z]{2}$/.test(uf)) faltando.push("UF");
  if (!regime) faltando.push(cadastro.taxRegimeKind ? "regime compatível com o SPED (simples, presumido ou real)" : "regime tributário");
  const ibge = cadastro.codMunicipioIbge?.replace(/\D/g, "") ?? "";
  return {
    uf, regime, inscricaoEstadual: (cadastro.stateRegistration ?? "").slice(0, 30), obrigacoes: guardado.obrigacoes,
    codigoMunicipio: /^\d{7}$/.test(ibge) ? ibge : guardado.codigoMunicipio ?? "",
    indPerfil: so(cadastro.spedIndPerfil, ["A", "B", "C"] as const) ?? guardado.indPerfil ?? "",
    indAtiv: so(cadastro.spedIndAtividade, ["0", "1"] as const) ?? guardado.indAtiv ?? "",
    ...contabilistaDoArquivo(cadastro, guardado, contabilistaPadrao),
    codCta: cadastro.spedContaContabilPadrao?.trim() || guardado.codCta || "",
    codInf: cadastro.spedCodObservacaoPadrao?.trim() || guardado.codInf || "",
    icmsCodReceita: guardado.icmsCodReceita ?? "", icmsDiaVencimento: guardado.icmsDiaVencimento ?? "",
    faltando,
  };
}

export const categoriaDoApoioSchema = z.enum(["rpa", "recibo", "recibo_motorista", "contrato_motorista", "contrato_locacao", "contrato_locacao_imovel", "fatura"]);
export const apoioSchema = z.object({
  identidade: z.string().min(1).max(160), competencia: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  categoria: categoriaDoApoioSchema,
  documento: z.string().regex(/^(\d{11}|\d{14})$/), nome: z.string().min(1).max(180),
  dataPagamento: z.iso.date().nullable(), bruto: dinheiroSchema, liquido: dinheiroSchema,
  credito: z.enum(["", "S", "N"]).default(""), natureza: z.string().max(8).default(""),
  decisao: z.enum(["pendente", "aceito", "rejeitado"]).default("pendente"), motivo: z.string().max(500).default(""),
  contratoInformado: z.boolean().default(false), anexoId: z.string().uuid().nullable().default(null),
}).refine(a => unidades(a.liquido) <= unidades(a.bruto), "O líquido não pode superar o bruto.");
export type ApoioFiscal = z.infer<typeof apoioSchema>;
export type CategoriaDoApoio = ApoioFiscal["categoria"];
/** O nome de cada categoria de documento sem nota, na ordem do formulário e da faixa de Contratos e recibos. */
export const CATEGORIAS_DO_APOIO: Record<CategoriaDoApoio, string> = { rpa: "RPA", recibo: "Recibo", recibo_motorista: "Recibo de motorista", contrato_motorista: "Contrato de motorista", contrato_locacao: "Contrato de locação", contrato_locacao_imovel: "Aluguel de imóvel", fatura: "Fatura" };
// `tipoItemDecidido` (17/12/2026): o "99" escolhido pelo fiscal e o "99" padrão de
// quem só decidiu o CFOP eram iguais no pacote, e o motor descartava os dois. Opcional:
// decisão gravada antes não tem o campo e segue como antes (o "99" não vale como decisão).
export const classificacaoSchema = z.object({ tipoItem: z.string().regex(/^\d{2}$/), definicao: z.string().regex(/^\d{3}$/).nullable(), creditoPisCofins: z.enum(["", "S", "N"]), observacao: z.string().max(500), tipoItemDecidido: z.boolean().optional() });
export type Classificacao = z.infer<typeof classificacaoSchema>;
export const ajusteSchema = z.object({
  id: z.string().uuid(), companyId: z.string(), competencia: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), obrigacao: obrigacaoSchema,
  tributo: z.enum(["icms", "ipi", "pis", "cofins"]), codigo: z.string().min(1).max(10), descricao: z.string().min(5).max(255),
  natureza: z.enum(["debito", "credito", "estorno_credito", "estorno_debito", "deducao", "debito_especial"]), valor: dinheiroSchema,
  camposEstaduais: z.record(z.string(), z.string()).default({}),
}).refine(a => a.obrigacao === "contribuicoes" ? ["pis", "cofins"].includes(a.tributo) : ["icms", "ipi"].includes(a.tributo), "Tributo incompatível com a obrigação.");
export type AjusteFiscal = z.infer<typeof ajusteSchema>;
export const parametrosSchema = z.object({
  saldoIcms: dinheiroSchema.nullable().default(null), saldoIpi: dinheiroSchema.nullable().default(null), saldoPis: dinheiroSchema.nullable().default(null), saldoCofins: dinheiroSchema.nullable().default(null),
  receitaBruta: dinheiroSchema.nullable().default(null), receitaNaoCumulativa: dinheiroSchema.nullable().default(null), receitaCumulativa: dinheiroSchema.nullable().default(null),
  aliquotaApoioPis: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/).nullable().default(null),
  aliquotaApoioCofins: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/).nullable().default(null),
  aliquotaMotoristaPis: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/).nullable().default(null),
  aliquotaMotoristaCofins: z.string().regex(/^\d{1,3}(\.\d{1,4})?$/).nullable().default(null),
  semMovimento: z.boolean().default(false),
});
export type ParametrosFiscais = z.infer<typeof parametrosSchema>;
export type DecisaoFiscal = { chave: string; tipo: string; dados: Record<string, unknown>; autor: string; em: string };
export type DocumentoEscriturado = DocumentoFiscal & { id: string; companyId: string; cnpjEmpresa: string; sentido: "entrada" | "saida"; nomeArquivo: string };
export type ApoioEscriturado = ApoioFiscal & { id: string; companyId: string; autor: string; em: string };
export type ContextoLocal = { tenantId: string; companyId: string; cnpj: string; raiz: string; competencia: string; consolidado: boolean; revisao: number };
export type ProdutoFiscal = { chave: string; fornecedor: string; codigo: string; descricao: string; ncm: string; tipoItem: string; cfop: string | null; valor: string; icms: string; decidido: boolean; simples: boolean; ocorrencias: number; meses: Record<string, string>; documentos: string[]; classificacao: Classificacao | null; creditoDecidido: string | null };
export const chaveProduto = (fornecedor: string, codigo: string) => `${fornecedor}|${codigo}`;
export const chaveCredito = (cnpj: string, mes: string, produto: string) => `${cnpj}|${mes}|${produto}`;
/**
 * A chave como o banco do gerador compara (`db.chave_produto`/`PorProduto`, colação
 * `utf8mb4_0900_ai_ci`): sem acento e sem caixa. O mesmo fornecedor manda "Bom" numa nota
 * e "BOM" na outra; procurar a decisão pela chave exata deixava a segunda sem decisão.
 * Só para PROCURAR: a chave gravada continua a de sempre.
 */
export const chaveComoBanco = (chave: string) => chave.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
export function mesAnterior(mes: string): string { const [a, m] = mes.split("-").map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`; }
export function mesesDoPeriodo(periodo: string): string[] { return periodo.length === 7 ? [periodo] : Array.from({ length: 12 }, (_, i) => `${periodo}-${String(i + 1).padStart(2, "0")}`); }
/** Mesmo rateio do roteador Python: ICMS como peso, empate quando todos são zero, resíduo no último mês. */
export function ratearCredito(total: string, pesos: Record<string, string>): Record<string, string> {
  const meses = Object.keys(pesos).sort();
  if (!meses.length) throw new Error("Não há competências para ratear.");
  const soma = meses.reduce((s, m) => s + unidades(pesos[m]), BigInt(0));
  const denominador = soma || BigInt(meses.length);
  let restante = unidades(total);
  return Object.fromEntries(meses.map((m, i) => {
    const peso = soma ? unidades(pesos[m]) : BigInt(1);
    const calculada = (unidades(total) * peso + denominador / BigInt(2)) / denominador;
    const parcela = i === meses.length - 1 || calculada > restante ? restante : calculada;
    restante -= parcela;
    return [m, decimal(parcela)];
  }));
}
