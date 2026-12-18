// A porta comum das telas do Contábil da onda 2 (18/12/2026: Imobilizado,
// Distribuição de lucros, Carta de responsabilidade e Conciliação de contas):
// quem chama a ação ou a rota pode no módulo, e a empresa é deste escritório e,
// com uma em foco ("Trabalhando em"), dentro dele.

import "server-only";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { podeNoModulo, type NivelNoModulo } from "@/lib/auth/modulo";
import { getPrisma } from "@/lib/prisma";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { ehUuid } from "@/lib/contabil-core/entradas";

export type EmpresaDaPorta = { id: string; name: string; displayName: string | null; cnpj: string | null; dominioBranchCode: string | null };

export type PortaAberta = { ok: true; ctx: AuthContext; tenantId: string; userId: string; empresa: EmpresaDaPorta } | { ok: false; erro: string; status: number };

/** A pessoa pode no módulo no nível pedido, e a empresa é dela. */
export async function abrirPortaDoContabil(modulo: string, nivel: NivelNoModulo, companyId: string | null | undefined): Promise<PortaAberta> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { ok: false, erro: "Entre de novo no Connect.", status: 401 };
  if (!(await podeNoModulo(ctx, modulo, nivel))) return { ok: false, erro: "Você não tem permissão para isso nesta tela.", status: 403 };
  const id = String(companyId ?? "");
  const empresa = ehUuid(id)
    ? await getPrisma().company.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { id: true, name: true, displayName: true, cnpj: true, dominioBranchCode: true } })
    : null;
  if (!empresa) return { ok: false, erro: "Empresa não encontrada.", status: 404 };
  const fora = await recusaDoFoco(ctx, [empresa.id]);
  if (fora) return { ok: false, erro: fora, status: 409 };
  return { ok: true, ctx, tenantId: ctx.tenantId, userId: ctx.userId, empresa };
}

/** "AAAA-MM-DD" de uma coluna `@db.Date`. */
export const diaDoBanco = (d: Date) => d.toISOString().slice(0, 10);

/** Uma coluna `@db.Date` de "AAAA-MM-DD". */
export const diaParaOBanco = (dia: string) => new Date(`${dia}T00:00:00Z`);

/** Centavos de um `Decimal` do Prisma (ou de texto), sem ponto flutuante acumulado. */
export function centavosDoDecimal(v: { toString(): string } | null | undefined): number {
  if (v === null || v === undefined) return 0;
  const [inteiro, frac = ""] = v.toString().split(".");
  const negativo = inteiro.startsWith("-");
  const c = Math.abs(Number(inteiro)) * 100 + Number((frac + "00").slice(0, 2));
  return negativo ? -c : c;
}

/** Texto do `Decimal` para gravar, a partir de centavos. */
export function decimalDeCentavos(c: number): string {
  const s = Math.abs(c).toString().padStart(3, "0");
  return `${c < 0 ? "-" : ""}${s.slice(0, -2)}.${s.slice(-2)}`;
}
