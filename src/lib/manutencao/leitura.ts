import { cache } from "react";
import { getPrisma } from "@/lib/prisma";
import { isPrismaMissingColumnError } from "@/lib/prismaErrors";
import { MOTIVO_MAXIMO, lerModo, type ModoDaManutencao } from "@/lib/manutencao/regras";

// Telas em manutenção (13/11/2026) — o que está gravado no banco.

export type TelaEmManutencao = {
  /** O id desta manutenção: liberada e colocada de novo, é outro. */
  id: string;
  moduleCode: string;
  /** Bloqueio (o aviso no lugar da tela) ou teste (abre, com a faixa) — 04/12/2026, FUN-1038. */
  modo: ModoDaManutencao;
  motivo: string | null;
  /** No bloqueio, a previsão de volta; em teste, o "Em teste até". */
  previsao: Date | null;
  porNome: string;
  desde: Date;
};

const CAMPOS = { id: true, moduleCode: true, motivo: true, previsao: true, porNome: true, createdAt: true } as const;

/**
 * As telas em manutenção do escritório. Uma leitura por requisição (`cache()`):
 * layout, página do aviso e configuração pedem a mesma lista.
 *
 * Nunca derruba nada: sem a tabela (deploy antes da migration) ou com o banco
 * fora, nenhuma tela está em manutenção — o Connect de antes desta mudança.
 * Sem a coluna do modo (deploy antes da migration de 04/12/2026), todas são
 * bloqueio, como eram. `disponivel` diz à configuração se dá para salvar.
 */
export const lerTelasEmManutencao = cache(async (tenantId: string): Promise<{ telas: TelaEmManutencao[]; disponivel: boolean }> => {
  if (!tenantId) return { telas: [], disponivel: true };
  const db = getPrisma();
  try {
    const linhas = await db.tenantModuleMaintenance
      .findMany({ where: { tenantId }, select: { ...CAMPOS, modo: true }, orderBy: { createdAt: "asc" } })
      .catch(async (err: unknown) => {
        if (!isPrismaMissingColumnError(err)) throw err;
        const semModo = await db.tenantModuleMaintenance.findMany({ where: { tenantId }, select: CAMPOS, orderBy: { createdAt: "asc" } });
        return semModo.map((l) => ({ ...l, modo: "bloqueio" }));
      });
    return {
      telas: linhas.map((l) => ({
        id: l.id,
        moduleCode: l.moduleCode,
        modo: lerModo(l.modo),
        motivo: l.motivo,
        previsao: l.previsao,
        porNome: l.porNome,
        desde: l.createdAt,
      })),
      disponivel: true,
    };
  } catch (err) {
    console.error("[manutencao] leitura das telas em manutenção", err);
    return { telas: [], disponivel: false };
  }
});

/**
 * Põe a tela em manutenção, ou atualiza o modo, o motivo e a previsão de uma
 * que já está. O "desde" e quem colocou ficam os da primeira vez: trocar o
 * motivo não reinicia a contagem do aviso.
 *
 * Bloqueio grava também sem a coluna do modo (deploy antes da migration): é a
 * manutenção de emergência, e ela não pode esperar o banco. Em teste, sem a
 * coluna, o erro sobe e a configuração diz que falta a migration.
 */
export async function gravarManutencao(
  tenantId: string,
  moduleCode: string,
  dados: { modo: ModoDaManutencao; motivo: string | null; previsao: Date | null; porNome: string },
): Promise<void> {
  const motivo = dados.motivo?.trim().slice(0, MOTIVO_MAXIMO) || null;
  const gravar = (comModo: boolean) =>
    getPrisma().tenantModuleMaintenance.upsert({
      where: { tenantId_moduleCode: { tenantId, moduleCode } },
      create: { tenantId, moduleCode, motivo, previsao: dados.previsao, porNome: dados.porNome.slice(0, 120), ...(comModo ? { modo: dados.modo } : {}) },
      update: { motivo, previsao: dados.previsao, ...(comModo ? { modo: dados.modo } : {}) },
    });
  try {
    await gravar(true);
  } catch (err) {
    if (dados.modo !== "bloqueio" || !isPrismaMissingColumnError(err)) throw err;
    await gravar(false);
  }
}

/** Tira a tela da manutenção. Sem linha, não faz nada. */
export async function liberarTela(tenantId: string, moduleCode: string): Promise<void> {
  await getPrisma().tenantModuleMaintenance.deleteMany({ where: { tenantId, moduleCode } });
}
