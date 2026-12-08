import { getPrisma } from "@/lib/prisma";
import { isPrismaMissingTableError, isPrismaUniqueError } from "@/lib/prismaErrors";
import { PISTA_DA_COPIA_DO_OPS } from "./regras";

// A chave única (08/12/2026, fase 5 da API, FUN-1220): as chaves do Ops Center
// (a credencial do escritório e as chaves adicionais, `ops_…`) têm uma cópia em
// api_keys, com o mesmo hash e o escopo ops:* — a migration copiou as de antes, e
// aqui ficam as que nascem depois. Durante o ciclo de transição, o token `ops_`
// continua conferido nas tabelas do Ops (a fonte); a cópia é o inventário na
// tela da API, e as duas andam juntas: gerar ou revogar no Ops revoga a cópia
// antiga (e cria a nova); revogar a cópia na tela da API derruba o `ops_`.
// A chave c41k_ nova com ops:* vale no /api/ops por si (ops/servidor.ts).

export const ESCOPO_DO_OPS = "ops:*";

/** Depois de gerar, trocar ou revogar um token do Ops: a cópia antiga para, e a nova nasce. Falhar aqui não desfaz o Ops. */
export async function espelharTokenDoOps(tenantId: string, hashAntigo: string | null, hashNovo: string | null, nome: string): Promise<void> {
  const db = getPrisma();
  try {
    if (hashAntigo && hashAntigo !== hashNovo) {
      await db.apiKey.updateMany({ where: { tenantId, keyHash: hashAntigo, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    if (hashNovo) {
      await db.apiKey.create({
        data: { tenantId, name: nome.slice(0, 120), hint: PISTA_DA_COPIA_DO_OPS, keyHash: hashNovo, scopes: ESCOPO_DO_OPS, environment: "producao" },
      }).catch((err: unknown) => { if (!isPrismaUniqueError(err)) throw err; });
    }
  } catch (err) {
    if (isPrismaMissingTableError(err)) return;
    console.error("[chaves-api] cópia da chave do Ops", err instanceof Error ? err.name : "erro");
  }
}

/** A cópia foi revogada na tela da API: o token `ops_` de mesmo hash para também. */
export async function revogarOpsDaCopia(tenantId: string, keyHash: string): Promise<void> {
  const db = getPrisma();
  await db.opsApiCredential.updateMany({ where: { tenantId, tokenHash: keyHash }, data: { tokenHash: null, version: { increment: 1 } } });
  await db.opsApiKey.updateMany({ where: { tenantId, tokenHash: keyHash }, data: { tokenHash: null, version: { increment: 1 } } });
}
