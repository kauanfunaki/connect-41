// O imobilizado no banco (18/12/2026, FUN-1469): os bens de uma empresa no
// formato das contas (`regras.ts`).

import "server-only";
import { getPrisma } from "@/lib/prisma";
import { centavosDoDecimal, diaDoBanco } from "@/lib/contabil/telasDoContabil";
import type { BemParaDepreciar } from "./regras";

export type BemDaTela = BemParaDepreciar & { motivoBaixa: string | null; observacao: string | null };

export async function bensDaEmpresa(tenantId: string, companyId: string): Promise<BemDaTela[]> {
  const bens = await getPrisma().imobilizadoBem.findMany({
    where: { tenantId, companyId },
    orderBy: [{ contaBem: "asc" }, { dataAquisicao: "asc" }, { id: "asc" }],
  });
  return bens.map((b) => ({
    id: b.id,
    descricao: b.descricao,
    categoria: b.categoria,
    contaBem: b.contaBem,
    contaDepreciacao: b.contaDepreciacao,
    contaDespesa: b.contaDespesa,
    dataAquisicao: diaDoBanco(b.dataAquisicao),
    valorCentavos: centavosDoDecimal(b.valor),
    taxaAnual: Number(b.taxaAnual.toString()),
    dataBaixa: b.dataBaixa ? diaDoBanco(b.dataBaixa) : null,
    motivoBaixa: b.motivoBaixa,
    observacao: b.observacao,
  }));
}
