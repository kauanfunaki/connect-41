// O boleto que a leitura das contas traz do Omie (08/12/2026, FUN-1263): à
// parte de ./boletosNoOmieServidor.ts para a leitura (./sincronizacaoFinanceiro.ts)
// não carregar o fluxo, o e-mail e as contas junto. A regra é pura e está em
// `mudancaDaLeitura` (./boletosNoOmie.ts).

import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { mudancaDaLeitura } from "./boletosNoOmie";

const dataDaChave = (k: string) => new Date(k + "T00:00:00.000Z");

export type BoletoLidoDoOmie = { omieTitleId: string; numero: string | null; codigoBarras: string | null };

/**
 * O boleto dos títulos a receber de uma página da leitura (`cNumBoleto` do
 * ListarMovimentos): o gerado direto no Omie entra no Connect com origem OMIE
 * e já na remessa (a de lá, decisão D3 de 09/12 — não aparece em "Esperando
 * remessa"); o número que mudou lá é atualizado; o boleto que veio da leitura
 * e sumiu de lá (o campo veio vazio) fica cancelado. Título cujo movimento não
 * trouxe o campo nem chega aqui — a leitura não mexe no que não sabe.
 */
export async function espelharBoletosLidos(tenantId: string, companyId: string, lidos: readonly BoletoLidoDoOmie[], agora: Date = new Date()): Promise<number> {
  if (lidos.length === 0) return 0;
  const prisma = getPrisma();
  const entradas = await prisma.financeEntry.findMany({
    where: { tenantId, companyId, kind: "RECEBER", omieTitleId: { in: lidos.map((l) => l.omieTitleId) } },
    select: { id: true, omieTitleId: true, dueDate: true, omieBoleto: { select: { status: true, number: true, barcode: true, origin: true } } },
  });
  const porTitulo = new Map(entradas.map((e) => [e.omieTitleId!, e]));
  let mudados = 0;
  for (const l of lidos) {
    const e = porTitulo.get(l.omieTitleId);
    if (!e) continue;
    const m = mudancaDaLeitura(e.omieBoleto, l, agora);
    if (m.tipo === "nada") continue;
    if (m.tipo === "criar") {
      await prisma.omieBoleto.create({ data: { tenantId, companyId, entryId: e.id, omieTitleId: l.omieTitleId, origin: "OMIE", dueDate: dataDaChave(saoPauloParts(e.dueDate).dateKey), ...m.campos } });
    } else if (m.tipo === "atualizar") {
      await prisma.omieBoleto.update({ where: { entryId: e.id }, data: m.campos });
    } else {
      await prisma.omieBoleto.update({ where: { entryId: e.id }, data: { status: "CANCELADO", pdfUrl: null, pdfUrlExpiresAt: null } });
    }
    mudados++;
  }
  return mudados;
}
