// A regra de `salarioRestrito.ts` com o banco — o porquê está lá.

import type { AuthContext } from "@/lib/auth/context";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { empresasDoEscritorio } from "@/lib/empresas/doEscritorioServidor";
import { lerSetoresQueVeemSalario, setoresDoModulo } from "@/lib/modules";
import { entraSoPeloTambemEm, motivoDoSalarioRestrito, tambemEmLiberaOSalario, type MotivoDoSalarioRestrito } from "@/lib/dp2/salarioRestrito";

/**
 * Por que o salário da empresa fica restrito para quem abre a tela `modulo`
 * com estes setores (o dono primeiro).
 */
export async function salarioRestrito(ctx: AuthContext, modulo: string, setoresDaTela: readonly string[], companyId: string): Promise<MotivoDoSalarioRestrito> {
  const soPeloTambemEm = entraSoPeloTambemEm(ctx, setoresDaTela);
  const daEquipe = (await empresasDoEscritorio(ctx.tenantId)).includes(companyId);
  if (!soPeloTambemEm && !daEquipe) return null;
  const tambemEmLiberado = soPeloTambemEm ? tambemEmLiberaOSalario(ctx, setoresDaTela, await lerSetoresQueVeemSalario(ctx.tenantId, modulo)) : false;
  // A opção desligada já basta para restringir: nem pergunta a permissão.
  if (soPeloTambemEm && !tambemEmLiberado) return "tambem-em";
  const temPermissaoDeSalario = await canViewSensitiveField(ctx, "SALARIO");
  return motivoDoSalarioRestrito({ temPermissaoDeSalario, soPeloTambemEm, tambemEmLiberado, daEquipe });
}

/**
 * O mesmo, para ação e rota de arquivo, que sabem o módulo mas não os setores.
 * Com mais de um módulo (a competência e o 13º), restringe só se restringir em
 * todos os que a pessoa alcança — quem é do DP por um deles vê.
 */
export async function salarioRestritoNoModulo(ctx: AuthContext, modulos: string | readonly string[], companyId: string): Promise<MotivoDoSalarioRestrito> {
  const lista = typeof modulos === "string" ? [modulos] : modulos;
  let motivo: MotivoDoSalarioRestrito = null;
  for (const m of lista) {
    const setores = (await setoresDoModulo(ctx.tenantId, m)) ?? [];
    const deste = await salarioRestrito(ctx, m, setores, companyId);
    if (deste === null) return null;
    motivo ??= deste;
  }
  return motivo;
}
