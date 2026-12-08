import type { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import type { AtorDaChave } from "@/lib/chaves-api/servidor";
import type { Prisma } from "@/generated/prisma/client";
import { naoEncontrado, type SaidaDaRota } from "../comChave";
import { consultaDeChamados, saidaDoChamado } from "./contrato";
import { ORDEM_DA_PAGINA, lerConsulta, lerPaginacao, montarPagina, ondeDaPagina } from "../paginacao";

// `GET /api/v1/chamados` e `/{id}` (07/12/2026, FUN-1161, leitura da onda 1): os
// chamados do escritório da chave, com a situação, a prioridade, a categoria e
// os setores. Sem os nomes das pessoas (quem abriu, quem atende): dado pessoal
// entra com escopo próprio na fase 5. A descrição vai só no detalhe.

const campos = {
  id: true, number: true, title: true, status: true, priority: true, requesterSectorCode: true, handlingSectorCode: true,
  approvalStatus: true, createdAt: true, updatedAt: true, closedAt: true, finalizedAt: true,
  category: { select: { id: true, name: true } },
} as const satisfies Prisma.HelpdeskTicketSelect;
type Linha = Prisma.HelpdeskTicketGetPayload<{ select: typeof campos }>;

export function chamadoNaApi(c: Linha): z.infer<typeof saidaDoChamado> {
  return {
    id: c.id, number: c.number, title: c.title, status: c.status, priority: c.priority,
    category: { id: c.category.id, name: c.category.name },
    requesterSector: c.requesterSectorCode, handlingSector: c.handlingSectorCode, approvalStatus: c.approvalStatus,
    createdAt: c.createdAt.toISOString(), updatedAt: c.updatedAt.toISOString(),
    closedAt: c.closedAt?.toISOString() ?? null, finalizedAt: c.finalizedAt?.toISOString() ?? null,
  };
}

export async function listarChamados(ator: AtorDaChave, params: Record<string, string>): Promise<SaidaDaRota> {
  const c = lerConsulta(consultaDeChamados, params);
  const pagina = lerPaginacao(c);
  const onde: Prisma.HelpdeskTicketWhereInput = {
    AND: [
      { tenantId: ator.tenantId },
      ...(c.situacao ? [{ status: c.situacao }] : []),
      ...(c.setor ? [{ handlingSectorCode: c.setor }] : []),
      ...(ondeDaPagina(pagina) as Prisma.HelpdeskTicketWhereInput[]),
    ],
  };
  const linhas = await getPrisma().helpdeskTicket.findMany({ where: onde, select: campos, orderBy: [...ORDEM_DA_PAGINA], take: pagina.limite + 1 });
  const corpo = montarPagina(linhas, pagina.limite, chamadoNaApi);
  return { corpo, registros: corpo.data.length };
}

export async function verChamado(ator: AtorDaChave, id: string): Promise<SaidaDaRota> {
  const c = await getPrisma().helpdeskTicket.findFirst({ where: { id, tenantId: ator.tenantId }, select: { ...campos, description: true } });
  if (!c) naoEncontrado("Chamado não encontrado.");
  return { corpo: { ...chamadoNaApi(c), description: c.description }, registros: 1 };
}
