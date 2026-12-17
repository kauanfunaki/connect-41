// Valora no Connect: o que o escritório guardou por cima do catálogo modelo.
// O cálculo é do motor (./motor); aqui só se lê e se monta o catálogo do tenant.

import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canActOnSector, canManageSector, canViewSector } from "@/lib/auth/context";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { getModuleDef } from "@/lib/module-catalog";
import { nomeExibicao } from "@/lib/companyName";
import { CAMPOS_DA_EMPRESA_NO_SELETOR, opcoesDeEmpresa } from "@/lib/empresas/opcoesDoSeletor";
import {
  aplicarAjustes,
  MODELO_41,
  normalizarAjustes,
  normalizarParametros,
  PARAMETROS_PADRAO,
  type AjusteSetor,
  type Catalogo,
  type ParametrosPreco,
} from "./motor";

export const MODULO_VALORA = "gestao_valora";

export type ConfigDoValora = {
  catalogo: Catalogo;
  ajustes: AjusteSetor[];
  parametros: ParametrosPreco;
  /** false = nunca salvo: custos zerados, preço só com rateio. */
  configurado: boolean;
};

export async function configDoValora(tenantId: string): Promise<ConfigDoValora> {
  const salvo = await getPrisma().valoraConfig.findUnique({ where: { tenantId } });
  const ajustes = (salvo && normalizarAjustes(salvo.ajustes, MODELO_41)) ?? [];
  const parametros = (salvo && normalizarParametros(salvo.parametros)) ?? PARAMETROS_PADRAO;
  return { catalogo: aplicarAjustes(MODELO_41, ajustes), ajustes, parametros, configurado: !!salvo };
}

/**
 * As empresas do campo "Cliente no Connect" da proposta (BUG-1401): as em
 * atividade e as em prospecção, com as já ligadas (`ligadas`) mesmo que tenham
 * saído — sem elas na lista, salvar o retorno tiraria a ligação.
 */
export async function empresasParaAProposta(tenantId: string, ligadas: (string | null)[]) {
  const ids = [...new Set(ligadas.filter((id): id is string => id !== null))];
  const empresas = await getPrisma().company.findMany({
    where: { tenantId, OR: [{ status: { in: ["ACTIVE", "PROSPECT"] } }, { id: { in: ids } }] },
    select: CAMPOS_DA_EMPRESA_NO_SELETOR,
  });
  return opcoesDeEmpresa(empresas.map((e) => ({ ...e, nome: nomeExibicao(e) })));
}

/** Quem pode ver as telas do Valora, e o que pode fazer nelas. null = não vê (a página dá 404). */
export async function acessoAoValora() {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return null;
  const setor = (await setoresDoModulo(ctx.tenantId, MODULO_VALORA)) ?? [getModuleDef(MODULO_VALORA)!.sectorCode];
  if (!canViewSector(ctx, setor)) return null;
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_VALORA))) return null;
  return {
    tenantId: ctx.tenantId,
    podeSimular: canActOnSector(ctx, setor),
    /** Custo de equipe e margem são confidenciais: só administrador do setor. */
    podeGerir: canManageSector(ctx, setor),
  };
}
