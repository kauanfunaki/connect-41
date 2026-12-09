// As leituras e a gravação dos responsáveis de um setor contratado (09/12/2026,
// MEL-1283). As regras puras estão em `responsaveisDoServico.ts`.

import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { principalDaLista, responsaveisPorEmpresa, type ResponsavelDoServico } from "./responsaveisDoServico";

type Tx = Prisma.TransactionClient;

/** A ordem da lista: quem entrou primeiro vem antes (o primeiro é o principal). */
export const ORDEM_DOS_RESPONSAVEIS = [{ createdAt: "asc" }, { userId: "asc" }] satisfies Prisma.CompanyServiceResponsibleOrderByWithRelationInput[];

/**
 * Os responsáveis ativos dos serviços ativos das empresas, por empresa e na
 * ordem da lista. Com `setor`, só os do serviço daquele setor. É a leitura dos
 * avisos (1.2: vão para todos os responsáveis).
 */
export async function responsaveisDasEmpresas(tenantId: string, companyIds: readonly string[], setor?: string): Promise<Map<string, string[]>> {
  if (companyIds.length === 0) return new Map();
  const linhas = await getPrisma().companyServiceResponsible.findMany({
    where: {
      tenantId,
      user: { active: true },
      service: { companyId: { in: [...companyIds] }, status: "ACTIVE", ...(setor ? { sectorCode: setor } : {}) },
    },
    select: { userId: true, service: { select: { companyId: true, sectorCode: true } } },
    orderBy: ORDEM_DOS_RESPONSAVEIS,
  });
  const planas: ResponsavelDoServico[] = linhas.map((l) => ({ userId: l.userId, companyId: l.service.companyId, sectorCode: l.service.sectorCode }));
  return responsaveisPorEmpresa(planas, setor);
}

/**
 * Marca ou desmarca uma pessoa como responsável do serviço e acerta o
 * principal (`CompanyService.responsibleUserId`), o primeiro da lista, na
 * mesma transação. Devolve a lista nova, na ordem.
 */
export async function marcarResponsavel(
  tx: Tx,
  servico: { id: string; tenantId: string },
  userId: string,
  marcado: boolean
): Promise<string[]> {
  if (marcado) {
    await tx.companyServiceResponsible.createMany({
      data: [{ serviceId: servico.id, userId, tenantId: servico.tenantId }],
      skipDuplicates: true,
    });
  } else {
    await tx.companyServiceResponsible.deleteMany({ where: { serviceId: servico.id, userId } });
  }
  const lista = await tx.companyServiceResponsible.findMany({
    where: { serviceId: servico.id },
    select: { userId: true },
    orderBy: ORDEM_DOS_RESPONSAVEIS,
  });
  const ids = lista.map((l) => l.userId);
  await tx.companyService.update({ where: { id: servico.id }, data: { responsibleUserId: principalDaLista(ids) } });
  return ids;
}
