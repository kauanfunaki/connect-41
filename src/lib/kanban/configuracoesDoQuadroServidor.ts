// Os números das abas das Configurações do Quadro de tarefas (06/12/2026,
// MEL-1136): quantos gatilhos o setor tem na Abertura automática e quantas
// tags ele cadastrou. Lê o banco: só no servidor.

import { getPrisma } from "@/lib/prisma";

export type ContagensDasConfiguracoes = { gatilhos: number; tags: number };

export async function contagensDasConfiguracoes(tenantId: string, sectorCode: string): Promise<ContagensDasConfiguracoes> {
  const prisma = getPrisma();
  const [gatilhos, tags] = await Promise.all([
    // Só os dos quadros que existem: o quadro arquivado leva os gatilhos dele.
    prisma.gatilhoDoQuadro.count({ where: { tenantId, sectorCode, pipeline: { active: true } } }),
    prisma.tag.count({ where: { tenantId, sectorCode } }),
  ]);
  return { gatilhos, tags };
}
