// As rescisões gravadas no mês, prontas para a apuração da competência
// (17/12/2026, FUN-1277). A conta está em rescisaoNaApuracao.ts. A tela da
// competência, as contas a pagar e a centralizadora leem a mesma função: os
// três somam a mesma coisa no DARF.

import { getPrisma } from "@/lib/prisma";
import { ehDomestico } from "./categorias";
import { prazoDaRescisao } from "./dataDePagamento";
import type { EmpresaDoMotor } from "./mensal";
import { rescisoesParaApurar, type RescisaoParaApurar, type RescisoesNaApuracao } from "./rescisaoNaApuracao";

/** As rescisões com desligamento no mês. O doméstico fica fora: recolhe tudo no DAE rescisório. */
export async function rescisoesNaApuracao(tenantId: string, companyId: string, ano: number, mes: number, empresa: EmpresaDoMotor): Promise<RescisoesNaApuracao> {
  const gravadas = await getPrisma().dp2Rescisao.findMany({
    where: { tenantId, companyId, desligamento: { gte: new Date(Date.UTC(ano, mes - 1, 1)), lte: new Date(Date.UTC(ano, mes, 0)) } },
    select: { personId: true, linhas: true, fgts: true, desligamento: true, dataPagamento: true, person: { select: { name: true, dp2Vinculo: { select: { categoria: true, grauExposicao: true } } } } },
    orderBy: { desligamento: "asc" },
  });
  const rescisoes: RescisaoParaApurar[] = gravadas
    .filter((g) => !ehDomestico(g.person.dp2Vinculo?.categoria))
    .map((g) => {
      const desligamento = g.desligamento.toISOString().slice(0, 10);
      return {
        personId: g.personId,
        nome: g.person.name,
        linhas: Array.isArray(g.linhas) ? (g.linhas as unknown as RescisaoParaApurar["linhas"]) : [],
        fgts: Number(g.fgts),
        desligamento,
        pagamento: g.dataPagamento ? g.dataPagamento.toISOString().slice(0, 10) : prazoDaRescisao(desligamento),
        grauExposicao: g.person.dp2Vinculo?.grauExposicao ?? null,
      };
    });
  return rescisoesParaApurar(rescisoes, empresa, ano);
}
