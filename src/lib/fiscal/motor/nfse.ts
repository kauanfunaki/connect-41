// A tela NFS-e do Fiscal (04/12/2026, MIG-1056 fase 3, desenho B). Puro.
//
// Duas fontes, cada uma no que tem:
// - o motor (`GET /nfse/resumo`, API-CONNECT §11.1.6): a faixa de números e a
//   aba Por competência, já sem as canceladas, como no SPED Generator;
// - o acervo do Connect (`FiscalDocument` do tipo NFS-e): as abas Retenções e
//   Notas. A API do motor não expõe as retenções nem a lista de notas.
//
// As retenções do acervo são as que o Connect leu do XML na entrada
// (`retentionsByTax`). A NFS-e que veio do índice do SPED não traz o XML para
// o Connect: a retenção dela não é zero, é "não lida", e fica contada à parte —
// a mesma regra do SPED Generator para a nota sem XML.

import type { ResumoNfse, ResumoNfseItem } from "@/lib/sped/telasDoMotor";
import { retencoesEmCentavos } from "@/lib/fiscal/reinf/apuracao";

// A NFS-e é uma aba de Documentos desde 06/12/2026 (MEL-1132, decisão 2 A): a
// tela é /documentos-fiscais?aba=nfse, e a seção dela (Por competência,
// Retenções, Notas) vai em `secao`, porque o `aba` é a aba de Documentos. A
// planilha das retenções continua na rota de antes.
export const CAMINHO_DA_NFSE = "/documentos-fiscais";
export const PARAMETRO_DA_SECAO_DA_NFSE = "secao";
export const PLANILHA_DAS_RETENCOES = "/sped-fiscal/nfse/retencoes";

export const ABAS_DA_NFSE = [
  { chave: "competencias", rotulo: "Por competência" },
  { chave: "retencoes", rotulo: "Retenções" },
  { chave: "notas", rotulo: "Notas" },
] as const;
export type AbaDaNfse = (typeof ABAS_DA_NFSE)[number]["chave"];

export function abaDaNfse(pedida: string | undefined): AbaDaNfse {
  return ABAS_DA_NFSE.find((a) => a.chave === pedida)?.chave ?? "competencias";
}

export const SENTIDOS_DA_NFSE = ["entrada", "saida", "indefinido"] as const;
export type SentidoDaNfse = (typeof SENTIDOS_DA_NFSE)[number];
export const ROTULO_DO_SENTIDO: Record<SentidoDaNfse, string> = { entrada: "Entrada", saida: "Saída", indefinido: "Indefinido" };

const digitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

/**
 * O sentido da nota para a raiz, como o SPED Generator decide com os CNPJs
 * "nossos": o prestador da raiz é saída; senão, o tomador da raiz é entrada;
 * nenhum dos dois é indefinido.
 */
export function sentidoDaNota(raiz: string, prestador: string, tomador: string | null): SentidoDaNfse {
  if (digitos(prestador).startsWith(raiz)) return "saida";
  if (digitos(tomador).startsWith(raiz)) return "entrada";
  return "indefinido";
}

/** "1234.56" do motor em centavos; `null` (não levantado) continua `null`. */
export function centavosDoMotor(valor: string | null | undefined): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

const somaOuNulo = (valores: (number | null)[]) => (valores.some((v) => v === null) ? null : valores.reduce<number>((s, v) => s + (v ?? 0), 0));

export type FaixaDaNfse = { catalogadas: number | null; competencias: number | null; semXml: number | null; canceladas: number | null };

/**
 * Os quatro números do alto. Os totais vêm do motor; sem eles, a soma das
 * linhas. As canceladas só quando o motor as conta (o `canceladas` de cada
 * linha): sem o campo, "—", nunca zero.
 */
export function faixaDaNfse(r: ResumoNfse): FaixaDaNfse {
  const itens = r.itens;
  const canceladas = itens.map((i) => i.canceladas);
  return {
    catalogadas: r.totais?.quantidade ?? (itens.length ? itens.reduce((s, i) => s + i.quantidade, 0) : 0),
    competencias: r.totais?.competencias ?? new Set(itens.map((i) => i.competencia)).size,
    semXml: r.totais?.sem_xml ?? itens.reduce((s, i) => s + i.sem_xml, 0),
    canceladas: itens.length === 0 ? 0 : canceladas.every((c) => c === null) ? null : canceladas.reduce<number>((s, c) => s + (c ?? 0), 0),
  };
}

export type LinhaPorCompetencia = {
  competencia: string;
  entrada: { notas: number; centavos: number | null };
  saida: { notas: number; centavos: number | null };
  indefinidas: number;
  semXml: number;
};

/** Uma linha por competência, da mais recente: entrada e saída lado a lado, as indefinidas e as sem XML. */
export function linhasPorCompetencia(itens: readonly ResumoNfseItem[]): LinhaPorCompetencia[] {
  const porMes = new Map<string, ResumoNfseItem[]>();
  for (const i of itens) porMes.set(i.competencia, [...(porMes.get(i.competencia) ?? []), i]);
  const lado = (lista: ResumoNfseItem[]) => ({ notas: lista.reduce((s, i) => s + i.quantidade, 0), centavos: lista.length ? somaOuNulo(lista.map((i) => centavosDoMotor(i.valor))) : 0 });
  return [...porMes].sort(([a], [b]) => b.localeCompare(a)).map(([competencia, lista]) => ({
    competencia,
    entrada: lado(lista.filter((i) => i.sentido === "entrada")),
    saida: lado(lista.filter((i) => i.sentido === "saida")),
    indefinidas: lista.filter((i) => i.sentido !== "entrada" && i.sentido !== "saida").reduce((s, i) => s + i.quantidade, 0),
    semXml: lista.reduce((s, i) => s + i.sem_xml, 0),
  }));
}

