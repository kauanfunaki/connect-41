// A nota recebida de fornecedor (17/12/2026, FUN-1420): NF-e, NFS-e ou recibo em
// PDF. Substitui os dois robôs que mandavam a nota para o n8n, que pediam três
// leituras à IA e ficavam com a mais completa.
//
// Aqui a leitura pronta vem primeiro (DANFE e DANFSe nacional, sem IA), e a IA
// completa. São conferidos com o papel, e não com outra leitura da IA:
// - o número e o valor têm de aparecer no texto do PDF;
// - o CNPJ tem de fechar o dígito verificador;
// - o fornecedor não pode ser a própria empresa da pasta, que é quem recebe.
//
// Puro: o esquema, o texto do pedido e a conferência da resposta. A chamada está
// em ./lerComIa.ts.

import { lerDocumentoFiscal } from "@/lib/companyTaxId";
import { centavosEmReais, lerReais } from "./dinheiro";
import { mesmaEmpresa, type NfeLida } from "./nfe";
import type { NfseLida } from "./nfse";

export const AGENTE_DA_NOTA_RECEBIDA = "leitor_de_nota_recebida";

export type TipoDaNotaRecebida = "NF-e" | "NFS-e" | "Recibo" | "Outro";

export type NotaRecebida = {
  tipo: TipoDaNotaRecebida;
  numero: string | null;
  serie: string | null;
  fornecedor: string | null;
  /** CNPJ ou CPF, só dígitos, com o dígito verificador conferido. */
  documento: string | null;
  uf: string | null;
  municipio: string | null;
  endereco: string | null;
  /** "05/11/2026". */
  emissao: string | null;
  entrada: string | null;
  /** O bruto, antes de descontos e retenções, em centavos. */
  valorBruto: number | null;
  /** O total da nota, em centavos. */
  valorTotal: number | null;
  aliquotaIss: number | null;
  valorIss: number | null;
  /** A leitura pronta bastou, sem IA. */
  semIa: boolean;
};

export type EmpresaDaPasta = { nome: string; documento: string | null; uf: string | null } | null;

const campo = (descricao: string) => ({ type: "string", description: descricao });
const valor = (descricao: string) => ({ type: ["number", "null"], description: `${descricao} Em reais, com ponto nos centavos. Nulo se o documento não trouxer.` });

export const ESQUEMA_DA_NOTA_RECEBIDA: Record<string, unknown> = {
  type: "object",
  properties: {
    tipo: { type: "string", enum: ["NF-e", "NFS-e", "Recibo", "Outro"], description: "NF-e: nota de produto (DANFE). NFS-e: nota de serviço, inclusive a que cita RPS. Recibo: título de recibo. Outro: o resto" },
    numero: campo("Número da nota ou do recibo, só dígitos. Não é o número do RPS, do lote nem da DPS. Vazio se não houver"),
    serie: campo("Série. Vazio se não houver"),
    fornecedor: campo("Razão social de quem emitiu (emitente, prestador, contratado), exatamente como está. Nunca quem recebeu"),
    documento: campo("CNPJ ou CPF de quem emitiu, só dígitos, do mesmo quadro do nome. Vazio se não houver"),
    uf: campo("UF do endereço de quem emitiu, duas letras. Vazio se não houver"),
    municipio: campo("Município do endereço de quem emitiu. Vazio se não houver"),
    endereco: campo("Logradouro, número, complemento e bairro de quem emitiu. Vazio se não houver"),
    emissao: campo("Data de emissão, AAAA-MM-DD. Vazio se não houver"),
    entrada: campo("Data de entrada, recebimento ou lançamento, AAAA-MM-DD, só se houver um campo próprio. Vazio se não houver"),
    valorBruto: valor("O valor antes de descontos e retenções: na NF-e, o total dos produtos; na NFS-e, o valor dos serviços; no recibo, o bruto."),
    valorTotal: valor("O valor da nota: na NF-e, o valor total da nota; na NFS-e, o líquido, se houver, ou o total da nota; no recibo, o líquido."),
    aliquotaIss: { type: ["number", "null"], description: "Alíquota do ISS em porcentagem (5 para 5%). Nulo se não houver" },
    valorIss: valor("Valor do ISS."),
  },
  required: ["tipo", "numero", "serie", "fornecedor", "documento", "uf", "municipio", "endereco", "emissao", "entrada", "valorBruto", "valorTotal", "aliquotaIss", "valorIss"],
  additionalProperties: false,
};

