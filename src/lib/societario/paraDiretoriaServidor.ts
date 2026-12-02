// "Para a diretoria" no servidor (02/12/2026, funcionalidade-989): os comentários
// marcados, com o processo e o autor, e quem recebe o resumo. A regra mora em
// `paraDiretoria.ts`.

import { getPrisma } from "@/lib/prisma";
import { enderecoDe, segmentoDaTarefa } from "@/lib/enderecoCurto";
import { boardPath } from "@/lib/kanbanPaths";
import { nomeExibicao } from "@/lib/companyName";
import { saoPauloParts } from "@/lib/agenda";
import { sendResumoDaDiretoriaEmail } from "@/lib/email/sendMail";
import { diaDoResumo, ehHoraDoResumo, lerDiretoria, montarResumoDaDiretoria, textoDoComentario, type AvisoDoResumo } from "./paraDiretoria";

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

/** Até quantos dias para trás um comentário marcado ainda entra no resumo. */
export const DIAS_DO_RESUMO = 30;

/**
 * O envio do resumo (02/12/2026, funcionalidade-989), na passada do agendador
 * dos alertas (a cada 15 minutos): em dia útil, a partir das 17h de Brasília,
 * um e-mail por pessoa de "Quem recebe", com os comentários marcados que ainda
 * não entraram num resumo. Devolve quantos comentários saíram (0 quando não era
 * hora, não havia o que mandar ou o envio falhou).
 *
 * Como o e-mail de vencimentos do Societário: a trava do dia
 * (`DIRETORIA_RESUMO:DIA:<dia>`) impede dois resumos no mesmo dia; o comentário
 * só fica marcado como resumido depois que o e-mail saiu para ao menos um sócio.
 * Com o SMTP fora do ar, a trava é solta e a passada seguinte tenta de novo.
 */
export async function enviarResumoDaDiretoria(tenantId: string, today: Date, agora: Date = new Date()): Promise<number> {
  const { hour, dateKey: hoje } = saoPauloParts(agora);
  if (!ehHoraDoResumo(hoje, hour)) return 0;
  const diretoria = await diretoriaDoResumo(tenantId);
  if (diretoria.length === 0) return 0;

  const prisma = getPrisma();
  const trava = `DIRETORIA_RESUMO:DIA:${hoje}`;
  if (await prisma.alertDispatch.findFirst({ where: { tenantId, alertKey: trava }, select: { id: true } })) return 0;
  try {
    await prisma.alertDispatch.create({ data: { tenantId, alertKey: trava, sentOn: today } });
  } catch {
    return 0; // outra passada pegou a trava
  }
  const soltar = () => prisma.alertDispatch.deleteMany({ where: { tenantId, alertKey: trava } });

  try {
    const pendentes = await avisosParaDiretoria(tenantId, { dias: DIAS_DO_RESUMO, soPendentes: true });
    const resumo = montarResumoDaDiretoria(pendentes, diaDoResumo(hoje), process.env.APP_PUBLIC_URL ?? "");
    if (!resumo) return 0;
    const emails = await prisma.user.findMany({ where: { tenantId, id: { in: diretoria.map((p) => p.id) } }, select: { email: true } });
    const para = [...new Set(emails.map((u) => u.email.trim()).filter(Boolean))];
    if (para.length === 0) return 0;
    const r = await sendResumoDaDiretoriaEmail({ tenantId, para, assunto: resumo.assunto, corpoHtml: resumo.html });
    if (r.enviados === 0) {
      await soltar();
      return 0;
    }
    await prisma.avisoParaDiretoria.updateMany({ where: { tenantId, id: { in: pendentes.map((a) => a.id) }, resumidoEm: null }, data: { resumidoEm: agora } });
    return pendentes.length;
  } catch (err) {
    await soltar();
    throw err;
  }
}
