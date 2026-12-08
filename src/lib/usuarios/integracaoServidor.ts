import { getPrisma } from "@/lib/prisma";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { EMAIL_DA_INTEGRACAO, NOME_DA_INTEGRACAO, PAPEL_DA_INTEGRACAO, SEM_SENHA } from "./integracao";

// O usuário técnico "Integração" no banco (08/12/2026, FUN-1217). As regras
// estão em `integracao.ts`.

/**
 * O técnico do escritório: o que já existe, ou um novo. Um por escritório — a
 * linha única por escritório e e-mail barra o segundo, e quem perde a corrida
 * lê o que a outra chamada criou.
 */
export async function garantirUsuarioDaIntegracao(tenantId: string): Promise<{ id: string }> {
  const db = getPrisma();
  const onde = { tenantId, technical: true } as const;
  const existente = await db.user.findFirst({ where: onde, select: { id: true }, orderBy: { createdAt: "asc" } });
  if (existente) return existente;
  try {
    return await db.user.create({
      data: {
        tenantId, name: NOME_DA_INTEGRACAO, email: EMAIL_DA_INTEGRACAO, passwordHash: SEM_SENHA,
        role: PAPEL_DA_INTEGRACAO, active: false, technical: true,
      },
      select: { id: true },
    });
  } catch (e) {
    if (!isPrismaUniqueError(e)) throw e;
    const outro = await db.user.findFirst({ where: onde, select: { id: true }, orderBy: { createdAt: "asc" } });
    if (!outro) throw e;
    return outro;
  }
}
