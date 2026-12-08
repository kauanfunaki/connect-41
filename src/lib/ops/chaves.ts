import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { espelharTokenDoOps } from "@/lib/chaves-api/ops";
import { hashToken, ErroOps } from "./servidor";

// As chaves adicionais do Ops. Desde 08/12/2026 (fase 5 da API, FUN-1220), cada
// token gerado ou revogado aqui tem a cópia na tela da API acompanhando
// (`espelharTokenDoOps`): a antiga para, a nova nasce com o escopo ops:*.

export const nomeChaveSchema = z.object({ name: z.string().trim().min(1, "Informe um nome para a chave.").max(120, "Use até 120 caracteres.") });
export type ChaveOps = { id: string; name: string; hasToken: boolean; version: number };
const nomeDaCopia = (nome: string) => `Ops Center: ${nome}`;
export async function listarChavesOps(tenantId: string): Promise<ChaveOps[]> {
  const keys = await getPrisma().opsApiKey.findMany({ where: { tenantId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, name: true, tokenHash: true, version: true } });
  return keys.map(({ tokenHash, ...key }) => ({ ...key, hasToken: Boolean(tokenHash) }));
}
export async function criarChaveOps(ctx: AuthContext, name: string) {
  if (!ctx.tenantId) throw new ErroOps("Entre novamente para continuar.", 401);
  const token = `ops_${randomBytes(32).toString("hex")}`;
  const key = await getPrisma().opsApiKey.create({ data: { tenantId: ctx.tenantId, name: nomeChaveSchema.parse({ name }).name, tokenHash: hashToken(token) }, select: { id: true, name: true, version: true } });
  await espelharTokenDoOps(ctx.tenantId, null, hashToken(token), nomeDaCopia(key.name));
  return { ...key, hasToken: true, token };
}
export async function alterarChaveOps(ctx: AuthContext, id: string, version: number, revogar = false) {
  const token = revogar ? null : `ops_${randomBytes(32).toString("hex")}`;
  const antes = await getPrisma().opsApiKey.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { name: true, tokenHash: true } });
  const result = await getPrisma().opsApiKey.updateMany({ where: { id, tenantId: ctx.tenantId, version, ...(revogar ? { tokenHash: { not: null } } : {}) }, data: { tokenHash: token ? hashToken(token) : null, version: { increment: 1 } } });
  if (result.count !== 1) throw new ErroOps("A chave mudou em outra aba ou está indisponível. Atualize e tente novamente.", 409);
  if (antes) await espelharTokenDoOps(ctx.tenantId, antes.tokenHash, token ? hashToken(token) : null, nomeDaCopia(antes.name));
  return { id, token, hasToken: !revogar, version: version + 1 };
}
