import { cache } from "react";
import { getPrisma } from "@/lib/prisma";

/** Os ids das empresas do escritório (`Company.isOfficeCompany`), uma vez por requisição. Ver ./doEscritorio.ts. */
export const empresasDoEscritorio = cache(async (tenantId: string): Promise<string[]> => {
  const linhas = await getPrisma().company.findMany({ where: { tenantId, isOfficeCompany: true }, select: { id: true }, orderBy: { name: "asc" } });
  return linhas.map((l) => l.id);
});
