// As entregas com prazo num período, de todos os setores (17/12/2026, FUN-1430).
//
// O que entra: a obrigação (pelo prazo legal), a tarefa do quadro com prazo, o
// processo societário e a transferência. Subatividade, candidato, cartão de
// processo e de solicitação ficam de fora, para nada contar duas vezes.

import { getPrisma } from "@/lib/prisma";
import { setorDoModulo } from "@/lib/modules";
import { nomeExibicao } from "@/lib/companyName";
import { saoPauloParts } from "@/lib/agenda";
import { SO_EMPRESA_DE_VERDADE } from "@/lib/demonstracao/marca";
import { dataDaConclusao } from "@/lib/kanban/conclusao";
import { diaDoPrazo } from "@/lib/gestao/regras";
import { assuntoDaTransferencia, SO_DO_CONNECT } from "@/lib/handoffs";
import { enderecoDaTarefa, enderecoDe } from "@/lib/enderecoCurto";
import { somarDias } from "./datas";
import type { Entrega } from "./entregas";

const dia = (d: Date | null) => (d ? saoPauloParts(d).dateKey : null);
const instante = (d: string) => new Date(`${d}T00:00:00Z`);

export async function entregasDoPeriodo(tenantId: string, de: string, ate: string): Promise<Entrega[]> {
  const prisma = getPrisma();
  // Um dia de folga de cada lado: o prazo com hora pode ser de outro dia em UTC.
  const janela = { gte: instante(de), lt: instante(somarDias(ate, 2)) };
  const dentro = (p: string) => p >= de && p <= ate;
  const [setorDoSocietario, obrigacoes, tarefas, processos, transferencias] = await Promise.all([
    setorDoModulo(tenantId, "societario_processos"),
    prisma.obrigacaoGerada.findMany({
      where: { tenantId, dataLegal: { gte: de, lte: ate }, pipelineItemId: { not: null }, company: SO_EMPRESA_DE_VERDADE },
      select: {
        id: true,
        dataLegal: true,
        modelo: { select: { nome: true } },
        company: { select: { name: true, displayName: true } },
        pipelineItem: { select: { id: true, number: true, pipelineId: true, concludedAt: true, updatedAt: true, stage: { select: { type: true } }, pipeline: { select: { sectorCode: true } } } },
      },
    }),
    prisma.pipelineItem.findMany({
      where: { tenantId, dueDate: janela, parentItemId: null, processId: null, serviceRequestId: null, candidatura: { is: null }, obrigacaoGerada: { is: null }, pipeline: { active: true } },
      select: { id: true, number: true, title: true, entityType: true, entityId: true, pipelineId: true, dueDate: true, concludedAt: true, updatedAt: true, stage: { select: { type: true } }, pipeline: { select: { sectorCode: true, name: true } } },
    }),
    prisma.process.findMany({
      where: { tenantId, dueAt: janela, status: { notIn: ["CANCELADO", "INDEFERIDO"] }, company: SO_EMPRESA_DE_VERDADE },
      select: { id: true, number: true, status: true, dueAt: true, concludedAt: true, type: { select: { name: true } }, company: { select: { name: true, displayName: true } } },
    }),
    prisma.handoffSector.findMany({
      where: { tenantId, handoff: { ...SO_DO_CONNECT, prazo: { gte: instante(de), lte: instante(ate) } } },
      select: { id: true, sectorCode: true, status: true, resolvedAt: true, handoffId: true, handoff: { select: { number: true, prazo: true, subject: true, message: true, description: true } } },
    }),
  ]);

  const semTitulo = [...new Set(tarefas.filter((t) => !t.title && t.entityType === "COMPANY" && t.entityId).map((t) => t.entityId!))];
  const nomes = new Map(
    (semTitulo.length > 0 ? await prisma.company.findMany({ where: { tenantId, id: { in: semTitulo } }, select: { id: true, name: true, displayName: true } }) : []).map((e) => [e.id, nomeExibicao(e)]),
  );

  return [
    ...obrigacoes.flatMap((o): Entrega[] =>
      o.pipelineItem
        ? [
            {
              id: o.id,
              tipo: "obrigacao",
              setor: o.pipelineItem.pipeline.sectorCode,
              prazo: o.dataLegal,
              concluida: dia(dataDaConclusao(o.pipelineItem, o.pipelineItem.stage.type)),
              titulo: `${o.modelo.nome} · ${nomeExibicao(o.company)}`,
              href: enderecoDaTarefa(o.pipelineItem.pipelineId, o.pipelineItem),
            },
          ]
        : [],
    ),
    ...tarefas.map((t): Entrega => ({
      id: t.id,
      tipo: "tarefa",
      setor: t.pipeline.sectorCode,
      prazo: diaDoPrazo(t.dueDate!),
      concluida: dia(dataDaConclusao(t, t.stage.type)),
      titulo: `${t.title ?? (t.entityId ? nomes.get(t.entityId) : null) ?? "Tarefa sem título"} · ${t.pipeline.name}`,
      href: enderecoDaTarefa(t.pipelineId, t),
    })),
    ...processos.map((p): Entrega => ({
      id: p.id,
      tipo: "processo",
      setor: setorDoSocietario ?? "societario",
      prazo: diaDoPrazo(p.dueAt!),
      concluida: p.status === "CONCLUIDO" ? dia(p.concludedAt) : null,
      titulo: `${p.type.name} · ${nomeExibicao(p.company)}`,
      href: enderecoDe("processo", p),
    })),
    ...transferencias.map((h): Entrega => ({
      id: h.id,
      tipo: "transferencia",
      setor: h.sectorCode,
      prazo: h.handoff.prazo!.toISOString().slice(0, 10),
      concluida: h.status === "DONE" ? dia(h.resolvedAt) : null,
      titulo: assuntoDaTransferencia(h.handoff) ?? `Transferência nº ${h.handoff.number}`,
      href: enderecoDe("transferencia", { id: h.handoffId, number: h.handoff.number }),
    })),
  ].filter((e) => dentro(e.prazo));
}
