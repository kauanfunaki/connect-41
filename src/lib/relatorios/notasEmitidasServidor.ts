// A leitura do banco do "Faturamento das notas emitidas" (09/12/2026,
// MEL-1291). O cálculo é de `notasEmitidas.ts`; aqui, o acervo do Fiscal e as
// emissões de NFS-e do Connect — nada é pedido ao Omie.

import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { fimDoDia, inicioDoDia } from "@/lib/auditoria/dias";
import { juntarNotasEmitidas, origemDoAcervo, type EmissaoDoConnect, type NotaEmitida } from "./notasEmitidas";
import type { TipoDaNotaEmitida } from "./prontosDoBpo";

/** Teto das notas de um recorte: um ano de uma empresa que emite muito cabe. */
export const LIMITE_DAS_NOTAS_EMITIDAS = 10000;

/**
 * As notas que a empresa emitiu de `de` a `ate` (dias de São Paulo, pela
 * emissão): as do acervo em que ela é a emitente (NF-e, NFC-e e NFS-e,
 * autorizadas e canceladas) e as NFS-e emitidas pelo Connect que não entraram
 * no acervo. Sempre da empresa e do escritório pedidos.
 */
export async function notasEmitidasDoRelatorio(p: {
  tenantId: string;
  companyId: string;
  cnpj: string;
  de: string;
  ate: string;
  tipo: TipoDaNotaEmitida | null;
}): Promise<{ notas: NotaEmitida[]; limitada: boolean }> {
  const prisma = getPrisma();
  const janela = { gte: inicioDoDia(p.de), lt: fimDoDia(p.ate) };
  const [doAcervo, emissoes] = await Promise.all([
    prisma.fiscalDocument.findMany({
      where: {
        tenantId: p.tenantId,
        companyId: p.companyId,
        issuedAt: janela,
        issuerDocument: p.cnpj.replace(/\D/g, ""),
        removedAtOrigin: false,
        type: p.tipo ? p.tipo : { in: ["NFE", "NFCE", "NFSE"] },
      },
      select: {
        id: true,
        type: true,
        number: true,
        series: true,
        recipientName: true,
        recipientDocument: true,
        issuedAt: true,
        amount: true,
        situation: true,
        cfops: true,
        origin: true,
        omieEmissao: { select: { id: true } },
      },
      orderBy: [{ issuedAt: "asc" }, { id: "asc" }],
      take: LIMITE_DAS_NOTAS_EMITIDAS + 1,
    }),
    p.tipo && p.tipo !== "NFSE"
      ? Promise.resolve([])
      : prisma.omieEmissao.findMany({
          where: {
            tenantId: p.tenantId,
            companyId: p.companyId,
            fiscalDocumentId: null,
            estado: { in: ["AUTORIZADA", "CANCELADA"] },
            AND: [{ OR: [{ ambiente: null }, { ambiente: { not: "H" } }] }, { OR: [{ faturadaEm: janela }, { faturadaEm: null, createdAt: janela }] }],
          },
          select: { id: true, estado: true, ambiente: true, nfseNumero: true, tomadorNome: true, tomadorDocumento: true, valor: true, faturadaEm: true, createdAt: true },
          take: LIMITE_DAS_NOTAS_EMITIDAS,
        }),
  ]);
  const notas: NotaEmitida[] = doAcervo.slice(0, LIMITE_DAS_NOTAS_EMITIDAS).map((d) => ({
    id: d.id,
    tipo: d.type as TipoDaNotaEmitida,
    numero: d.number,
    serie: d.series,
    emissao: saoPauloParts(d.issuedAt).dateKey,
    cliente: d.recipientName,
    clienteDocumento: d.recipientDocument,
    cfops: d.cfops,
    situacao: d.situation,
    centavos: d.amount === null ? null : centavosDeDecimal(d.amount),
    origem: origemDoAcervo(d.origin, d.omieEmissao !== null),
  }));
  const doConnect: EmissaoDoConnect[] = emissoes.map((e) => ({
    id: e.id,
    estado: e.estado,
    ambiente: e.ambiente,
    nfseNumero: e.nfseNumero,
    tomadorNome: e.tomadorNome,
    tomadorDocumento: e.tomadorDocumento,
    centavos: centavosDeDecimal(e.valor),
    emissao: saoPauloParts(e.faturadaEm ?? e.createdAt).dateKey,
  }));
  return { notas: juntarNotasEmitidas(notas, doConnect), limitada: doAcervo.length > LIMITE_DAS_NOTAS_EMITIDAS };
}
