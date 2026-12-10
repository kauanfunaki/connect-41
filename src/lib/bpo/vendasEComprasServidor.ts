// A leitura de Vendas e notas e de Compras do BPO (06/12/2026, MEL-1150).
// O que mostrar é de `vendasECompras.ts`.

import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { nomeDaEtapa, type ContagemDasNotas, type PedidoDaTela, type SituacaoDaNota, type TipoDaNota } from "./vendasECompras";
import { arquivosDaNota, type FormatoDoArquivo, type OpcaoDoArquivo } from "./arquivosDaNota";

/** Teto da lista de notas: a tela é um mês de uma empresa. */
export const NOTAS_NA_TELA = 300;

export type NotaEmitida = {
  id: string;
  tipo: TipoDaNota;
  numero: string;
  serie: string | null;
  cliente: string | null;
  emissao: string;
  centavos: number;
  situacao: SituacaoDaNota;
  /** Se há de onde baixar o PDF e o XML (09/12/2026, MEL-1293) — ver arquivosDaNota.ts. */
  arquivos: Record<FormatoDoArquivo, OpcaoDoArquivo>;
};

/**
 * As notas que a empresa emitiu no mês — as do acervo em que ela é a emitente
 * (`issuerDocument`), de NF-e, NFC-e e NFS-e —, com a contagem por tipo e
 * situação do mês inteiro. A lista vai até `NOTAS_NA_TELA`, da mais nova.
 */
export async function notasEmitidasDoMes(p: { tenantId: string; companyId: string; cnpj: string; competencia: string; tipo: TipoDaNota | null }) {
  const prisma = getPrisma();
  const base = {
    tenantId: p.tenantId,
    companyId: p.companyId,
    competence: p.competencia,
    issuerDocument: p.cnpj.replace(/\D/g, ""),
    removedAtOrigin: false,
    type: { in: ["NFE", "NFCE", "NFSE"] as TipoDaNota[] },
  };
  const [grupos, linhas] = await Promise.all([
    prisma.fiscalDocument.groupBy({ by: ["type", "situation"], where: base, _count: { _all: true }, _sum: { amount: true } }),
    prisma.fiscalDocument.findMany({
      where: { ...base, ...(p.tipo ? { type: p.tipo } : {}) },
      select: {
        id: true,
        type: true,
        number: true,
        series: true,
        recipientName: true,
        issuedAt: true,
        amount: true,
        situation: true,
        // De onde sai o PDF e o XML (MEL-1293).
        accessKey: true,
        renderizavel: true,
        spedTipo: true,
        spedIdentificador: true,
        omieIdNF: true,
        omieEmissao: { select: { nfseUrl: true } },
      },
      orderBy: [{ issuedAt: "desc" }, { id: "asc" }],
      take: NOTAS_NA_TELA + 1,
    }),
  ]);
  const contagem: ContagemDasNotas[] = grupos.map((g) => ({
    tipo: g.type as TipoDaNota,
    situacao: g.situation,
    n: g._count._all,
    centavos: g._sum.amount ? centavosDeDecimal(g._sum.amount) : 0,
  }));
  const notas: NotaEmitida[] = linhas.slice(0, NOTAS_NA_TELA).map((d) => ({
    id: d.id,
    tipo: d.type as TipoDaNota,
    numero: d.number,
    serie: d.series,
    cliente: d.recipientName,
    emissao: saoPauloParts(d.issuedAt).dateKey,
    centavos: d.amount ? centavosDeDecimal(d.amount) : 0,
    situacao: d.situation,
    arquivos: arquivosDaNota({
      tipo: d.type,
      numero: d.number,
      serie: d.series,
      chave: d.accessKey,
      renderizavel: d.renderizavel,
      spedTipo: d.spedTipo,
      spedIdentificador: d.spedIdentificador,
      omieIdNF: d.omieIdNF,
      nfseUrl: d.omieEmissao?.nfseUrl ?? null,
    }),
  }));
  return { contagem, notas, noTeto: linhas.length > NOTAS_NA_TELA };
}

export type PedidosDaEmpresa = {
  pedidos: PedidoDaTela[];
  /** A ordem das etapas (a do Omie, pelo código). */
  ordemDasEtapas: string[];
  /** Quando os pedidos foram lidos do Omie pela última vez; nulo, nunca. */
  lidosEm: Date | null;
};

const dia = (d: Date | null) => (d ? saoPauloParts(d).dateKey : null);

/** Os pedidos de venda em aberto da empresa, como o espelho guardou na última leitura. */
export async function pedidosDeVendaDaEmpresa(tenantId: string, companyId: string): Promise<PedidosDaEmpresa> {
  const prisma = getPrisma();
  const [pedidos, etapas] = await Promise.all([
    prisma.salesOrder.findMany({
      where: { tenantId, companyId },
      select: { id: true, number: true, customerName: true, stageCode: true, forecastDate: true, totalAmount: true, fetchedAt: true },
      orderBy: [{ forecastDate: "asc" }, { number: "asc" }],
    }),
    prisma.omieOrderStage.findMany({ where: { tenantId, companyId }, select: { code: true, name: true }, orderBy: { code: "asc" } }),
  ]);
  const nomes = new Map(etapas.map((e) => [e.code, e.name]));
  return {
    pedidos: pedidos.map((p) => ({
      id: p.id,
      numero: p.number,
      contraparte: p.customerName,
      etapa: nomeDaEtapa(p.stageCode, nomes),
      previsao: dia(p.forecastDate),
      centavos: centavosDeDecimal(p.totalAmount),
    })),
    ordemDasEtapas: etapas.map((e) => e.name),
    lidosEm: pedidos.reduce<Date | null>((a, p) => (a === null || p.fetchedAt > a ? p.fetchedAt : a), null),
  };
}

/**
 * Os pedidos de compra em aberto da empresa (pendentes e faturados pelo
 * fornecedor), como o espelho guardou. O Omie não documenta o que cada etapa
 * de compra quer dizer: a etapa vai pelo código.
 */
export async function pedidosDeCompraDaEmpresa(tenantId: string, companyId: string): Promise<PedidosDaEmpresa> {
  const pedidos = await getPrisma().purchaseOrder.findMany({
    where: { tenantId, companyId },
    select: { id: true, number: true, supplierName: true, stageCode: true, forecastDate: true, totalAmount: true, fetchedAt: true },
    orderBy: [{ forecastDate: "asc" }, { number: "asc" }],
  });
  return {
    pedidos: pedidos.map((p) => ({
      id: p.id,
      numero: p.number,
      contraparte: p.supplierName,
      etapa: `Etapa ${p.stageCode}`,
      previsao: dia(p.forecastDate),
      centavos: centavosDeDecimal(p.totalAmount),
    })),
    ordemDasEtapas: [...new Set(pedidos.map((p) => p.stageCode))].sort().map((c) => `Etapa ${c}`),
    lidosEm: pedidos.reduce<Date | null>((a, p) => (a === null || p.fetchedAt > a ? p.fetchedAt : a), null),
  };
}
