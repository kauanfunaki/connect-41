// A procedência anotada das regras fiscais (05/12/2026, MIG-1056): a leitura
// com Prisma da aba Regras. Do escritório, pela chave estável da regra (o `id`
// de `regras.ts`). Sem a tabela (a migration ainda não rodou), as regras saem
// como antes, sem procedência, e `semTabela` desliga o "Anotar".

import "server-only";
import { getPrisma } from "@/lib/prisma";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";
import type { AnotacaoDeProcedencia } from "./regras";

export async function lerProcedencias(tenantId: string): Promise<{ anotacoes: Map<string, AnotacaoDeProcedencia>; semTabela: boolean }> {
  const db = getPrisma();
  let linhas;
  try {
    linhas = await db.spedFiscalRuleSource.findMany({ where: { tenantId } });
  } catch (err) {
    if (isPrismaMissingTableError(err)) return { anotacoes: new Map(), semTabela: true };
    throw err;
  }
  const ids = [...new Set(linhas.map((l) => l.updatedById))];
  const pessoas = ids.length ? await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nome = new Map(pessoas.map((p) => [p.id, p.name]));
  return {
    anotacoes: new Map(linhas.map((l) => [l.ruleKey, { fonte: l.source, observacao: l.note, por: nome.get(l.updatedById) ?? "Usuário removido", em: l.updatedAt.toISOString() }])),
    semTabela: false,
  };
}