// ─── Retenções ──────────────────────────────────────────────────────────────

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
export const MAXIMO_DE_MESES = 12;

export function mesesEntre(de: string, ate: string): number {
  return (Number(ate.slice(0, 4)) - Number(de.slice(0, 4))) * 12 + Number(ate.slice(5, 7)) - Number(de.slice(5, 7)) + 1;
}

export type PeriodoDasRetencoes = { de: string; ate: string; erro: string | null };

/**
 * O período da aba Retenções: De e Até da URL; sem eles, de janeiro até a
 * competência do filtro. No máximo doze meses por pedido, como no SPED
 * Generator: o período maior não é lido, e a tela diz por quê.
 */
export function periodoDasRetencoes(de: string | undefined, ate: string | undefined, competencia: string): PeriodoDasRetencoes {
  const fim = ate && MES.test(ate) ? ate : competencia;
  const inicio = de && MES.test(de) ? de : `${fim.slice(0, 4)}-01`; // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos — regex sem quantificador aninhado, sem retrocesso exponencial (MEL-1032)
  if (inicio > fim) return { de: inicio, ate: fim, erro: "O mês de início vem depois do mês final." };
  if (mesesEntre(inicio, fim) > MAXIMO_DE_MESES) return { de: inicio, ate: fim, erro: `Escolha um período de no máximo ${MAXIMO_DE_MESES} meses.` };
  return { de: inicio, ate: fim, erro: null };
}

export type NotaParaRetencao = {
  competencia: string;
  prestador: string;
  tomador: string | null;
  /** O `retentionsByTax` como foi guardado. */
  retencoes: unknown;
  origem: "SPED" | "UPLOAD" | "OMIE";
  cancelada: boolean;
};

export type LinhaDeRetencao = {
  competencia: string;
  sentido: SentidoDaNfse;
  notas: number;
  comRetencao: number;
  /** A retenção não foi lida pelo Connect (nota do índice do SPED, ou o guardado ilegível): não é zero. */
  naoLidas: number;
  canceladas: number;
  /** Em centavos. CSRF é PIS, COFINS e CSLL juntos. */
  csrf: number;
  irrf: number;
  inss: number;
  iss: number;
  total: number;
};

/**
 * As retenções por competência e sentido. A cancelada não entra em nada (a
 * retenção dela não foi feita) e fica contada à parte. Sem `retentionsByTax`,
 * a nota que o Connect leu do XML (enviada pela tela) não reteve; as outras
 * não foram lidas.
 */
export function retencoesPorCompetencia(raiz: string, notas: readonly NotaParaRetencao[]): LinhaDeRetencao[] {
  const grupos = new Map<string, LinhaDeRetencao>();
  for (const n of notas) {
    const sentido = sentidoDaNota(raiz, n.prestador, n.tomador);
    const chave = `${n.competencia}|${sentido}`;
    const g = grupos.get(chave) ?? { competencia: n.competencia, sentido, notas: 0, comRetencao: 0, naoLidas: 0, canceladas: 0, csrf: 0, irrf: 0, inss: 0, iss: 0, total: 0 };
    grupos.set(chave, g);
    if (n.cancelada) { g.canceladas += 1; continue; }
    g.notas += 1;
    if (n.retencoes === null || n.retencoes === undefined) {
      if (n.origem !== "UPLOAD") g.naoLidas += 1;
      continue;
    }
    const r = retencoesEmCentavos(n.retencoes);
    if (r === null) { g.naoLidas += 1; continue; }
    const csrf = (r.PIS ?? 0) + (r.COFINS ?? 0) + (r.CSLL ?? 0);
    const total = csrf + (r.IRRF ?? 0) + (r.INSS ?? 0) + (r.ISS ?? 0);
    if (total === 0) continue;
    g.comRetencao += 1;
    g.csrf += csrf;
    g.irrf += r.IRRF ?? 0;
    g.inss += r.INSS ?? 0;
    g.iss += r.ISS ?? 0;
    g.total += total;
  }
  const ordem: Record<SentidoDaNfse, number> = { entrada: 0, saida: 1, indefinido: 2 };
  return [...grupos.values()].sort((a, b) => b.competencia.localeCompare(a.competencia) || ordem[a.sentido] - ordem[b.sentido]);
}

/** A busca das Notas: CNPJ (11 a 14 dígitos) vai ao prestador ou tomador; o resto, ao número e aos nomes. */
export function buscaDasNotas(texto: string | undefined): { cnpj: string } | { texto: string } | null {
  const t = (texto ?? "").trim().slice(0, 80);
  if (!t) return null;
  const d = digitos(t);
  if (/^[\d./-]+$/.test(t) && d.length >= 11 && d.length <= 14) return { cnpj: d };
  return { texto: t };
}
