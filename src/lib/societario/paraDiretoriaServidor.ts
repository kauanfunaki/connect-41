// "Para a diretoria" no servidor (02/12/2026, funcionalidade-989): os comentários
// marcados, com o processo e o autor, e quem recebe o resumo. A regra mora em
// `paraDiretoria.ts`.

import { getPrisma } from "@/lib/prisma";
import { enderecoDe, segmentoDaTarefa } from "@/lib/enderecoCurto";
import { boardPath } from "@/lib/kanbanPaths";
import { nomeExibicao } from "@/lib/companyName";
import { lerDiretoria, textoDoComentario, type AvisoDoResumo } from "./paraDiretoria";

export type AvisoNaTela = AvisoDoResumo & {
  id: string;
  /** O cartão do processo no Quadro, onde o comentário mora. */
  hrefDoCartao: string;
  resumidoEm: Date | null;
};

/** Os avisos dos últimos `dias` (e, com `soPendentes`, só os que ainda não entraram num resumo). */
export async function avisosParaDiretoria(tenantId: string, opcoes: { dias: number; soPendentes?: boolean }): Promise<AvisoNaTela[]> {
  const prisma = getPrisma();
  const desde = new Date(Date.now() - opcoes.dias * 86_400_000);
  const avisos = await prisma.avisoParaDiretoria.findMany({
    where: { tenantId, createdAt: { gte: desde }, ...(opcoes.soPendentes ? { resumidoEm: null } : {}) },
    orderBy: { createdAt: "desc" },
    take: 500,
    select: { id: true, activityId: true, pipelineItemId: true, processId: true, resumidoEm: true },
  });
  if (avisos.length === 0) return [];

  const [comentarios, cartoes, processos] = await Promise.all([
    prisma.activity.findMany({
      where: { tenantId, id: { in: avisos.map((a) => a.activityId) } },
      select: { id: true, content: true, createdAt: true, user: { select: { name: true } } },
    }),
    prisma.pipelineItem.findMany({
      where: { tenantId, id: { in: [...new Set(avisos.map((a) => a.pipelineItemId))] } },
      select: { id: true, number: true, title: true, pipelineId: true },
    }),
    prisma.process.findMany({
      where: { tenantId, id: { in: [...new Set(avisos.map((a) => a.processId).filter((p): p is string => !!p))] } },
      select: { id: true, number: true, type: { select: { name: true } }, company: { select: { name: true, displayName: true } } },
    }),
  ]);
  const comentarioPorId = new Map(comentarios.map((c) => [c.id, c]));
  const cartaoPorId = new Map(cartoes.map((c) => [c.id, c]));
  const processoPorId = new Map(processos.map((p) => [p.id, p]));

  const lista: AvisoNaTela[] = [];
  for (const a of avisos) {
    // Comentário apagado sai da visão e do resumo.
    const c = comentarioPorId.get(a.activityId);
    const cartao = cartaoPorId.get(a.pipelineItemId);
    if (!c || !cartao) continue;
    const p = a.processId ? processoPorId.get(a.processId) : undefined;
    const hrefDoCartao = `${boardPath({ id: cartao.pipelineId })}/itens/${segmentoDaTarefa(cartao)}`;
    lista.push({
      id: a.id,
      processoNumero: p?.number ?? null,
      processoTitulo: p ? `${p.type.name} · ${nomeExibicao(p.company)}` : (cartao.title ?? "Cartão do Quadro"),
      comentario: textoDoComentario(c.content ?? ""),
      autor: c.user.name,
      quando: c.createdAt,
      href: p ? enderecoDe("processo", p) : hrefDoCartao,
      hrefDoCartao,
      resumidoEm: a.resumidoEm,
    });
  }
  return lista;
}

/** Quem recebe o resumo, com o nome (só gente ativa do escritório). */
export async function diretoriaDoResumo(tenantId: string): Promise<{ id: string; name: string }[]> {
  const prisma = getPrisma();
  const config = await prisma.tenantSocietarioConfig.findUnique({ where: { tenantId }, select: { diretoriaIds: true } });
  const ids = lerDiretoria(config?.diretoriaIds);
  if (ids.length === 0) return [];
  return prisma.user.findMany({ where: { tenantId, active: true, id: { in: ids } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
}
