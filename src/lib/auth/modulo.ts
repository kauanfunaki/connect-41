import { notFound } from "next/navigation";
import { getAuthContext, canViewSector, canActOnSector, canManageSector, type AuthContext } from "@/lib/auth/context";
import { podeExportar } from "@/lib/auth/papeis";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { abreTelaNova } from "@/lib/telasEscondidas";

// Porta de entrada das telas e das ações de um módulo (02/10/2026).
//
// O BPO e o Societário já repetiam, tela a tela, o mesmo gate: o setor que opera
// o módulo neste escritório + o módulo ligado. O DP, os Indicadores de RH e os
// Candidatos não tinham gate nenhum — qualquer pessoa do escritório abria férias,
// rescisões, afastamentos e currículos digitando o endereço, e gravava neles
// com um perfil de coordenador de outro setor. Este arquivo é o gate num lugar
// só, para as telas que faltavam (e para as que vierem).

/** O que a pessoa precisa poder fazer no setor do módulo. */
export type NivelNoModulo = "ver" | "agir" | "gerir" | "exportar";

/**
 * A regra, sem banco: pode se o módulo está ligado e o perfil alcança o setor
 * no nível pedido. Os níveis são os de sempre — `canViewSector`,
 * `canActOnSector` e `canManageSector` — e "gerir" é o que as ações antigas
 * pediam com `canWrite(role)`, só que preso ao setor certo.
 *
 * `setor` aceita os setores da tela (21/10/2026): uma tela ligada a mais de um
 * setor abre para quem alcança algum deles, no mesmo nível.
 */
export function alcancaModulo(ctx: AuthContext, setor: string | readonly string[], ligado: boolean, nivel: NivelNoModulo): boolean {
  if (!ligado) return false;
  if (nivel === "gerir") return canManageSector(ctx, setor);
  if (nivel === "agir") return canActOnSector(ctx, setor);
  // "exportar" (02/12/2026, FUN-962): quem vê exporta — ver `podeExportar`.
  if (nivel === "exportar") return podeExportar(ctx, setor);
  return canViewSector(ctx, setor);
}

async function situacaoDoModulo(tenantId: string, modulo: string) {
  const [setor, ligado] = await Promise.all([setoresDoModulo(tenantId, modulo), isModuleEnabled(tenantId, modulo)]);
  return { setor, ligado };
}

/** Se a pessoa alcança o módulo — para ações e para esconder link de tela que ela não abre. */
export async function podeNoModulo(ctx: AuthContext, modulo: string, nivel: NivelNoModulo): Promise<boolean> {
  if (!ctx.tenantId) return false;
  const { setor, ligado } = await situacaoDoModulo(ctx.tenantId, modulo);
  return setor !== null && alcancaModulo(ctx, setor, ligado, nivel) && abreTelaNova(ctx, modulo, setor);
}

/**
 * Para a página de um módulo: devolve o contexto e os setores da tela (o dono
 * primeiro), ou responde 404 — o mesmo de uma rota que não existe, para não
 * confirmar a quem não é do setor que a tela existe.
 */
export async function abrirTelaDoModulo(modulo: string): Promise<{ ctx: AuthContext; setor: string[] }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  const { setor, ligado } = await situacaoDoModulo(ctx.tenantId, modulo);
  // A tela nova ainda só na Tech (09/12/2026, FUN-1169) não abre para o
  // administrador e a Diretoria de fora da Tech — ver src/lib/telasEscondidas.ts.
  if (setor === null || !alcancaModulo(ctx, setor, ligado, "ver") || !abreTelaNova(ctx, modulo, setor)) notFound();
  return { ctx, setor };
}
