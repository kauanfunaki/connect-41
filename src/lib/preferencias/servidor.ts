// As preferências de tela por pessoa e workspace (18/12/2026, MEL-1476) — a
// leitura e a gravação no banco (`UsuarioPreferencia`). Começou com a ordem das
// listas dos Arquivos; as pastas fixadas, os recentes e o modo de exibição por
// pasta usam as mesmas funções, com chaves novas.
//
// Preferência não derruba tela: erro de banco (inclusive a tabela ainda não
// existir, se o deploy vier antes da migration) vira "sem preferência" na
// leitura e "não gravou" na gravação. Quem lê confere o valor — ele volta do
// banco como JSON qualquer.

import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { AuthContext } from "@/lib/auth/context";

/** As chaves em uso. Chave nova entra aqui, para não haver duas grafias da mesma. */
export const CHAVES_DE_PREFERENCIA = {
  ordemDasEmpresas: "arquivos.ordem.empresas",
  ordemDaPasta: "arquivos.ordem.pasta",
  /** As pastas e empresas fixadas no início dos Arquivos (18/12/2026, MEL-1477, H1). */
  fixadasDosArquivos: "arquivos.fixadas",
  /** As últimas pastas que a pessoa abriu nos Arquivos (H1). */
  recentesDosArquivos: "arquivos.recentes",
  /** Detalhes ou Grade em cada pasta, o tamanho da grade e as sugestões fechadas (18/12/2026, MEL-1478, I3). */
  exibicaoDosArquivos: "arquivos.exibicao",
} as const;
export type ChaveDePreferencia = (typeof CHAVES_DE_PREFERENCIA)[keyof typeof CHAVES_DE_PREFERENCIA];

const quem = (ctx: Pick<AuthContext, "userId" | "tenantId">) => (ctx.userId && ctx.tenantId ? { userId: ctx.userId, tenantId: ctx.tenantId } : null);

/** O valor guardado, como veio do banco, ou `null` (sem linha, sem sessão ou erro). */
export async function lerPreferencia(ctx: Pick<AuthContext, "userId" | "tenantId">, chave: ChaveDePreferencia): Promise<unknown> {
  const dono = quem(ctx);
  if (!dono) return null;
  try {
    const linha = await getPrisma().usuarioPreferencia.findUnique({
      where: { tenantId_userId_chave: { ...dono, chave } },
      select: { valor: true },
    });
    return linha?.valor ?? null;
  } catch (err) {
    console.error("[lerPreferencia]", chave, err);
    return null;
  }
}

/** Grava por cima; `null` apaga (volta ao padrão da tela). `false` quando não deu. */
export async function gravarPreferencia(ctx: Pick<AuthContext, "userId" | "tenantId">, chave: ChaveDePreferencia, valor: Prisma.InputJsonValue | null): Promise<boolean> {
  const dono = quem(ctx);
  if (!dono) return false;
  try {
    const prisma = getPrisma();
    if (valor === null) {
      await prisma.usuarioPreferencia.deleteMany({ where: { ...dono, chave } });
      return true;
    }
    await prisma.usuarioPreferencia.upsert({
      where: { tenantId_userId_chave: { ...dono, chave } },
      create: { ...dono, chave, valor },
      update: { valor },
    });
    return true;
  } catch (err) {
    // Duas abas gravando ao mesmo tempo, ou a tabela ainda não existe: fica como estava.
    console.error("[gravarPreferencia]", chave, err);
    return false;
  }
}
