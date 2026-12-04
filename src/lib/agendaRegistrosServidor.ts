// A busca dos registros da Agenda (04/12/2026, FUN-1039). As regras — quem vê,
// o formulário, o registro como prazo — estão em agendaRegistros.ts.

import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { sectorScope } from "@/lib/auth/activeSector";
import { isFullAccess } from "@/lib/auth/papeis";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";
import { nomeExibicao } from "@/lib/companyName";
import { ehVisibilidade, janelaDosRegistros, ondeOsRegistrosVisiveis, prazoDoRegistro, type RegistroDaAgenda } from "@/lib/agendaRegistros";
import type { PrazoBruto } from "@/lib/prazosDaAgendaRegras";

/**
 * Os registros de `de` a `ate` (dias de Brasília, inclusive) que esta pessoa
 * vê, já como prazos da fonte "Agenda". Pelos índices (tenantId, sectorCode,
 * inicio) e (tenantId, createdByUserId, inicio), com teto de linhas. Sem a
 * tabela (deploy antes da migration), nada — a Agenda e o Meu dia abrem como
 * antes. O recorte de setor é o de `scopedSectors` (src/lib/auth/context.ts),
 * montado pelas peças puras para não puxar next/headers.
 */
export async function registrosDoPeriodo(ctx: AuthContext, de: string, ate: string): Promise<PrazoBruto[]> {
  if (!ctx.tenantId || !ctx.userId) return [];
  try {
    const linhas = await getPrisma().agendaRegistro.findMany({
      where: {
        AND: [ondeOsRegistrosVisiveis({ tenantId: ctx.tenantId, userId: ctx.userId, setores: sectorScope(ctx.activeSector, ctx.sectors, isFullAccess(ctx.role)) }), { inicio: janelaDosRegistros(de, ate) }],
      },
      select: {
        id: true,
        titulo: true,
        anotacao: true,
        inicio: true,
        fim: true,
        diaInteiro: true,
        visibilidade: true,
        sectorCode: true,
        createdByUserId: true,
        createdBy: { select: { name: true } },
        company: { select: { id: true, name: true, displayName: true } },
      },
      orderBy: { inicio: "asc" },
      take: 1000,
    });
    return linhas
      .filter((r) => ehVisibilidade(r.visibilidade))
      .map((r) => {
        const registro: RegistroDaAgenda = {
          id: r.id,
          titulo: r.titulo,
          anotacao: r.anotacao,
          inicio: r.inicio.toISOString(),
          fim: r.fim?.toISOString() ?? null,
          diaInteiro: r.diaInteiro,
          visibilidade: r.visibilidade as RegistroDaAgenda["visibilidade"],
          sectorCode: r.sectorCode,
          empresa: r.company ? { id: r.company.id, nome: nomeExibicao(r.company) } : null,
          autor: r.createdBy.name,
          meu: r.createdByUserId === ctx.userId,
        };
        return prazoDoRegistro(registro);
      });
  } catch (err) {
    if (isPrismaMissingTableError(err)) return [];
    throw err;
  }
}
