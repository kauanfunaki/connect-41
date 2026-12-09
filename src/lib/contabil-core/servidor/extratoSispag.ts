import "server-only";

// Conferência Extrato × SISPAG de uma conta bancária da empresa (09/12/2026, porte do contabil-core `50f239d` e
// `1f8ca9f`, que trouxeram a ferramenta do Concilia BPO, commit 41c51b6; o motor em `../extratoSispag` é o do
// BPO, com os testes dele).
//
// SÓ LEITURA: busca a conta e, quando o extrato não vem como arquivo, as transações já importadas dela. Não
// grava nada: nem a conferência, nem o arquivo, nem lançamento, regra, classificação ou decisão do NEO.
//
// ANTES DE CRUZAR (`conferir_consulta` do contabil-core):
// - a consulta SISPAG é desta empresa (CNPJ) e desta conta (agência e conta): uma consulta de outra conta casaria
//   lotes pela soma e apontaria divergências que são de outro banco;
// - o cruzamento fica no período em comum, como no BPO; o que sobra fora dele é avisado.

import { getDocumentProxy } from "unpdf";
import { getPrisma } from "@/lib/prisma";
import { classifyMovement, splitCounterparty } from "../extratoSispag/classify";
import { buildSispagWorkbook, sispagFileName } from "../extratoSispag/exporter";
import { parseItauPdf } from "../extratoSispag/itauPdf";
import { parseLancamentosSheet } from "../extratoSispag/itauLancamentos";
import { reconcileSispag } from "../extratoSispag/matcher";
import { formatDateBR } from "../extratoSispag/money";
import { decodeOfx, parseOfx } from "../extratoSispag/ofx";
import type { PdfTextItem } from "../extratoSispag/pdfLinhas";
import { lerPastas } from "../extratoSispag/planilha";
import { lerConsultaSispagPdf } from "../extratoSispag/sispagPdf";
import { parseSispagReport } from "../extratoSispag/sispagReport";
import type { ItauMovement, ItauStatement, SispagReport, SispagResult } from "../extratoSispag/tipos";
import { dataDoDia, dia, empresaDoTenant, falha, NAO_ENCONTRADA, ok, type Resultado } from "./base";

export type Arquivo = { bytes: Uint8Array; nome: string };

const digitos = (t: string | null | undefined) => (t ?? "").replace(/\D/g, "");
type Conta = { bancoSigla: string; agencia: string; numero: string; digito: string | null };
const nomeDaConta = (a: Conta) => `${a.bancoSigla} ag. ${a.agencia} c/c ${a.numero}${a.digito ? `-${a.digito}` : ""}`;

/**
 * A conta da consulta é esta? Tolera dígito verificador e zeros à esquerda: o Excel traz "7285 / 12287-0"; o
 * PDF, "agência 8488 conta 00164289" (`_mesma_conta`).
 */
export function mesmaConta(contaDaConsulta: string, a: { agencia: string; numero: string }): boolean {
  const conta = digitos(contaDaConsulta);
  const ag = digitos(a.agencia);
  const numero = digitos(a.numero);
  if (!conta || !(ag + numero)) return true;
  if (conta.startsWith(ag + numero)) return true;
  const resto = conta.startsWith(ag) ? conta.slice(ag.length).replace(/^0+/, "") : "";
  return !!resto && resto.startsWith(numero.replace(/^0+/, ""));
}

/** A consulta de pagamentos, pelo conteúdo: Excel (.xls ou .xlsx) ou PDF. */
export async function lerConsultaSispag(a: Arquivo): Promise<SispagReport> {
  const b = a.bytes;
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return lerConsultaSispagPdf(b, a.nome);
  if ((b[0] === 0x50 && b[1] === 0x4b) || (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0)) return parseSispagReport(lerPastas(b), a.nome);
  throw new Error("Envie a consulta de pagamentos do SISPAG em Excel (.xls ou .xlsx) ou em PDF.");
}

/** Os pedaços de texto do PDF com a posição, como o pdf.js os entrega no navegador do BPO (`extractPdfItems`). */
async function itensDoPdf(bytes: Uint8Array): Promise<PdfTextItem[]> {
  let doc;
  try {
    doc = await getDocumentProxy(new Uint8Array(bytes), { isEvalSupported: false } as never);
  } catch (e) {
    if (e instanceof Error && e.name === "PasswordException") throw new Error("O PDF está protegido por senha. Gere o extrato sem senha ou use a versão em Excel.");
    throw new Error("Não foi possível ler o PDF. Verifique se o arquivo está corrompido.");
  }
  const items: PdfTextItem[] = [];
  try {
    if (doc.numPages > 200) throw new Error("O PDF do extrato passa de 200 páginas.");
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      for (const item of content.items as { str?: string; transform: number[]; width: number; height: number }[]) {
        if (typeof item.str !== "string" || !item.str.trim()) continue;
        items.push({ page: n, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height || Math.abs(item.transform[3]), text: item.str });
      }
      page.cleanup();
    }
  } finally {
    await doc.cleanup().catch(() => undefined);
  }
  return items;
}

/** O extrato de um arquivo, com os leitores do BPO (extrato mensal e "Lançamentos" em PDF, OFX e planilha). Nada é importado. */
export async function lerExtratoDoArquivo(a: Arquivo): Promise<ItauStatement> {
  const b = a.bytes;
  const nome = a.nome.toLowerCase();
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return parseItauPdf(await itensDoPdf(b), a.nome);
  if (nome.endsWith(".ofx") || nome.endsWith(".ofc")) return parseOfx(decodeOfx(b), a.nome);
  if ((b[0] === 0x50 && b[1] === 0x4b) || (b[0] === 0xd0 && b[1] === 0xcf)) return parseLancamentosSheet(lerPastas(b), a.nome);
  throw new Error("Envie o extrato do Itaú em PDF, OFX ou planilha (.xls ou .xlsx).");
}

