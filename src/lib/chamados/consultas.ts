import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { eDiretoria, isFullWrite } from "@/lib/auth/papeis";
import { podeAbrir, podeVerInterno, podeVerInternoNo, podeVer, escoposDaBusca, leTodosOsChamados, type EscopoDaBusca, veOsDoSetor } from "./acesso";
import type { Contexto } from "./contexto";
import { ordemDaLista, ORDEM_DE_ATENDIMENTO } from "./ordem";
import { categoriaSchema, dadosRascunhoSchema, tituloDaDescricao, numeroDaBusca, PRIORIDADES, STATUS, fechado } from "./regras";
import { ORIGEM_DO_HUB, ehOrigemDoFiltro } from "./origem";

export const strings = (v: unknown): string[] => Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : [];
export async function temAcessoAoModulo(c: Contexto) {
  return c.config.enabled && (podeAbrir(c.ctx, c.config) || podeVerInterno(c.ctx, c.config) || await getPrisma().helpdeskTicket.count({ where: whereVisivel(c) }) > 0);
}
/**
 * O número do item Chamados no menu (06/11/2026, regra do Victor): o que é
 * novo para quem olha, e some ao abrir o chamado.
 * - Para quem atende (vê a fila): os chamados em aberto **sem responsável**
 *   que a pessoa ainda não abriu.
 * - Para qualquer pessoa: os chamados em que ela é **responsável** e que
 *   tiveram alteração de outra pessoa depois da última vez que ela abriu.
 * Zero não aparece. Abrir o chamado grava a visita (`marcarChamadoVisto`).
 */
export async function contarChamadosDoMenu(c: Contexto): Promise<number> {
  if (!c.config.enabled || !c.ctx.userId) return 0;
  const db = getPrisma(), tenantId = c.ctx.tenantId, userId = c.ctx.userId;
  // Só os do setor que a pessoa atende (12/11/2026); o administrador, todos.
  const daEquipe = filtroDaEquipe(c);
  const semResponsavel = daEquipe
    ? db.helpdeskTicket.count({ where: { tenantId, ...daEquipe, status: { notIn: ["RESOLVIDO", "CANCELADO"] }, assignees: { none: {} }, views: { none: { userId } } } })
    : Promise.resolve(0);
  const meus = db.helpdeskTicket.findMany({
    where: { tenantId, assignees: { some: { userId } } },
    select: { id: true, views: { where: { userId }, select: { viewedAt: true } } },
    orderBy: { updatedAt: "desc" }, take: 500,
  });
  const [a, lista] = await Promise.all([semResponsavel, meus]);
  if (!lista.length) return a;
  // A última alteração de outra pessoa em cada chamado. Era um `events: { take: 1 }`
  // aninhado, que no Prisma 7 lê todos os eventos dos 500 chamados e corta em
  // memória — e isto roda a cada navegação, para cada pessoa. O groupBy anda no
  // índice [tenantId, ticketId, createdAt].
  const ultimas = await db.helpdeskEvent.groupBy({
    by: ["ticketId"],
    where: { tenantId, ticketId: { in: lista.map(t => t.id) }, OR: [{ actorId: null }, { actorId: { not: userId } }] },
    _max: { createdAt: true },
  });
  const ultimaPorChamado = new Map(ultimas.map(u => [u.ticketId, u._max.createdAt]));
  const alterados = lista.filter(t => { const ultima = ultimaPorChamado.get(t.id); return !!ultima && (!t.views[0] || ultima > t.views[0].viewedAt); }).length;
  return a + alterados;
}
/** Grava que a pessoa abriu o chamado agora: apaga o número dele no menu. */
export async function marcarChamadoVisto(c: Contexto, ticketId: string) {
  if (!c.ctx.userId) return;
  const chave = { tenantId: c.ctx.tenantId, ticketId, userId: c.ctx.userId };
  await getPrisma().helpdeskTicketView.upsert({ where: { tenantId_ticketId_userId: chave }, create: chave, update: { viewedAt: new Date() } });
}
/**
 * Os chamados da fila de quem atende (12/11/2026): o administrador vê todos; a
 * equipe, os dos setores administradores em que está. Nulo = não acompanha fila.
 */
