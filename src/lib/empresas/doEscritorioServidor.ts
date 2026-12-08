import { cache } from "react";
import { getPrisma } from "@/lib/prisma";
import { criarComNumero } from "@/lib/enderecoCurtoNumeracao";

/** Os ids das empresas do escritório (`Company.isOfficeCompany`), uma vez por requisição. Ver ./doEscritorio.ts. */
export const empresasDoEscritorio = cache(async (tenantId: string): Promise<string[]> => {
  const linhas = await getPrisma().company.findMany({ where: { tenantId, isOfficeCompany: true }, select: { id: true }, orderBy: { name: "asc" } });
  return linhas.map((l) => l.id);
});

/**
 * A empresa do escritório, criada com o nome e o CNPJ do escritório
 * (07/12/2026, MIG-1173, etapa 4 do DP único, decisão 6): por padrão o DP
 * calcula a folha da própria equipe, e a equipe é o quadro dessa empresa. O
 * escritório novo nasce com ela (`criarWorkspace`); o que já existe e não tem
 * ganha pelo scripts/dp-unico-etapa-4.ts.
 */
export async function criarEmpresaDoEscritorio(tenantId: string, dados: { nome: string; cnpj: string | null }): Promise<{ id: string }> {
  return criarComNumero("empresa", tenantId, (tx, numero) =>
    tx.company.create({ data: { tenantId, number: numero, name: dados.nome.slice(0, 180), cnpj: dados.cnpj, isOfficeCompany: true }, select: { id: true } })
  );
}
