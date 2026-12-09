// Boletos e PIX das contas a receber pelo Omie — o banco do Connect
// (08/12/2026, FUN-1263). O fluxo está em ./boletosNoOmieFluxo.ts; aqui, a
// `DadosDosBoletos` de verdade (sempre com o escritório no `where`), a lista
// do "Esperando remessa" e o boleto que a leitura das contas traz do Omie.

import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { nomeDaContaBancaria } from "@/lib/financeiro/contaPrevista";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { sendBoletoAoClienteEmail } from "@/lib/email/sendMail";
import type { Prisma } from "@/generated/prisma/client";
import { linhaDigitavel, type BoletoEsperandoRemessa, type SituacaoDoPix } from "./boletosNoOmie";
import type { BoletoNoConnect, DadosDosBoletos, DependenciasDosBoletos, TituloDoBoleto } from "./boletosNoOmieFluxo";
import { dadosDoBanco } from "./contasNoOmieServidor";

/** "AAAA-MM-DD" ↔ a coluna DATE (meia-noite UTC, como o Prisma lê e grava). */
const dataDaChave = (k: string | null | undefined) => (k ? new Date(`${k}T00:00:00.000Z`) : null);
const chaveDaData = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

const SELECAO_DO_BOLETO = {
  status: true,
  origin: true,
  number: true,
  bankNumber: true,
  barcode: true,
  digitableLine: true,
  issueDate: true,
  dueDate: true,
  pdfUrl: true,
  pdfUrlExpiresAt: true,
  remittanceMarkedAt: true,
  sentAt: true,
  sentTo: true,
  pixId: true,
  pixIntegrationCode: true,
  pixCopyPaste: true,
  pixUrl: true,
  pixStatus: true,
} as const;

type BoletoLido = Prisma.OmieBoletoGetPayload<{ select: typeof SELECAO_DO_BOLETO }>;

export function boletoDoBanco(b: BoletoLido | null): BoletoNoConnect | null {
  if (!b) return null;
  const pixStatus = (b.pixStatus ?? "").toUpperCase();
  return {
    situacao: b.status === "GERADO" || b.status === "CANCELADO" ? b.status : null,
    origem: b.origin === "OMIE" ? "OMIE" : "CONNECT",
    numero: b.number,
    numeroBancario: b.bankNumber,
    codigoBarras: b.barcode,
    linhaDigitavel: b.digitableLine,
    emissaoKey: chaveDaData(b.issueDate),
    vencimentoKey: chaveDaData(b.dueDate),
    link: b.pdfUrl,
    linkAte: b.pdfUrlExpiresAt,
    remessaEm: b.remittanceMarkedAt,
    enviadoEm: b.sentAt,
    enviadoPara: b.sentTo,
    pix:
      b.pixId || b.pixIntegrationCode
        ? {
            id: b.pixId,
            codigoDeIntegracao: b.pixIntegrationCode,
            copiaCola: b.pixCopyPaste,
            link: b.pixUrl,
            situacao: (pixStatus === "LIQUIDADO" || pixStatus === "CANCELADO" ? pixStatus : "REGISTRADO") as SituacaoDoPix,
          }
        : null,
  };
}

async function titulo(tenantId: string, entryId: string): Promise<TituloDoBoleto | null> {
  const base = await dadosDoBanco.titulo(tenantId, entryId);
  if (!base) return null;
  const e = await getPrisma().financeEntry.findFirst({
    where: { id: entryId, tenantId },
    select: {
      documentNumber: true,
      bankAccount: { select: { id: true, nickname: true, accountNumber: true, type: true, omieAccountId: true } },
      counterparty: { select: { name: true, email: true } },
      omieBoleto: { select: SELECAO_DO_BOLETO },
    },
  });
  if (!e) return null;
  return {
    ...base,
    contaCorrente: e.bankAccount ? { id: e.bankAccount.id, nome: nomeDaContaBancaria(e.bankAccount), omieAccountId: e.bankAccount.omieAccountId } : null,
    sacado: { nome: e.counterparty.name, email: e.counterparty.email },
    numeroDocumento: e.documentNumber,
    boleto: boletoDoBanco(e.omieBoleto),
  };
}