export function pedidoDaNotaRecebida(empresa: EmpresaDaPasta): string {
  const quemRecebe = empresa
    ? `Quem recebeu a nota é ${empresa.nome}${empresa.documento ? `, CNPJ ou CPF ${empresa.documento}` : ""}: nunca devolva essa empresa como fornecedor.`
    : "Quem recebeu a nota (tomador, destinatário, contratante) nunca é o fornecedor.";
  return [
    "Você lê notas fiscais e recibos brasileiros que uma empresa recebeu de fornecedores e devolve os campos pedidos.",
    "Copie o que está no documento. Não calcule, não arredonde e não invente: campo que não aparece fica vazio ou nulo.",
    quemRecebe,
    "O valor bruto e o total são campos diferentes. Se o documento só tem um valor, use o mesmo nos dois.",
  ].join("\n");
}

const limpo = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const dia = (v: unknown) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(limpo(v));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
};
const centavos = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null);
const semZeros = (n: string) => n.replace(/\D/g, "").replace(/^0+(?=\d)/, "");

/** A resposta da IA, campo a campo. O que não tem forma de dado vira `null`. */
export function lerRespostaDaNota(resposta: unknown): NotaRecebida {
  const r = typeof resposta === "object" && resposta !== null ? (resposta as Record<string, unknown>) : {};
  const uf = limpo(r.uf).toUpperCase();
  const bruto = centavos(r.valorBruto);
  const total = centavos(r.valorTotal);
  const emissao = dia(r.emissao);
  return {
    tipo: (["NF-e", "NFS-e", "Recibo"] as const).find((t) => t === r.tipo) ?? "Outro",
    numero: semZeros(limpo(r.numero)) || null,
    serie: limpo(r.serie) || null,
    fornecedor: limpo(r.fornecedor) || null,
    documento: lerDocumentoFiscal(limpo(r.documento))?.digitos ?? null,
    uf: /^[A-Z]{2}$/.test(uf) ? uf : null,
    municipio: limpo(r.municipio) || null,
    endereco: limpo(r.endereco) || null,
    emissao,
    entrada: dia(r.entrada) ?? emissao,
    valorBruto: bruto ?? total,
    valorTotal: total ?? bruto,
    aliquotaIss: typeof r.aliquotaIss === "number" && r.aliquotaIss >= 0 && r.aliquotaIss <= 100 ? r.aliquotaIss : null,
    valorIss: centavos(r.valorIss),
    semIa: false,
  };
}

/** A nota pela leitura pronta, quando ela basta para o nome: a NF-e pela chave, ou a NFS-e do desenho nacional. */
export function notaDaLeituraPronta(nfe: NfeLida, nfse: NfseLida): NotaRecebida | null {
  const vazia = { serie: null, uf: null, municipio: null, endereco: null, emissao: null, entrada: null, aliquotaIss: null, valorIss: null, semIa: true };
  if (nfe.chave && nfe.numero && nfe.emitente.nome && nfe.valor) {
    const v = lerReais(nfe.valor);
    return { ...vazia, tipo: "NF-e", numero: nfe.numero, serie: String(Number(nfe.chave.slice(22, 25))), fornecedor: nfe.emitente.nome, documento: nfe.emitente.documento, valorBruto: v, valorTotal: v };
  }
  if (nfse.numero && nfse.prestador.nome && nfse.prestador.documento && nfse.valor) {
    const v = lerReais(nfse.valor);
    return { ...vazia, tipo: "NFS-e", numero: nfse.numero, fornecedor: nfse.prestador.nome, documento: nfse.prestador.documento, valorBruto: v, valorTotal: v };
  }
  return null;
}