/** As transações já importadas da conta no período, na ordem do extrato (`_extrato_importado`). */
async function extratoImportado(tenantId: string, empresaId: string, agencia: Conta & { id: string }, de: string, ate: string): Promise<ItauStatement | string> {
  const transacoes = await getPrisma().coreTransacao.findMany({
    where: { tenantId, empresaId, agenciaId: agencia.id, deletedAt: null, data: { gte: dataDoDia(de), lte: dataDoDia(ate) } },
    select: { id: true, data: true, historico: true, valor: true, dc: true, saldoApos: true },
    orderBy: [{ data: "asc" }, { importacao: { createdAt: "asc" } }, { ordem: { sort: "asc", nulls: "last" } }, { id: "asc" }],
  });
  if (!transacoes.length) {
    return `Não há extrato importado da conta ${nomeDaConta(agencia)} entre ${formatDateBR(de)} e ${formatDateBR(ate)}. Importe o extrato em Importações ou envie o arquivo do extrato aqui.`;
  }
  const movements: ItauMovement[] = transacoes.map((t, i) => {
    const valor = Math.abs(Number(t.valor));
    const amount = t.dc === "D" ? -valor : valor;
    const { kind, family } = classifyMovement(t.historico, amount);
    const { counterparty, document } = splitCounterparty(t.historico);
    return { id: t.id, order: i + 1, date: dia(t.data), description: t.historico, counterparty, document, amount, balance: t.saldoApos === null ? null : Number(t.saldoApos), kind, family };
  });
  // Sem período declarado: vale o das transações, e o cruzamento fica no período em comum com a consulta.
  return { fileName: "Extrato importado no Contábil Core", source: "excel", account: nomeDaConta(agencia), company: "", period: null, openingBalance: null, closingBalance: null, movements, warnings: [] };
}

export type ConferenciaSispag = { resultado: SispagResult; avisos: string[] };

export async function conferirExtratoSispag(
  tenantId: string,
  empresaId: string,
  agenciaId: string,
  sispag: Arquivo,
  extratoArquivo: Arquivo | null,
): Promise<Resultado<ConferenciaSispag>> {
  const empresa = await empresaDoTenant(tenantId, empresaId);
  if (!empresa) return falha(NAO_ENCONTRADA);
  const agencia = await getPrisma().coreAgencia.findFirst({
    where: { id: agenciaId, tenantId, empresaId, deletedAt: null },
    select: { id: true, bancoSigla: true, agencia: true, numero: true, digito: true },
  });
  if (!agencia) return falha("Conta bancária não encontrada nesta empresa.");

  let consulta: SispagReport;
  try {
    consulta = await lerConsultaSispag(sispag);
  } catch (e) {
    return falha(`Consulta do SISPAG: ${e instanceof Error ? e.message : "arquivo ilegível."}`);
  }
  const cnpj = digitos(consulta.cnpj);
  if (cnpj && digitos(empresa.cnpj) !== cnpj) {
    return falha(
      `A consulta do SISPAG é de outra empresa (CNPJ ${consulta.cnpj}${consulta.company ? `, ${consulta.company}` : ""}). Confira se o arquivo e a empresa selecionada são os mesmos.`,
    );
  }
  if (!mesmaConta(consulta.account, agencia)) {
    return falha(`A consulta do SISPAG é da conta ${consulta.account}, e a conferência é da conta ${nomeDaConta(agencia)}. Envie o SISPAG desta conta ou escolha a conta certa.`);
  }

  let extrato: ItauStatement;
  if (extratoArquivo) {
    try {
      extrato = await lerExtratoDoArquivo(extratoArquivo);
    } catch (e) {
      return falha(`Extrato: ${e instanceof Error ? e.message : "arquivo ilegível."}`);
    }
    if (!extrato.movements.length) return falha("Nenhum lançamento encontrado no arquivo do extrato.");
  } else {
    if (!consulta.period) return falha("A consulta do SISPAG não tem período nem pagamentos.");
    const lido = await extratoImportado(tenantId, empresaId, agencia, consulta.period.start, consulta.period.end);
    if (typeof lido === "string") return falha(lido);
    extrato = lido;
  }

  let resultado: SispagResult;
  try {
    resultado = reconcileSispag(extrato, consulta);
  } catch (e) {
    return falha(`${e instanceof Error ? e.message : "Não deu para cruzar os arquivos."} Confira se o extrato e a consulta são do mesmo mês.`);
  }
  const avisos = [...consulta.warnings, ...extrato.warnings];
  const p = resultado.period;
  if (resultado.outside.payments) {
    avisos.push(`${resultado.outside.payments} pagamento(s) da consulta ficaram fora do período em comum com o extrato (${formatDateBR(p.start)} a ${formatDateBR(p.end)}) e não foram conferidos.`);
  }
  if (resultado.outside.movements) {
    avisos.push(`${resultado.outside.movements} linha(s) do SISPAG no extrato ficaram fora do período em comum com a consulta e não foram conferidas.`);
  }
  return ok({ resultado, avisos });
}

/** A planilha de conferência do BPO ("Conferência SISPAG_03.2025.xlsx"). */
export async function planilhaDaConferencia(resultado: SispagResult): Promise<{ nome: string; bytes: Uint8Array }> {
  const workbook = await buildSispagWorkbook(resultado);
  return { nome: sispagFileName(resultado), bytes: new Uint8Array(await workbook.xlsx.writeBuffer()) };
}