export const dadosDosBoletosDoBanco: DadosDosBoletos = {
  titulo,

  espelharTitulo: dadosDoBanco.espelharTitulo,

  async espelharBoleto(p) {
    const b = p.boleto;
    const campos = {
      status: p.situacao,
      ...(b
        ? {
            ...(b.numero ? { number: b.numero } : {}),
            ...(b.numeroBancario ? { bankNumber: b.numeroBancario } : {}),
            ...(b.codigoBarras ? { barcode: b.codigoBarras, digitableLine: b.linhaDigitavel ?? linhaDigitavel(b.codigoBarras) } : {}),
            ...(b.emissaoKey ? { issueDate: dataDaChave(b.emissaoKey) } : {}),
            ...(b.link ? { pdfUrl: b.link, pdfUrlExpiresAt: p.linkAte } : {}),
          }
        : {}),
      ...(p.vencimentoKey ? { dueDate: dataDaChave(p.vencimentoKey) } : {}),
      ...(p.limparRemessa ? { remittanceMarkedAt: null, remittanceMarkedById: null } : {}),
      ...(p.situacao === "CANCELADO" ? { pdfUrl: null, pdfUrlExpiresAt: null } : {}),
    };
    const prisma = getPrisma();
    const conta = await prisma.financeEntry.findFirst({ where: { id: p.entryId, tenantId: p.tenantId, companyId: p.companyId }, select: { id: true } });
    if (!conta) throw new Error("Lançamento não encontrado no espelho.");
    // Gerar de novo depois de cancelar: o boleto novo começa sem remessa e sem envio.
    const novo = p.situacao === "GERADO" && !p.limparRemessa ? await prisma.omieBoleto.findFirst({ where: { entryId: p.entryId, tenantId: p.tenantId }, select: { status: true } }) : null;
    const recomeca = novo?.status === "CANCELADO" ? { remittanceMarkedAt: null, remittanceMarkedById: null, sentAt: null, sentTo: null, sentById: null } : {};
    // O boleto que nasceu no Omie entra já na remessa (a de lá), sem pessoa na marca.
    const naRemessa = p.jaNaRemessaEm ? { remittanceMarkedAt: p.jaNaRemessaEm, remittanceMarkedById: null } : {};
    await prisma.omieBoleto.upsert({
      where: { entryId: p.entryId },
      create: { tenantId: p.tenantId, companyId: p.companyId, entryId: p.entryId, omieTitleId: p.omieTitleId, origin: p.origem, createdById: p.userId, ...campos, ...naRemessa },
      update: { ...campos, ...recomeca, ...naRemessa, ...(novo?.status === "CANCELADO" ? { origin: p.origem } : {}) },
    });
  },

  async espelharPix(p) {
    const prisma = getPrisma();
    const conta = await prisma.financeEntry.findFirst({ where: { id: p.entryId, tenantId: p.tenantId, companyId: p.companyId }, select: { id: true } });
    if (!conta) throw new Error("Lançamento não encontrado no espelho.");
    const campos = {
      pixId: p.pix.id,
      pixIntegrationCode: p.pix.codigoDeIntegracao,
      pixCopyPaste: p.pix.copiaCola,
      pixUrl: p.pix.link,
      pixStatus: p.pix.situacao,
    };
    await prisma.omieBoleto.upsert({
      where: { entryId: p.entryId },
      create: { tenantId: p.tenantId, companyId: p.companyId, entryId: p.entryId, omieTitleId: p.omieTitleId, origin: "CONNECT", createdById: p.userId, ...campos },
      update: campos,
    });
  },

  async registrarEnvio(p) {
    await getPrisma().omieBoleto.updateMany({ where: { entryId: p.entryId, tenantId: p.tenantId }, data: { sentAt: new Date(), sentTo: p.para.slice(0, 300), sentById: p.userId } });
  },

  async marcarRemessa(p) {
    const prisma = getPrisma();
    const alvo = await prisma.omieBoleto.findMany({
      where: { tenantId: p.tenantId, entryId: { in: p.entryIds }, status: "GERADO", remittanceMarkedAt: null },
      select: { entryId: true, companyId: true },
    });
    if (alvo.length === 0) return [];
    await prisma.omieBoleto.updateMany({
      where: { tenantId: p.tenantId, entryId: { in: alvo.map((a) => a.entryId) }, status: "GERADO", remittanceMarkedAt: null },
      data: { remittanceMarkedAt: p.agora, remittanceMarkedById: p.userId },
    });
    return alvo;
  },

  async empresasDosTitulos(tenantId, entryIds) {
    const r = await getPrisma().financeEntry.findMany({ where: { tenantId, id: { in: entryIds } }, select: { companyId: true }, distinct: ["companyId"] });
    return r.map((x) => x.companyId);
  },
};

