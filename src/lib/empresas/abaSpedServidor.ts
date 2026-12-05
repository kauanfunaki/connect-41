// A leitura da aba SPED da ficha da empresa (04/12/2026, MIG-1056, Empresas A).
// A regra pura está em `abaSped.ts`; aqui, o banco e as permissões.

import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { canWriteEntity } from "@/lib/auth/policy";
import { podeNoModulo } from "@/lib/auth/modulo";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";
import { MODULOS_SPED } from "@/lib/fiscal/menu-sped";
import { perfilGuardadoSchema } from "@/lib/fiscal/sped/local/dominio";
import type { CadastroDaAbaSped, ValoresDaAbaSped } from "@/lib/empresas/abaSped";

export type AbaSpedDaFicha = { valores: ValoresDaAbaSped; podeCadastro: boolean; podePerfil: boolean; contabilistaPadrao: string | null };

async function semTabela<T>(leitura: Promise<T>): Promise<T | null> {
  try {
    return await leitura;
  } catch (err) {
    if (isPrismaMissingTableError(err)) return null;
    throw err;
  }
}

/**
 * A aba aparece para quem vê alguma tela do SPED do Fiscal, e só em empresa
 * com CNPJ (o SPED é por estabelecimento). Sem ela, `null`.
 */
export async function abaSpedDaFicha(ctx: AuthContext, empresa: CadastroDaAbaSped & { id: string; cnpj: string | null }): Promise<AbaSpedDaFicha | null> {
  if (!/^\d{14}$/.test(empresa.cnpj?.replace(/\D/g, "") ?? "")) return null;
  const vistos = await Promise.all([...MODULOS_SPED].map((m) => podeNoModulo(ctx, m, "ver")));
  if (!vistos.some(Boolean)) return null;

  const prisma = getPrisma();
  const [podePerfil, perfil, padrao] = await Promise.all([
    podeNoModulo(ctx, "fiscal_configuracoes", "gerir"),
    semTabela(prisma.spedFiscalProfile.findUnique({ where: { tenantId_companyId: { tenantId: ctx.tenantId, companyId: empresa.id } }, select: { data: true } })),
    semTabela(prisma.tenantSpedConfig.findUnique({ where: { tenantId: ctx.tenantId }, select: { contabilistaNome: true } })),
  ]);
  const guardado = perfilGuardadoSchema.safeParse(perfil?.data ?? {});
  const t = (v: string | null | undefined) => v ?? "";
  return {
    valores: {
      spedIndPerfil: t(empresa.spedIndPerfil),
      stateRegistration: t(empresa.stateRegistration),
      codMunicipioIbge: t(empresa.codMunicipioIbge),
      dominioBranchCode: t(empresa.dominioBranchCode),
      contabilistaNome: t(empresa.contabilistaNome),
      contabilistaCpf: t(empresa.contabilistaCpf),
      contabilistaCrc: t(empresa.contabilistaCrc),
      icmsCodReceita: guardado.success ? t(guardado.data.icmsCodReceita) : "",
      icmsDiaVencimento: guardado.success ? t(guardado.data.icmsDiaVencimento) : "",
    },
    podeCadastro: canWriteEntity(ctx),
    podePerfil,
    contabilistaPadrao: padrao?.contabilistaNome?.trim() || null,
  };
}
