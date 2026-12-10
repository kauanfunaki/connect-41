// Os Horários de trabalho das empresas, para a lista da escala dizer o nome do
// horário pelas horas gravadas (09/12/2026, MEL-1280, S2). A regra está em
// `montarEscala.ts` (`horarioDoDia`).

import { getPrisma } from "@/lib/prisma";
import type { HorarioConhecido } from "./montarEscala";

export async function horariosDasEmpresas(tenantId: string, companyIds: readonly string[]): Promise<Map<string, HorarioConhecido[]>> {
  const ids = [...new Set(companyIds.filter(Boolean))];
  const porEmpresa = new Map<string, HorarioConhecido[]>();
  if (ids.length === 0) return porEmpresa;
  const horarios = await getPrisma().dp2Horario.findMany({
    where: { tenantId, companyId: { in: ids } },
    orderBy: { nome: "asc" },
    select: { companyId: true, nome: true, entrada: true, saida: true },
  });
  for (const h of horarios) porEmpresa.set(h.companyId, [...(porEmpresa.get(h.companyId) ?? []), { nome: h.nome, entrada: h.entrada, saida: h.saida }]);
  return porEmpresa;
}
