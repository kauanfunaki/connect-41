// A leitura das empresas que o setor vê no RH (06/12/2026, MEL-1142). A regra
// mora em `empresasDoRh.ts`; aqui, as consultas e o "falhou, vale todas".

import { cache } from "react";
import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { isFullAccess } from "@/lib/auth/papeis";
import { getTenantModuleStates } from "@/lib/modules";
import { nomeExibicao } from "@/lib/companyName";
import { empresasDoEscritorio } from "@/lib/empresas/doEscritorioServidor";
import { incorporadosPor } from "./setorIncorporado";
import { ALCANCE_TOTAL, alcanceNoRh, alcanceTotal, filtrarNoAlcance, lerEmpresasDoRh, motivoForaDoRh, type AlcanceNoRh } from "./empresasDoRh";

/**
 * As telas de RH: as do DP 2, o DP que vai ficar (decisão do Kauan, 06/12/2026).
 * Desde 07/12/2026 (MIG-1173) estão no setor DP; o código dos módulos segue
 * com o prefixo `dp2_`.
 */
export const PREFIXO_DAS_TELAS_DO_RH = "dp2_";

/**
 * Os setores que usam as telas de RH neste escritório: o dono das telas do DP 2
 * e os do "Também em" de cada uma (o Recrutamento, na 41).
 *
 * Com o DP dono das telas (07/12/2026, MIG-1173), o DP 2 entra junto até a
 * etapa 5: quem é dos dois soma as duas regras, e quem era do DP 2 não perde
 * empresa por causa da regra do DP (permissão nunca encolhe por ter um setor
 * a mais). A migration copiou a regra do DP 2 para o DP onde o DP não tinha.
 */
async function setoresDasTelasDoRh(tenantId: string): Promise<string[]> {
  const estados = await getTenantModuleStates(tenantId);
  const setores = estados.filter((m) => m.code.startsWith(PREFIXO_DAS_TELAS_DO_RH)).flatMap((m) => m.sectorCodes);
  return [...new Set(setores.flatMap((s) => [s, ...incorporadosPor(s)]))];
}

/**
 * A regra gravada em cada setor do escritório. Uma consulta por requisição.
 * Nunca derruba a tela: erro (inclusive a coluna ainda não existir, deploy
 * antes da migration) vira "sem regra", e todo setor vê todas.
 */
const regrasDoEscritorio = cache(async (tenantId: string): Promise<Map<string, string | null>> => {
  try {
    const linhas = await getPrisma().sector.findMany({ where: { tenantId }, select: { code: true, hrCompanies: true } });
    return new Map(linhas.map((l) => [l.code, l.hrCompanies]));
  } catch (err) {
    console.error("[empresas-do-rh] leitura das regras dos setores", err);
    return new Map();
  }
});

/**
 * As empresas marcadas como do escritório (`Company.isOfficeCompany`, a mesma
 * marca da ficha da empresa, MEL-1141), pela consulta de
 * src/lib/empresas/doEscritorioServidor.ts. Erro = nenhuma, e a tela não cai.
 */
async function marcadasDoEscritorio(tenantId: string): Promise<ReadonlySet<string>> {
  if (!tenantId) return new Set();
  try {
    return new Set(await empresasDoEscritorio(tenantId));
  } catch (err) {
    console.error("[empresas-do-rh] leitura das empresas do escritório", err);
    return new Set();
  }
}

/** Uma empresa que dá para marcar como do escritório, com o que o campo de empresa mostra. */
export type EmpresaParaMarcar = { id: string; nome: string; cnpj: string | null; logoUrl: string | null; matrizId: string | null };

/**
 * As empresas do bloco "Empresas que o setor vê no RH", em Setores e módulos:
 * as marcadas como do escritório (mesmo inativas, para dar para desmarcar) e
 * as ativas que ainda não são, para marcar. Por nome de exibição. Erro (a
 * coluna ainda não existir) = listas vazias, e o bloco não derruba a tela.
 */
export async function empresasDaRegraDoRh(tenantId: string): Promise<{ doEscritorio: { id: string; nome: string }[]; paraMarcar: EmpresaParaMarcar[] }> {
  try {
    const empresas = await getPrisma().company.findMany({
      where: { tenantId, OR: [{ isOfficeCompany: true }, { status: "ACTIVE" }] },
      select: { id: true, name: true, displayName: true, isOfficeCompany: true, cnpj: true, logoUrl: true, parentCompanyId: true },
    });
    const porNome = empresas.map((e) => ({ id: e.id, nome: nomeExibicao(e), doEscritorio: e.isOfficeCompany, cnpj: e.cnpj, logoUrl: e.logoUrl, matrizId: e.parentCompanyId })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return {
      doEscritorio: porNome.filter((e) => e.doEscritorio).map(({ id, nome }) => ({ id, nome })),
      // Com CNPJ, logo e matriz: o campo de empresa busca pelo CNPJ e recua a filial (escolha 19.4).
      paraMarcar: porNome.filter((e) => !e.doEscritorio).map(({ id, nome, cnpj, logoUrl, matrizId }) => ({ id, nome, cnpj, logoUrl, matrizId })),
    };
  } catch (err) {
    console.error("[empresas-do-rh] empresas do bloco da regra", err);
    return { doEscritorio: [], paraMarcar: [] };
  }
}

/** O alcance de quem pede nas telas de RH. Ver `alcanceNoRh`. */
export async function lerAlcanceNoRh(ctx: Pick<AuthContext, "tenantId" | "role" | "sectors">): Promise<AlcanceNoRh> {
  if (!ctx.tenantId || isFullAccess(ctx.role)) return ALCANCE_TOTAL;
  const regras = await regrasDoEscritorio(ctx.tenantId);
  // Sem nenhum setor dos de quem pede com regra, é todas: nem lê os módulos.
  if (!ctx.sectors.some((s) => lerEmpresasDoRh(regras.get(s)) !== "TODAS")) return ALCANCE_TOTAL;
  try {
    const setores = await setoresDasTelasDoRh(ctx.tenantId);
    return alcanceNoRh(ctx, setores, (s) => lerEmpresasDoRh(regras.get(s)));
  } catch (err) {
    console.error("[empresas-do-rh] leitura dos setores das telas de RH", err);
    return ALCANCE_TOTAL;
  }
}

/** A lista de empresas de uma tela de RH, sem as que ficam fora do alcance. */
export async function filtrarEmpresasDoRh<E extends { id: string }>(ctx: Pick<AuthContext, "tenantId" | "role" | "sectors">, empresas: readonly E[]): Promise<E[]> {
  const alcance = await lerAlcanceNoRh(ctx);
  if (alcanceTotal(alcance)) return [...empresas];
  return filtrarNoAlcance(empresas, alcance, await marcadasDoEscritorio(ctx.tenantId));
}

/** A recusa quando alguma das empresas está fora do alcance; `null` quando todas cabem. */
export async function recusaDoRh(ctx: Pick<AuthContext, "tenantId" | "role" | "sectors">, empresas: readonly (string | null | undefined)[]): Promise<string | null> {
  const ids = empresas.filter((id): id is string => typeof id === "string" && id.length > 0);
  if (ids.length === 0) return null;
  const alcance = await lerAlcanceNoRh(ctx);
  if (alcanceTotal(alcance)) return null;
  return motivoForaDoRh(alcance, ids, await marcadasDoEscritorio(ctx.tenantId));
}