function filtroDaEquipe({ ctx, config }: Contexto): Prisma.HelpdeskTicketWhereInput | null {
  // A Diretoria lê a fila, mas não atende: o número do menu não conta para ela (02/12/2026).
  if (!podeVerInterno(ctx, config) || eDiretoria(ctx)) return null;
  if (isFullWrite(ctx.role)) return {};
  return { handlingSectorCode: { in: config.sectorCodes.filter(s => ctx.sectors.includes(s)) } };
}
/** Só os eventos e mensagens que a pessoa pode ler: os internos, no chamado do setor dela. */
function soOQuePodeLer({ ctx }: Contexto) {
  return leTodosOsChamados(ctx) ? {} : { OR: [{ internal: false }, { ticket: { handlingSectorCode: { in: ctx.sectors } } }, { ticket: { followingSectors: { some: { sectorCode: { in: ctx.sectors } } } } }] };
}
export function whereVisivel({ ctx, config }: Contexto): Prisma.HelpdeskTicketWhereInput {
  if (!config.enabled) return { tenantId: ctx.tenantId, id: { in: [] } };
  // O administrador e a Diretoria (em leitura, 02/12/2026) veem todos.
  if (leTodosOsChamados(ctx)) return { tenantId: ctx.tenantId };
  return { tenantId: ctx.tenantId, OR: [
    { handlingSectorCode: { in: ctx.sectors } },
    // O setor que encaminhou o chamado para outro continuar segue vendo (funcionalidade-709).
    { followingSectors: { some: { sectorCode: { in: ctx.sectors } } } },
    { createdById: ctx.userId },
    // A coordenação vê os do setor; com "Todo o setor" (FUN-1071), quem é dele também.
    ...(veOsDoSetor(ctx, config) ? [{ requesterSectorCode: { in: ctx.sectors } }] : []),
  ] };
}
export async function categorias(c: Contexto, todas = false) {
  return getPrisma().helpdeskCategory.findMany({ where: { tenantId: c.ctx.tenantId, ...(todas ? {} : { active: true }) }, orderBy: { name: "asc" } });
}
export async function categoriaAtual(tenantId: string, id: string) {
  const row = await getPrisma().helpdeskCategory.findFirst({ where: { tenantId, id } });
  if (!row) throw new Error("Categoria não encontrada.");
  return { row, categoria: categoriaSchema.parse(row) };
}
export async function rascunho(c: Contexto, id: string) {
  const d = await getPrisma().helpdeskDraft.findFirst({ where: { id, tenantId: c.ctx.tenantId, createdById: c.ctx.userId }, include: { ticket: { select: { id: true, number: true } }, messages: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] }, attachments: { where: { ticketId: null }, orderBy: { createdAt: "asc" } } } });
  if (!d) throw new Error("Rascunho não encontrado.");
  return d;
}
export async function lista(c: Contexto, filtros: Record<string, string | undefined>) {
  const page = Math.min(100000, Math.max(1, Number.parseInt(filtros.pagina ?? "1", 10) || 1));
  const idsCategoria = new Set(filtros.categoria ? [filtros.categoria] : []);
  if (filtros.categoria) {
    const arvore = await getPrisma().helpdeskCategory.findMany({ where: { tenantId: c.ctx.tenantId }, select: { id: true, parentId: true } });
    let mudou = true;
    while (mudou) { mudou = false; for (const cat of arvore) if (cat.parentId && idsCategoria.has(cat.parentId) && !idsCategoria.has(cat.id)) { idsCategoria.add(cat.id); mudou = true; } }
  }
  const base: Prisma.HelpdeskTicketWhereInput = { AND: [whereVisivel(c), await filtroDaBusca(c, filtros.q?.trim().slice(0, 255) ?? ""),
    filtros.categoria ? { categoryId: { in: [...idsCategoria] } } : {}, filtros.setor ? { requesterSectorCode: filtros.setor } : {},
    filtros.atende ? { handlingSectorCode: filtros.atende } : {},
    filtros.responsavel ? { assignees: { some: { userId: filtros.responsavel } } } : {},
    filtros.meus === "1" ? { assignees: { some: { userId: c.ctx.userId } } } : {},
    // Os chamados trazidos do Hub (07/12/2026, MIG-1189): o filtro "Origem".
    ehOrigemDoFiltro(filtros.origem) ? { origin: filtros.origem } : {},
  ] };
  // Quem não acompanha a fila (27/10/2026) vê só "Abertos" e o Histórico: as
  // abas de atendimento são da equipe responsável e do administrador.
  const padrao = podeVerInterno(c.ctx, c.config) ? "fila" : "abertos";
  const estadosPorAba: Record<string, Prisma.HelpdeskTicketWhereInput> = {
    abertos: { status: { notIn: ["RESOLVIDO", "CANCELADO"] } },
    // O chamado em triagem já aparece na fila (10/11/2026): a equipe vê o que chegou, mesmo antes da categoria.
    // O que espera aprovação saiu da fila (04/12/2026, FUN-1071): só entra nela
    // depois de aprovado. Fica em "Aguardando", com o que espera quem pediu.
    fila: { status: { in: ["AGUARDANDO_TRIAGEM", "ABERTO", "NA_FILA", "EM_ANDAMENTO"] } },
    aguardando: { status: { in: ["AGUARDANDO_USUARIO", "AGUARDANDO_REQUERENTE", "AGUARDANDO_APROVACAO"] } },
    pausa: { status: "STANDBY" },
    // A entrega com quem pediu, para testar (26/11/2026, funcionalidade-853).
    teste: { status: "EM_TESTE" },
    historico: { status: { in: ["RESOLVIDO", "CANCELADO"] } },
  };
  const statusFiltro = filtros.status && STATUS.includes(filtros.status as never) ? { status: filtros.status as never } : null;
  const filtroAba = statusFiltro ?? estadosPorAba[filtros.aba ?? padrao] ?? (filtros.encerrados === "1" ? estadosPorAba.historico : estadosPorAba[padrao]);
  const filtroPrioridade = filtros.prioridade && PRIORIDADES.includes(filtros.prioridade as never) ? { priority: filtros.prioridade as never } : {};
  const where: Prisma.HelpdeskTicketWhereInput = { AND: [base, filtroAba, filtroPrioridade] };
  const countAba = (aba: string) => getPrisma().helpdeskTicket.count({ where: { AND: [base, estadosPorAba[aba]] } });
  // Os três últimos eventos de cada chamado (03/11/2026): a atividade recente
  // que o cartão mostra ao lado da situação. Quem não é da equipe não vê os internos.
  const soPublicos = soOQuePodeLer(c);
  const [rows, total, drafts, doHub] = await Promise.all([
    getPrisma().helpdeskTicket.findMany({ where, include: { category: true, assignees: true, cycles: { orderBy: { cycleNumber: "desc" }, take: 1 }, events: { where: soPublicos, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 3 } }, orderBy: ordemDaLista(), take: 25, skip: (page - 1) * 25 }),
    getPrisma().helpdeskTicket.count({ where }),
    getPrisma().helpdeskDraft.findMany({ where: { tenantId: c.ctx.tenantId, createdById: c.ctx.userId, submittedAt: null }, orderBy: { updatedAt: "desc" }, take: 20 }),
    // O filtro "Origem" só aparece para quem vê algum chamado trazido do Hub.
    getPrisma().helpdeskTicket.findFirst({ where: { AND: [whereVisivel(c), { origin: ORIGEM_DO_HUB }] }, select: { id: true } }),
  ]);
  const [abertosCount, filaCount, aguardandoCount, pausaCount, testeCount, historicoCount] = await Promise.all(["abertos", "fila", "aguardando", "pausa", "teste", "historico"].map(countAba));
  // Uma fila por setor que atende (12/11/2026): a posição conta dentro do setor do chamado.
  // A lista vem do mais recente (melhoria-784); a posição segue a ordem de atendimento.
  const fila = await getPrisma().helpdeskTicket.findMany({ where: { AND: [whereVisivel(c), { status: "NA_FILA" }] }, orderBy: ORDEM_DE_ATENDIMENTO, select: { id: true, handlingSectorCode: true } });
  const porSetor = new Map<string, number>(), posicoes = new Map<string, number>();
  for (const t of fila) { const n = (porSetor.get(t.handlingSectorCode) ?? 0) + 1; porSetor.set(t.handlingSectorCode, n); posicoes.set(t.id, n); }
  // O texto dos comentários entre esses eventos, para a dica ao lado de "Suporte comentou".
  const idsDosComentarios = rows.flatMap(t => t.events.filter(e => e.type === "comment").map(e => (e.data as { commentId?: unknown } | null)?.commentId)).filter((id): id is string => typeof id === "string");
  const comentarios = idsDosComentarios.length ? await getPrisma().helpdeskComment.findMany({ where: { tenantId: c.ctx.tenantId, id: { in: idsDosComentarios }, ...soOQuePodeLer(c) }, select: { id: true, body: true } }) : [];
  return { rows, total, page, drafts, comentarios: new Map(comentarios.map(m => [m.id, m.body])), counts: { abertos: abertosCount, fila: filaCount, aguardando: aguardandoCount, pausa: pausaCount, teste: testeCount, historico: historicoCount }, posicoes, totalFila: porSetor, temDoHub: !!doHub };
}
// A busca procura em todos os lugares que o papel alcança (`escoposDaBusca`):
// no próprio chamado (título, descrição, protocolo), em quem abriu, no setor
// solicitante e no responsável. Até 07/12/2026 um seletor ao lado da caixa
// escolhia um lugar por vez (26/10/2026); o Notion 07/12, ponto 30, tirou o
// seletor, e a caixa procura nos quatro de uma vez (um OU entre eles).
async function filtroDaBusca(c: Contexto, q: string): Promise<Prisma.HelpdeskTicketWhereInput> {
  if (!q) return {};
  const escopos = new Set<EscopoDaBusca>(escoposDaBusca(c.ctx, c.config));
  // O número do cartão ("chamado-45", "#45", "45") acha o chamado (bug-819).
  const numero = numeroDaBusca(q);
  const ou: Prisma.HelpdeskTicketWhereInput[] = [{ title: { contains: q } }, { description: { contains: q } }, { id: { startsWith: q } }, ...(numero ? [{ number: numero }] : [])];
  // Solicitante e responsável procuram nas mesmas pessoas: uma consulta só.
  const pessoas = escopos.has("solicitante") || escopos.has("responsavel")
    ? (await getPrisma().user.findMany({ where: { tenantId: c.ctx.tenantId, name: { contains: q } }, select: { id: true }, take: 200 })).map(u => u.id)
    : [];
  if (pessoas.length && escopos.has("solicitante")) ou.push({ createdById: { in: pessoas } });
  if (pessoas.length && escopos.has("responsavel")) ou.push({ assignees: { some: { userId: { in: pessoas } } } });
  if (escopos.has("setor")) {
    const setores = await getPrisma().sector.findMany({ where: { tenantId: c.ctx.tenantId, OR: [{ label: { contains: q } }, { code: { contains: q } }] }, select: { code: true } });
    if (setores.length) ou.push({ requesterSectorCode: { in: setores.map(s => s.code) } });
  }
  return { OR: ou };
}
export async function detalhe(c: Contexto, id: string) {
  // O que é interno é do setor que atende o chamado (12/11/2026).
  const setor = await getPrisma().helpdeskTicket.findFirst({ where: { AND: [whereVisivel(c), { id }] }, select: { handlingSectorCode: true, followingSectors: { select: { sectorCode: true } } } });
  if (!setor) throw new Error("Chamado não encontrado.");
  const interno = podeVerInternoNo(c.ctx, c.config, setor.handlingSectorCode, setor.followingSectors.map(f => f.sectorCode));
  const t = await getPrisma().helpdeskTicket.findFirst({ where: { AND: [whereVisivel(c), { id }] }, include: {
    category: true, assignees: true, participants: true, followingSectors: { orderBy: { createdAt: "asc" } }, cycles: { orderBy: { cycleNumber: "desc" } },
    checklist: interno ? { orderBy: { key: "asc" } } : false,
    comments: { where: interno ? {} : { internal: false }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
    attachments: { where: interno ? {} : { internal: false } },
    events: { where: interno ? {} : { internal: false }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 100 },
    approvals: { orderBy: { cycleNumber: "desc" } }, reopenRequests: { orderBy: { createdAt: "desc" } },
    draft: { include: { messages: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } } },
  } });
  if (!t || !podeVer(c.ctx, c.config, { ...t, approverIds: strings(t.approverIds) })) throw new Error("Chamado não encontrado.");
  // Para quem não vê o que é interno, `checklist: false` deixa o campo AUSENTE
  // (o tipo do Prisma diz que ele existe). A tela lia `checklist.length` e
  // quebrava inteira para quem abriu o chamado de outro setor (16/11/2026,
  // bug-721). Quem não vê o checklist recebe a lista vazia.
  return { ...t, checklist: interno ? t.checklist : [] };
}
export async function usuarios(c: Contexto) {
  return getPrisma().user.findMany({ where: { tenantId: c.ctx.tenantId, active: true }, select: { id: true, name: true, photoUrl: true, role: true, sectors: { select: { sectorCode: true } } }, orderBy: { name: "asc" } });
}
export function resumoRascunho(payload: unknown) {
  const dados = dadosRascunhoSchema.safeParse(payload);
  return !dados.success ? "Novo chamado" : dados.data.title || tituloDaDescricao(dados.data.description);
}
/** A situação e a versão do chamado, para a tela conferir sem recarregar tudo se a triagem terminou. */
export async function situacaoDoChamado(c: Contexto, id: string) {
  return getPrisma().helpdeskTicket.findFirst({ where: { AND: [whereVisivel(c), { id }] }, select: { status: true, version: true } });
}
export async function indicadores(c: Contexto) {
  const rows = await getPrisma().helpdeskTicket.findMany({ where: whereVisivel(c), select: { status: true, priority: true, requesterSectorCode: true, createdAt: true, closedAt: true, assignees: true, cycles: true } });
  const agora = new Date();
  return {
    total: rows.length, abertos: rows.filter(t => !fechado(t.status)).length,
    porStatus: STATUS.map(s => ({ nome: s, total: rows.filter(t => t.status === s).length })),
    porPrioridade: ["BAIXA", "MEDIA", "ALTA", "URGENTE"].map(s => ({ nome: s, total: rows.filter(t => t.priority === s).length })),
    porSetor: [...new Set(rows.map(t => t.requesterSectorCode))].map(s => ({ nome: s, total: rows.filter(t => t.requesterSectorCode === s).length })),
    porResponsavel: [...new Set(rows.flatMap(t => t.assignees.map(a => a.userId)))].map(id => ({ nome: id, total: rows.filter(t => t.assignees.some(a => a.userId === id)).length })),
    resolucoes: rows.filter(t => t.closedAt).length,
    mediaHoras: rows.filter(t => t.closedAt).reduce((s, t) => s + (t.closedAt!.getTime() - t.createdAt.getTime()) / 3600000, 0) / (rows.filter(t => t.closedAt).length || 1),
    reabertos: rows.filter(t => t.cycles.length > 1).length,
    ciclos: rows.flatMap(t => t.cycles).length,
    noPrazo: rows.flatMap(t => t.cycles).filter(c => c.resolvedAt && c.resolvedAt <= c.resolutionDueAt).length,
    atrasados: rows.filter(t => !fechado(t.status) && t.cycles.some(c => !c.resolvedAt && !c.pausedAt && c.resolutionDueAt < agora)).length,
    primeiraRespostaNoPrazo: rows.flatMap(t => t.cycles).filter(c => c.firstResponseAt && c.firstResponseAt <= c.firstResponseDueAt).length,
  };
}
