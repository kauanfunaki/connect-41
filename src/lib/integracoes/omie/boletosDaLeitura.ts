// O boleto que a leitura das contas traz do Omie (08/12/2026, FUN-1263): à
// parte de ./boletosNoOmieServidor.ts para a leitura (./sincronizacaoFinanceiro.ts)
// não carregar o fluxo, o e-mail e as contas junto.

import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { linhaDigitavel } from "./boletosNoOmie";

const dataDaChave = (k: string) => new Date(k + "T00:00:00.000Z");

export type BoletoLidoDoOmie = { omieTitleId: string; numero: string | null; codigoBarras: string | null };

/**
 * O boleto dos títulos a receber de uma página da leitura (`cNumBoleto` do
 * ListarMovimentos): o gerado direto no Omie entra no Connect (origem OMIE,
 * esperando remessa); o número que mudou lá é atualizado; o boleto que veio da
 * leitura e sumiu de lá (o campo veio vazio) fica cancelado. Título cujo movimento não trouxe
 * o campo nem chega aqui — a leitura não mexe no que não sabe.
 */
export async function espelharBoletosLidos(tenantId: string, companyId: string, lidos: readonly BoletoLidoDoOmie[]): Promise<number> {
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
    const b = e.omieBoleto;
    if (l.numero) {
      if (b?.status === "GERADO" && b.number === l.numero && (!l.codigoBarras || b.barcode === l.codigoBarras)) continue;
      // Cancelado pelo Connect e o Omie ainda mostra o mesmo número: vale o cancelamento.
      if (b?.status === "CANCELADO" && b.number === l.numero) continue;
      const campos = {
        status: "GERADO",
        number: l.numero,
        ...(l.codigoBarras ? { barcode: l.codigoBarras, digitableLine: linhaDigitavel(l.codigoBarras) } : {}),
      };
      if (!b) {
        await prisma.omieBoleto.create({ data: { tenantId, companyId, entryId: e.id, omieTitleId: l.omieTitleId, origin: "OMIE", dueDate: dataDaChave(saoPauloParts(e.dueDate).dateKey), ...campos } });
      } else {
        // Número novo é boleto novo: começa sem remessa e sem envio.
        const outro = b.number !== null && b.number !== l.numero;
        await prisma.omieBoleto.update({
          where: { entryId: e.id },
          data: { ...campos, ...(outro || b.status !== "GERADO" ? { remittanceMarkedAt: null, remittanceMarkedById: null, sentAt: null, sentTo: null, sentById: null, pdfUrl: null, pdfUrlExpiresAt: null } : {}) },
        });
      }
      mudados++;
    } else if (b?.status === "GERADO" && b.origin === "OMIE") {
      // Só o boleto que veio da leitura sai pela leitura: o gerado pelo Connect
      // só se cancela pelo Connect (o campo vazio no Omie ainda não foi visto
      // numa resposta real, e não vale apagar um boleto por ele).
      await prisma.omieBoleto.update({ where: { entryId: e.id }, data: { status: "CANCELADO", pdfUrl: null, pdfUrlExpiresAt: null } });
      mudados++;
    }
  }
  return mudados;
}