/** As dependências de verdade: o banco, o dia de hoje em São Paulo e o SMTP do escritório. */
export function dependenciasDosBoletos(): DependenciasDosBoletos {
  return {
    dados: dadosDosBoletosDoBanco,
    hojeKey: saoPauloParts(new Date()).dateKey,
    enviarEmail: async (e) => {
      const r = await sendBoletoAoClienteEmail(e);
      return r.ok ? { ok: true } : { ok: false, erro: r.error };
    },
  };
}

// ─── Esperando remessa ──────────────────────────────────────────────────────

/**
 * Os boletos gerados que ainda não foram marcados como enviados na remessa,
 * dos títulos em aberto das empresas. O Omie não diz pela API se o boleto já
 * foi na remessa (caminho A): a marca é de quem gera a remessa lá.
 */
export async function boletosEsperandoRemessa(tenantId: string, companyIds: string[]): Promise<BoletoEsperandoRemessa[]> {
  if (companyIds.length === 0) return [];
  const linhas = await getPrisma().omieBoleto.findMany({
    where: {
      tenantId,
      companyId: { in: companyIds },
      status: "GERADO",
      remittanceMarkedAt: null,
      entry: { tenantId, status: { in: ["PROVISORIO", "CONFERIDO"] }, kind: "RECEBER" },
    },
    select: {
      entryId: true,
      number: true,
      bankNumber: true,
      dueDate: true,
      issueDate: true,
      origin: true,
      entry: {
        select: {
          amount: true,
          paidPrincipal: true,
          dueDate: true,
          counterparty: { select: { name: true } },
          bankAccount: { select: { id: true, nickname: true, accountNumber: true, type: true, bankCode: true } },
        },
      },
    },
    orderBy: { dueDate: "asc" },
    take: 1000,
  });
  return linhas.map((l) => ({
    entryId: l.entryId,
    cliente: l.entry.counterparty.name,
    numero: l.number,
    numeroBancario: l.bankNumber,
    vencimentoKey: chaveDaData(l.dueDate) ?? saoPauloParts(l.entry.dueDate).dateKey,
    valorCentavos: Math.max(0, centavosDeDecimal(l.entry.amount) - centavosDeDecimal(l.entry.paidPrincipal)),
    emissaoKey: chaveDaData(l.issueDate),
    origem: l.origin === "OMIE" ? "OMIE" : "CONNECT",
    conta: l.entry.bankAccount ? { id: l.entry.bankAccount.id, nome: nomeDaContaBancaria(l.entry.bankAccount), banco: l.entry.bankAccount.bankCode } : null,
  }));
}

/** Quantos boletos esperam remessa — o número da aba. */
export async function contarEsperandoRemessa(tenantId: string, companyIds: string[]): Promise<number> {
  if (companyIds.length === 0) return 0;
  return getPrisma().omieBoleto.count({
    where: { tenantId, companyId: { in: companyIds }, status: "GERADO", remittanceMarkedAt: null, entry: { tenantId, status: { in: ["PROVISORIO", "CONFERIDO"] }, kind: "RECEBER" } },
  });
}
