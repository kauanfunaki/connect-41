// As gerações do EFD Contribuições de um ano inteiro (04/12/2026, MIG-1056,
// fase 3): a aba SPED Contribuições mostra as 12 competências, com e sem
// arquivo. O Contribuições é da raiz do CNPJ, como no Gerar SPED.

import "server-only";
import { getPrisma } from "@/lib/prisma";
import { ROTULO_DO_STATUS, type StatusDaTarefa } from "@/lib/robo/tarefas";
import { mesesDasGeracoes, mesesDoAno, type GeracaoDoAno, type MesDoAno } from "../contribuicoes";

const ESTADOS = new Set<string>(Object.keys(ROTULO_DO_STATUS));

export async function geracoesDoAno(tenantId: string, raiz: string, ano: string, hoje = new Date()): Promise<MesDoAno[]> {
  const db = getPrisma();
  const linhas = await db.spedFiscalGeneration.findMany({
    where: { tenantId, raiz, obligation: "contribuicoes", competence: { in: mesesDoAno(ano) } },
    orderBy: { createdAt: "desc" },
    take: 240,
    select: { id: true, competence: true, robotTaskId: true, fileName: true, filePath: true, fileSha256: true, createdAt: true },
  });
  const tarefas = linhas.length ? await db.robotTask.findMany({ where: { tenantId, id: { in: linhas.map((g) => g.robotTaskId) } }, select: { id: true, status: true, payload: true } }) : [];
  const porTarefa = new Map(tarefas.map((t) => [t.id, t]));
  const geracoes = linhas.flatMap((g): GeracaoDoAno[] => {
    const t = porTarefa.get(g.robotTaskId);
    if (!t || !ESTADOS.has(t.status)) return [];
    const tipoSped = (() => { try { return (JSON.parse(t.payload) as { tipo_sped?: string }).tipo_sped === "1" ? "1" as const : "0" as const; } catch { return "0" as const; } })();
    return [{ id: g.id, competencia: g.competence, estado: t.status as StatusDaTarefa, tipoSped, pedidaEm: g.createdAt.toISOString(), arquivo: g.filePath && g.fileName && g.fileSha256 ? g.fileName : null }];
  });
  return mesesDasGeracoes(ano, geracoes, hoje);
}