/**
 * O que a leitura pronta garante vale mais que a IA: o número e o CNPJ do
 * emitente, que na NF-e saem da chave de acesso e na NFS-e do quadro dela.
 */
export function juntarComALeituraPronta(daIa: NotaRecebida, nfe: NfeLida, nfse: NfseLida): NotaRecebida {
  if (nfe.chave) return { ...daIa, tipo: "NF-e", numero: nfe.numero, serie: String(Number(nfe.chave.slice(22, 25))), documento: nfe.emitente.documento };
  if (nfse.numero && nfse.prestador.documento) return { ...daIa, tipo: "NFS-e", numero: nfse.numero, documento: lerDocumentoFiscal(nfse.prestador.documento)?.digitos ?? daIa.documento };
  return daIa;
}

/** O valor aparece no texto do PDF, com ou sem o ponto do milhar? Colado noutro dígito é outro número: "390,00" não está em "1.390,00". */
export function valorNoTexto(valorEmCentavos: number, texto: string): boolean {
  const comPonto = centavosEmReais(valorEmCentavos);
  const formas = [comPonto, comPonto.replace(/\./g, ""), (valorEmCentavos / 100).toFixed(2)].map((f) => f.split(".").join("[.]"));
  return new RegExp(`(?<![\\d.,])(?:${formas.join("|")})(?!\\d)`).test(texto);
}

/** O número da nota aparece inteiro no PDF, com ou sem zeros à esquerda e ponto de milhar. */
function numeroNoTexto(numero: string, texto: string): boolean {
  const semZeros = (t: string) => t.replace(/^0+/, "");
  const numeros = texto.replace(/(\d)\.(?=\d{3}(?!\d))/g, "$1").match(/\d+/g) ?? [];
  return numeros.some((t) => semZeros(t) === semZeros(numero));
}

const iguais = (a: string, b: string) => {
  const limpa = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return limpa(a) === limpa(b);
};

/** Por que a nota não segue; `null` quando está tudo certo. `texto` vazio: PDF escaneado, sem ter com o que conferir. */
export function problemaDaNotaRecebida(n: NotaRecebida, empresa: EmpresaDaPasta, texto: string): string | null {
  const faltas = [!n.numero && "o número", !n.fornecedor && "o fornecedor", n.valorTotal === null && "o valor total"].filter(Boolean);
  if (faltas.length > 0) return `Não achei ${faltas.length > 1 ? `${faltas.slice(0, -1).join(", ")} e ${faltas.at(-1)}` : faltas[0]} na nota.`;
  if (empresa && (mesmaEmpresa(n.documento, empresa.documento?.replace(/\D/g, "") ?? null) || iguais(n.fornecedor!, empresa.nome))) {
    return "O fornecedor lido é a própria empresa da pasta. A regra é das notas que ela recebe: confira se não é uma nota que ela emitiu.";
  }
  if (n.semIa || !texto.trim()) return null;
  if (!numeroNoTexto(n.numero!, texto)) return `O número lido (${n.numero}) não aparece no PDF. Confira a nota.`;
  if (!valorNoTexto(n.valorTotal!, texto)) return `O valor total lido (${centavosEmReais(n.valorTotal!)}) não aparece no PDF. Confira a nota.`;
  return null;
}

/** As partes do nome: "NF 1234" e o fornecedor. */
export function nomeDaNotaRecebida(n: NotaRecebida): string[] {
  const sigla = { "NF-e": "NF", "NFS-e": "NFS", Recibo: "DOC", Outro: "DOC" }[n.tipo];
  return [`${sigla} ${n.numero}`, n.fornecedor ?? ""];
}

/** O CFOP do serviço tomado: dentro do estado da empresa da pasta, 1933; de fora, 2933. A NF-e tem o dela em cada item. */
export function cfopDoServico(n: NotaRecebida, empresa: EmpresaDaPasta): string | null {
  if (n.tipo !== "NFS-e" || !n.uf || !empresa?.uf) return null;
  return n.uf === empresa.uf ? "1933" : "2933";
}
