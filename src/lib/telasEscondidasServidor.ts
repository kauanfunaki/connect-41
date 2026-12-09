import { lerTelasEmManutencao } from "@/lib/manutencao/leitura";
import { telasEscondidasDaPessoa } from "@/lib/telasEscondidas";

// As telas escondidas da pessoa (09/12/2026, FUN-1169), com as manutenções do
// banco — para as listas de telas do setor e da área. A regra mora em
// src/lib/telasEscondidas.ts; o layout chama a regra direto, porque já leu as
// manutenções. A leitura é uma por requisição (`cache()`) e nunca derruba a
// tela: sem a tabela, nenhuma tela está em manutenção.

export async function telasEscondidasParaQuem(
  ctx: { tenantId: string; role: string; sectors: readonly string[] },
  estados: readonly { code: string; sectorCodes: readonly string[] }[],
): Promise<ReadonlySet<string>> {
  const { telas } = await lerTelasEmManutencao(ctx.tenantId);
  return telasEscondidasDaPessoa({ quem: ctx, estados, manutencoes: telas, agora: new Date() });
}
