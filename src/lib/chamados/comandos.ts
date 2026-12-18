import { z } from "zod";
import { pedeAprovacaoDoEscritorio, type RegraDoEscritorio } from "./regraDoEscritorio";
import { Prisma } from "@/generated/prisma/client";
import { setorDeOrigemAtivo } from "@/lib/auth/setorDeOrigemServidor";
import { getPrisma } from "@/lib/prisma";
import { proximoNumero } from "@/lib/enderecoCurtoNumeracao";
import { isFullWrite } from "@/lib/auth/papeis";
import { logAudit } from "@/lib/audit";
import { chamadoNosDetalhes } from "@/lib/auditoria/metadados";
import { configDoHelpdesk, exigirAbertura, exigirEscrita, exigirGestaoNo, exigirOperacao, type Contexto } from "./contexto";
import { podeOperarNo, podeRedirecionar, podeResponder, podeVer, setorQueAtende } from "./acesso";
import { categoriaAtual, categorias, rascunho, strings } from "./consultas";
import { categoriaSchema, dadosSchema, dadosRascunhoSchema, validarFormulario, problemasDosCampos, dadosDaCategoria, tituloDaDescricao, aberturaSchema, descricaoComRespostas, emTriagem, emTeste, fechado, pausado, aguardandoSolicitante, STATUS, PRIORIDADES, type Categoria, type Status, type DadosDoChamado, type RevisaoAprovada } from "./regras";
import { EFEITO_DO_RETORNO, diaDoPrazo, erroDoPrazo, esperaDecisao, fimDoDia, pedidoDeTesteSchema, podeResponderTeste, prorrogacaoDoTesteSchema, retornoDoTesteSchema } from "./teste";
import { saoPauloParts } from "@/lib/agenda";
import { anexosDoChamado } from "./armazenamento";
import { CANCELAR_PELA_JANELA, NAO_RESOLVE_A_CLASSIFICAR, RESOLVER_PELA_JANELA, aberturaParaGravar, cancelarSchema, categoriaEncerra, resolverSchema, responsavelAoConcluir } from "./encerramento";
import { prepararCatalogo } from "./catalogo-servidor";
import { A_CLASSIFICAR, categoriasClassificaveis } from "./catalogo";
import { somarMinutosUteis, minutosUteisEntre } from "./sla";
import { abrirCicloSeFaltar, aindaNovo, feriadosDoPrazo, marcarPrimeiraResposta } from "./ciclo";
import { despacharEventos } from "./notificacoes";
import { camposCorrigidos, correcaoDoEncerramentoSchema, operaNoConcluido, reaberturaSchema, textoDaReabertura } from "./concluido";
import { dadosDoChamado, registrarEvento } from "@/lib/webhooks/eventos";

type Tx = Prisma.TransactionClient;
export const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const desatualizado = () => new Error("O chamado ou rascunho mudou. Atualize a página para continuar.");
const identidade = z.string().min(1).max(191);
const ids = z.array(identidade).max(50).transform(v => [...new Set(v)]);
export async function evento(tx: Tx, tenantId: string, ticketId: string, actorId: string | null, type: string, data: unknown = {}, internal = false, dedupKey?: string) {
  return tx.helpdeskEvent.create({ data: { tenantId, ticketId, actorId, type, data: json(data), internal, dedupKey } });
}
export async function travarEscritorio(tx: Tx, tenantId: string) {
  await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId} FOR UPDATE`;
}
/**
 * O número e o título do chamado para a auditoria dizer qual foi (18/11/2026,
 * melhoria-785). Sem o chamado, ou se a leitura falhar, a linha sai sem eles.
 */
export async function chamadoParaAuditoria(tenantId: string, id: string): Promise<{ numero?: number; titulo?: string }> {
  const t = await getPrisma().helpdeskTicket.findFirst({ where: { tenantId, id }, select: { number: true, title: true } }).catch(() => null);
  return t ? chamadoNosDetalhes(t) : {};
}
/** `extra`: o que a auditoria precisa além da operação (o retorno do teste, por exemplo). */
export async function depois(c: Contexto, id: string, action: string, extra: Record<string, string> = {}) {
  const chamado = await chamadoParaAuditoria(c.ctx.tenantId, id);
  // Falhas de entrega não transformam uma gravação confirmada em "falha":
  // eventos pendentes serão retomados pelo motor de alertas.
  await Promise.allSettled([
    logAudit({ tenantId: c.ctx.tenantId, userId: c.ctx.userId, action: action === "created" ? "helpdesk.created" : "helpdesk.updated", entityType: "HelpdeskTicket", entityId: id, metadata: { operacao: action, ...extra, ...chamado } }),
    despacharEventos(c.ctx.tenantId, id),
    // O chamado que chegou ao setor vira tarefa no quadro com gatilho (02/12/2026,
    // funcionalidade-955) logo, sem esperar a passada de 15 min do agendador.
    import("@/lib/kanban/gatilhosServidor").then(({ rodarGatilhosDosQuadros }) => rodarGatilhosDosQuadros({ tenantId: c.ctx.tenantId, evento: "chamado.no_setor" })),
    // A abertura automática do setor (18/12/2026, FUN-1472): o chamado que chegou
    // vira tarefa, e o que fechou conclui a tarefa dele.
    import("@/lib/kanban/origensRecebidasServidor").then(({ sincronizarChamadoNoQuadro }) => sincronizarChamadoNoQuadro(c.ctx.tenantId, id, c.ctx.userId)),
  ]);
}
// Apaga rascunhos abertos da própria pessoa e, depois do banco, os arquivos
// deles: um rascunho descartado não tem mais quem retome os anexos.
async function apagarRascunhos(c: Contexto, ids?: string[]) {
  const where = { tenantId: c.ctx.tenantId, createdById: c.ctx.userId, submittedAt: null, ...(ids ? { id: { in: ids } } : {}) };
  const anexos = await getPrisma().helpdeskAttachment.findMany({ where: { tenantId: c.ctx.tenantId, ticketId: null, draft: where }, select: { fileUrl: true } });
  const r = await getPrisma().helpdeskDraft.deleteMany({ where });
  if (anexos.length) await anexosDoChamado.apagarArquivos(anexos.map(a => a.fileUrl));
  return r.count;
}
export async function criarRascunho(c: Contexto) {
  exigirAbertura(c);
  await prepararCatalogo(c.ctx.tenantId);
  // Fica só o último rascunho (27/10/2026): começar outro descarta o anterior.
  await apagarRascunhos(c);
  return getPrisma().helpdeskDraft.create({ data: { tenantId: c.ctx.tenantId, createdById: c.ctx.userId, payload: {} }, select: { id: true, version: true } });
}
export async function excluirRascunho(c: Contexto, id: string) {
  exigirAbertura(c);
  if (!await apagarRascunhos(c, [identidade.parse(id)])) throw new Error("Rascunho não encontrado ou já enviado.");
}
async function conferirOrigem(c: Contexto, dados: DadosDoChamado) {
  // Com setor de origem (Ajustes Gerais 6D, 02/12/2026), o chamado sai dele.
  const origem = await setorDeOrigemAtivo(c.ctx);
  if (origem && dados.requesterSectorCode !== origem) throw new Error("O chamado sai do seu setor de origem. Atualize a página e tente de novo.");
  const valido = isFullWrite(c.ctx.role) || c.ctx.sectors.includes(dados.requesterSectorCode);
  const setor = await getPrisma().sector.findFirst({ where: { tenantId: c.ctx.tenantId, code: dados.requesterSectorCode, active: true } });
  if (!valido || !setor) throw new Error("Setor solicitante não autorizado.");
}
export async function salvarRascunho(c: Contexto, id: string, version: number, input: unknown) {
  exigirAbertura(c);
  const dados = dadosRascunhoSchema.parse(input); await conferirOrigem(c, dados);
  // Categoria e tags são da triagem, que roda depois do envio (10/11/2026): o
  // navegador não as define. O título vazio vira o começo da descrição no envio.
  dados.categoryId = ""; dados.tags = [];
  const result = await getPrisma().helpdeskDraft.updateMany({ where: { id, tenantId: c.ctx.tenantId, createdById: c.ctx.userId, version, submittedAt: null }, data: { payload: json(dados), version: { increment: 1 } } });
  if (result.count !== 1) throw desatualizado();
  return { version: version + 1 };
}
/** Quem aprova a categoria para o setor solicitante, sem o próprio solicitante. Também usado pela triagem. */
/**
 * A aprovação do escritório (04/12/2026, FUN-1071): com a regra "Todos, com
 * aprovação da coordenação", o chamado de quem não coordena o setor de onde
 * sai espera a coordenação dele (ou o administrador) aprovar antes de ir para
 * a fila. Devolve quem aprova, ou vazio quando a regra não pede (ou não há
 * ninguém para aprovar: aí o chamado segue, como sem a regra).
 */
export async function aprovadoresDoEscritorio(tx: Tx, tenantId: string, regra: RegraDoEscritorio | undefined, t: { createdById: string; requesterSectorCode: string }): Promise<string[]> {
  if (!regra || regra.quemAbre !== "COM_APROVACAO") return [];
  const quem = await tx.user.findFirst({ where: { tenantId, id: t.createdById }, select: { role: true, sectors: { select: { sectorCode: true } } } });
  if (!quem || !pedeAprovacaoDoEscritorio(regra, { role: quem.role, sectors: quem.sectors.map(s => s.sectorCode) }, t.requesterSectorCode)) return [];
  const users = await tx.user.findMany({ where: { tenantId, active: true, id: { not: t.createdById }, OR: [{ role: { in: ["ADMIN", "SUPER_ADMIN"] } }, { role: "SECTOR_ADMIN", sectors: { some: { sectorCode: t.requesterSectorCode } } }] }, select: { id: true } });
  return users.map(u => u.id);
}
export async function aprovadoresDaCategoria(tx: Tx, tenantId: string, cat: Categoria, requesterSectorCode: string, solicitante: string) {
  const users = await tx.user.findMany({ where: { tenantId, active: true, role: { not: "READONLY" }, ...(cat.approvalMode === "SPECIFIC_USERS" ? { id: { in: cat.approvalUserIds } } : { OR: [{ role: { in: ["ADMIN", "SUPER_ADMIN"] } }, { role: "SECTOR_ADMIN", sectors: { some: { sectorCode: requesterSectorCode } } }] }) }, select: { id: true } });
  return users.filter(u => u.id !== solicitante).map(u => u.id);
}
/**
 * Abre o chamado a partir do rascunho. Dois modos (10/11/2026):
 * - `triagem` (a tela Novo chamado): o chamado nasce na hora, em "Aguardando
 *   triagem", com a categoria A classificar e o título tirado da descrição. A
 *   triagem (Orquestrador e classificação) roda depois da resposta — a action
 *   agenda `triarChamado` com `after()` — e o motor de alertas retoma a que não
 *   terminar.
 * - `confirmado` (a Ceci do chat): a categoria já foi confirmada pela pessoa; o
 *   chamado abre direto, com formulário, aprovação e checklist da categoria.
 *
 * `abertura` (16/11/2026, funcionalidade-702) só vale na triagem: o que a pessoa
 * aprovou na revisão antes de abrir. As respostas às perguntas da IA entram no
 * fim da descrição; a categoria confirmada fica no rascunho (`_revisao`), e a
 * triagem a respeita em vez de classificar de novo.
 */
export async function finalizarRascunho(c: Contexto, id: string, version: number, modo: "triagem" | "confirmado", abertura?: unknown) {
  c = { ...c, config: await configDoHelpdesk(c.ctx.tenantId) };
  if (!c.config.enabled) throw new Error("O módulo de chamados não está disponível neste escritório.");
  const d = await rascunho(c, id);
  if (d.ticket) return { ticketId: d.ticket.id, numero: d.ticket.number };
  exigirAbertura(c);
  if (d.version !== version) throw desatualizado();
  const triagem = modo === "triagem", tenantId = c.ctx.tenantId;
  let dados: DadosDoChamado, revisao: RevisaoAprovada | null = null, respondidas = 0;
  if (triagem) {
    // Rascunhos de antes da classificação automática também precisam da categoria de contingência.
    await prepararCatalogo(tenantId);
    const pendente = await getPrisma().helpdeskCategory.findFirst({ where: { tenantId, name: A_CLASSIFICAR, active: true }, select: { id: true } });
    if (!pendente) throw new Error("A categoria A classificar está indisponível. Peça ao gestor para reativá-la.");
    const bruto = dadosRascunhoSchema.parse(d.payload);
    const a = aberturaSchema.parse(abertura ?? {});
    // A categoria aprovada só vale se ainda pode ser escolhida; senão, a triagem classifica.
    if (a.revisao?.categoryId) {
      const escolhida = a.revisao.categoryId;
      const classificaveis = categoriasClassificaveis(await getPrisma().helpdeskCategory.findMany({ where: { tenantId }, select: { id: true, name: true, parentId: true, active: true } }));
      if (classificaveis.some(cat => cat.id === escolhida)) revisao = a.revisao;
    } else revisao = a.revisao;
    respondidas = a.respostas.filter(r => r.resposta).length;
    // Os campos da categoria confirmada (02/12/2026, funcionalidade-981): a
    // revisão os pede, e a abertura confere — sem eles, a triagem mandaria o
    // chamado para A classificar. Ficam só os desta categoria.
    let requestData = bruto.requestData;
    if (revisao?.categoryId) {
      const { categoria: cat } = await categoriaAtual(tenantId, revisao.categoryId);
      const problema = problemasDosCampos(bruto.requestData, cat.formSchema)[0];
      if (problema) throw new Error(problema);
      const semAnexo = cat.requiredAttachments.find(x => x.required && !d.attachments.some(an => an.attachmentKey === x.key));
      if (semAnexo) throw new Error(`Anexe ${semAnexo.label}.`);
      requestData = dadosDaCategoria(bruto.requestData, cat.formSchema);
    }
    dados = dadosSchema.parse({ ...bruto, requestData, title: bruto.title || tituloDaDescricao(bruto.description), description: descricaoComRespostas(bruto.description, a.respostas), categoryId: pendente.id, tags: [] });
  } else {
    dados = dadosSchema.parse(d.payload);
    validarFormulario(dados, (await categoriaAtual(tenantId, dados.categoryId)).categoria, d.attachments);
  }
  await conferirOrigem(c, dados);
  const { ticketId, numero } = await getPrisma().$transaction(async tx => {
    await travarEscritorio(tx, tenantId);
    const existente = await tx.helpdeskTicket.findFirst({ where: { tenantId, draftId: id } });
    if (existente) return { ticketId: existente.id, numero: existente.number };
    const reservou = await tx.helpdeskDraft.updateMany({ where: { id, tenantId, createdById: c.ctx.userId, version, submittedAt: null }, data: { submittedAt: new Date(), version: { increment: 1 }, analysisToken: null, ...(revisao ? { payload: json({ ...(d.payload as Record<string, unknown>), _revisao: revisao }) } : {}) } });
    if (reservou.count !== 1) throw desatualizado();
    // Revalida dentro da transação: categoria e anexos podem ter mudado enquanto
    // a finalização esperava a trava.
    const cat = categoriaSchema.parse(await tx.helpdeskCategory.findFirstOrThrow({ where: { tenantId, id: dados.categoryId } }));
    const anexos = await tx.helpdeskAttachment.findMany({ where: { tenantId, draftId: id, ticketId: null } });
    validarFormulario(dados, cat, anexos);
    // Na triagem, aprovação e checklist esperam a categoria de verdade (`triarChamado`).
    let aprovadores: string[] = [];
    if (!triagem && cat.requiresApproval) {
      aprovadores = await aprovadoresDaCategoria(tx, tenantId, cat, dados.requesterSectorCode, c.ctx.userId);
      if (!aprovadores.length) throw new Error("Não há aprovador ativo para esta categoria/setor. Peça ao administrador para configurar um aprovador diferente do solicitante.");
    }
    // A aprovação do escritório vem antes da da categoria (04/12/2026, FUN-1071).
    const doEscritorio = triagem ? [] : await aprovadoresDoEscritorio(tx, tenantId, c.config.regra, { createdById: c.ctx.userId, requesterSectorCode: dados.requesterSectorCode });
    if (doEscritorio.length) aprovadores = doEscritorio;
    const comAprovacao = !triagem && (doEscritorio.length > 0 || cat.requiresApproval);
    // O número do chamado no escritório, o do endereço curto /chamados/chamado-45
    // (10/11/2026, pedido do Kauan), reservado no contador da tela, que fica
    // travado até o fim desta transação.
    const number = await proximoNumero(tx, "chamado", tenantId);
    const ticket = await tx.helpdeskTicket.create({ data: { tenantId, number, draftId: id, title: dados.title, description: dados.description, categoryId: dados.categoryId, openingCategoryId: !triagem && categoriaEncerra(cat.name) ? dados.categoryId : null, requesterSectorCode: dados.requesterSectorCode, handlingSectorCode: setorQueAtende(c.config, dados.handlingSectorCode), createdById: c.ctx.userId, priority: dados.priority, requestData: json(dados.requestData), tags: dados.tags, approverIds: aprovadores, approvalRequired: comAprovacao, approvalStatus: comAprovacao ? "PENDING" : "NOT_REQUIRED", status: triagem ? "AGUARDANDO_TRIAGEM" : comAprovacao ? "AGUARDANDO_APROVACAO" : "ABERTO" } });
    await tx.helpdeskAttachment.updateMany({ where: { tenantId, draftId: id, ticketId: null }, data: { ticketId: ticket.id } });
    if (!triagem && cat.checklistTemplate.length) await tx.helpdeskChecklistItem.createMany({ data: cat.checklistTemplate.map(i => ({ tenantId, ticketId: ticket.id, key: i.key, label: i.label })) });
    if (comAprovacao) await tx.helpdeskApproval.create({ data: { tenantId, ticketId: ticket.id, cycleNumber: 1, origem: doEscritorio.length ? "ESCRITORIO" : "CATEGORIA" } });
    // Sem triagem nem aprovação, o chamado já está com o setor: o prazo começa (funcionalidade-980).
    if (ticket.status === "ABERTO") await abrirCicloSeFaltar(tx, tenantId, ticket, new Date());
    // O webhook do escritório (08/12/2026, FUN-1218), na mesma transação.
    await registrarEvento(tx, tenantId, "chamado.criado", dadosDoChamado(ticket));
    await evento(tx, tenantId, ticket.id, c.ctx.userId, "created", triagem ?{ triagem: true, ...(revisao ? { revisao: true } : {}), ...(respondidas ? { respostas: respondidas } : {}) } : { revisadoPelaPessoa: true, classificacao: (d.payload as Record<string, unknown>)._classificacao });
    return { ticketId: ticket.id, numero: number };
  });
  // O número vai junto (10/11/2026): a tela e a Ceci levam ao endereço curto.
  await depois(c, ticketId, "created"); return { ticketId, numero };
}
/** O envio da tela Novo chamado: o chamado nasce em "Aguardando triagem". */
export function enviarRascunho(c: Contexto, id: string, version: number, abertura?: unknown) {
  return finalizarRascunho(c, id, version, "triagem", abertura);
}
// A Ceci do chat (03/11/2026): a pessoa confirmou categoria, título e descrição
// no cartão da conversa. É o rascunho e a finalização da tela Novo chamado, com
// as mesmas regras de abertura, origem, categoria e formulário. Duas diferenças,
// de propósito: a classificação gravada é a categoria confirmada na conversa (a
// triagem não roda), e o rascunho que a pessoa deixou aberto na tela fica — o
// da Ceci já sai enviado, e some se a finalização recusar.
export async function abrirPelaCeci(c: Contexto, input: unknown) {
  exigirAbertura(c);
  const dados = dadosSchema.parse(input); await conferirOrigem(c, dados);
  await prepararCatalogo(c.ctx.tenantId);
  if (!categoriasClassificaveis(await categorias(c, true)).some(cat => cat.id === dados.categoryId)) throw new Error("Escolha uma categoria ativa da árvore de chamados, e não um grupo.");
  validarFormulario(dados, (await categoriaAtual(c.ctx.tenantId, dados.categoryId)).categoria, []);
  const classificacao = { categoryId: dados.categoryId, reason: "Escolhida na conversa com a Ceci e confirmada por quem abriu.", title: dados.title, tags: dados.tags, origem: "ceci" };
  const d = await getPrisma().helpdeskDraft.create({ data: { tenantId: c.ctx.tenantId, createdById: c.ctx.userId, payload: json({ ...dados, _classificacao: classificacao }) }, select: { id: true, version: true } });
  try { return await finalizarRascunho(c, d.id, d.version, "confirmado"); }
  catch (err) { await apagarRascunhos(c, [d.id]); throw err; }
}

export async function paraAgir(tx: Tx, c: Contexto, id: string, version: number) {
  exigirEscrita(c);
  const t = await tx.helpdeskTicket.findFirst({ where: { id, tenantId: c.ctx.tenantId }, include: { participants: true, assignees: true, followingSectors: true, cycles: { orderBy: { cycleNumber: "desc" }, take: 1 } } });
  if (!t || !podeVer(c.ctx, c.config, { ...t, approverIds: strings(t.approverIds) })) throw new Error("Chamado não encontrado.");
  const r = await tx.helpdeskTicket.updateMany({ where: { id, tenantId: c.ctx.tenantId, version }, data: { version: { increment: 1 } } });
  if (r.count !== 1) throw desatualizado();
  return t;
}
/** `registrar` = false: o passo grava o próprio evento, que já diz para onde o chamado foi (os do teste). */
async function mudarStatus(tx: Tx, c: Contexto, t: Awaited<ReturnType<typeof paraAgir>>, novo: Status, registrar = true) {
  const agora = new Date(), ciclo = t.cycles[0];
  if (t.approvalStatus === "PENDING" && !["AGUARDANDO_APROVACAO", "CANCELADO"].includes(novo)) throw new Error("Este chamado aguarda aprovação.");
  if (novo === "AGUARDANDO_APROVACAO" && t.approvalStatus !== "PENDING") throw new Error("Não há aprovação pendente.");
  let queueOrder: number | null = null;
  if (novo === "NA_FILA") {
    const max = await tx.helpdeskTicket.aggregate({ where: { tenantId: c.ctx.tenantId, handlingSectorCode: t.handlingSectorCode, status: "NA_FILA" }, _max: { queueOrder: true } });
    queueOrder = t.status === "NA_FILA" ? t.queueOrder : (max._max.queueOrder ?? 0) + 1;
  }
  // O prazo começa quando o chamado fica com o setor (02/12/2026, funcionalidade-980):
  // Aberto, Na fila ou Em andamento sem ciclo em curso abrem um. Era só no "Em andamento".
  if ((novo === "ABERTO" || novo === "NA_FILA" || novo === "EM_ANDAMENTO") && (!ciclo || ciclo.resolvedAt)) {
    await abrirCicloSeFaltar(tx, c.ctx.tenantId, t, agora);
  } else if (ciclo && !ciclo.resolvedAt) {
    const feriados = await feriadosDoPrazo(c.ctx.tenantId);
    if (fechado(novo)) {
      const minutos = ciclo.pausedAt ? minutosUteisEntre(ciclo.pausedAt, agora, feriados) : 0;
      await tx.helpdeskSlaCycle.update({ where: { id: ciclo.id }, data: { resolvedAt: agora, pausedAt: null, pausedMinutes: { increment: minutos }, ...(!ciclo.manualDeadline && minutos ? { resolutionDueAt: somarMinutosUteis(ciclo.resolutionDueAt, minutos, feriados) } : {}) } });
    }
    else if (pausado(novo) && !ciclo.pausedAt) await tx.helpdeskSlaCycle.update({ where: { id: ciclo.id }, data: { pausedAt: agora } });
    else if (!pausado(novo) && ciclo.pausedAt) {
      const minutos = minutosUteisEntre(ciclo.pausedAt, agora, feriados);
      await tx.helpdeskSlaCycle.update({ where: { id: ciclo.id }, data: { pausedAt: null, pausedMinutes: { increment: minutos }, ...(!ciclo.manualDeadline ? { resolutionDueAt: somarMinutosUteis(ciclo.resolutionDueAt, minutos, feriados) } : {}) } });
    }
  }
  // A espera por quem pediu (02/12/2026, funcionalidade-980): a régua conta desde
  // quando ela começou; sair dela (ou reabrir) zera.
  const pendingSince = aguardandoSolicitante(novo) ? (aguardandoSolicitante(t.status) ? t.pendingSince : agora) : null;
  await tx.helpdeskTicket.update({ where: { id: t.id }, data: { status: novo, queueOrder, closedAt: fechado(novo) ? agora : null, pendingSince, ...(novo !== "RESOLVIDO" ? { finalizedAt: null } : {}) } });
  if (registrar) await evento(tx, c.ctx.tenantId, t.id, c.ctx.userId, "status", { from: t.status, to: novo });
  // O webhook do escritório (08/12/2026, FUN-1218): resolvido é "concluído"; o resto, "atualizado".
  await registrarEvento(tx, c.ctx.tenantId, novo === "RESOLVIDO" ? "chamado.concluido" : "chamado.atualizado", dadosDoChamado({ ...t, status: novo }));
}

// ── O período de teste (26/11/2026, funcionalidade-853) ─────────────────────
// As regras e os textos moram em teste.ts. Cada passo grava um evento "teste"
// (histórico do chamado e aviso no sino) e passa pela auditoria em `depois`.
/** O que o zod recusou, na frase da regra (e não no JSON do erro). */
function lerOuRecusar<T>(r: { success: true; data: T } | { success: false; error: { issues: { message: string }[] } }): T {
  if (!r.success) throw new Error(r.error.issues[0]?.message ?? "Confira os dados do teste.");
  return r.data;
}
const hoje = () => saoPauloParts(new Date()).dateKey;
/**
 * O chamado concluído sem responsável ganha um (03/12/2026, MEL-1006): quem
 * concluiu e, nos caminhos do teste, quem entregou para teste — o primeiro que
 * pode ser responsável (`responsavelAoConcluir`). O evento entra na linha do
 * tempo já despachado: o aviso da conclusão basta, sem um "Responsáveis
 * alterados" a mais no sino.
 */
async function responsavelSeFaltar(tx: Tx, c: Contexto, t: Awaited<ReturnType<typeof paraAgir>>, comQuemEntregou: boolean) {
  if (t.assignees.length) return;
  const tenantId = c.ctx.tenantId;
  let entregou: string | null = null;
  if (comQuemEntregou) {
    const passos = await tx.helpdeskEvent.findMany({ where: { tenantId, ticketId: t.id, type: "teste" }, orderBy: { createdAt: "desc" }, take: 30, select: { actorId: true, data: true } });
    entregou = passos.find(p => (p.data as Record<string, unknown> | null)?.acao === "pedido")?.actorId ?? null;
  }
  const candidatos = [...new Set([c.ctx.userId, entregou].filter((id): id is string => !!id))];
  const podem = new Set((await tx.user.findMany({ where: { tenantId, active: true, id: { in: candidatos }, role: { not: "READONLY" }, sectors: { some: { sectorCode: t.handlingSectorCode } } }, select: { id: true } })).map(u => u.id));
  const userId = responsavelAoConcluir({ responsaveis: t.assignees.map(a => a.userId), candidatos, podeSer: id => podem.has(id) });
  if (!userId) return;
  await tx.helpdeskAssignee.create({ data: { tenantId, ticketId: t.id, userId } });
  await tx.helpdeskEvent.create({ data: { tenantId, ticketId: t.id, actorId: c.ctx.userId, type: "assignees", data: json({ userIds: [userId], aoConcluir: true }), dispatchedAt: new Date() } });
}
/** Conclui o chamado em teste, com ou sem o retorno de quem pediu: fica registrado qual foi o caso. */
async function concluirTeste(tx: Tx, c: Contexto, t: Awaited<ReturnType<typeof paraAgir>>) {
  await responsavelSeFaltar(tx, c, t, true);
  await mudarStatus(tx, c, t, "RESOLVIDO", false);
  await tx.helpdeskTicket.update({ where: { id: t.id }, data: { testFeedback: null } });
  await evento(tx, c.ctx.tenantId, t.id, c.ctx.userId, "teste", { acao: "concluido", retorno: esperaDecisao(t.testFeedback) ? t.testFeedback : null, de: t.status, para: "RESOLVIDO" });
}

export async function comentar(c: Contexto, id: string, version: number, input: unknown) {
  // Arquivos enviados junto com a mensagem (26/10/2026): sobem antes pela rota de
  // anexos e chegam aqui pelos ids, para ficarem presos à mensagem na conversa.
  const { attachmentIds, ...dados } = z.object({ requestId: z.uuid(), body: z.string().trim().max(15000).default(""), internal: z.boolean().default(false), attachmentIds: ids.default([]) }).parse(input);
  if (!dados.body && !attachmentIds.length) throw new Error("Escreva uma mensagem ou anexe um arquivo.");
  await getPrisma().$transaction(async tx => {
    await travarEscritorio(tx, c.ctx.tenantId);
    if (await tx.helpdeskComment.findFirst({ where: { tenantId: c.ctx.tenantId, ticketId: id, requestId: dados.requestId, authorId: c.ctx.userId } })) return;
    const t = await paraAgir(tx, c, id, version);
    if (!podeResponder(c.ctx, c.config, { ...t, approverIds: strings(t.approverIds) }, t.status, dados.internal)) throw new Error("Não é possível responder neste estado ou com este acesso.");
    const comentario = await tx.helpdeskComment.create({ data: { tenantId: c.ctx.tenantId, ticketId: id, authorId: c.ctx.userId, ...dados } });
    if (attachmentIds.length && (await tx.helpdeskAttachment.updateMany({ where: { tenantId: c.ctx.tenantId, ticketId: id, id: { in: attachmentIds }, uploadedById: c.ctx.userId, commentId: null, internal: dados.internal }, data: { commentId: comentario.id } })).count !== attachmentIds.length) throw new Error("Os arquivos não puderam ser ligados à mensagem. Atualize a página e tente novamente.");
    if (!dados.internal && aguardandoSolicitante(t.status) && !c.ctx.sectors.includes(t.handlingSectorCode) && !isFullWrite(c.ctx.role)) await mudarStatus(tx, c, t, "EM_ANDAMENTO");
    // Resolvido, ainda na janela (02/12/2026, funcionalidade-980): a resposta de quem
    // pediu reabre direto, com prazo novo. Fechado não chega aqui (`podeResponder`).
    else if (!dados.internal && t.status === "RESOLVIDO" && !t.finalizedAt && t.createdById === c.ctx.userId) await mudarStatus(tx, c, t, "EM_ANDAMENTO");
    // A mensagem pública da equipe (02/12/2026, funcionalidade-980): marca a primeira
    // resposta do ciclo e tira o chamado de "Novo" (Aberto/Na fila) para Em andamento.
    else if (!dados.internal && podeOperarNo(c.ctx, c.config, t.handlingSectorCode)) {
      await marcarPrimeiraResposta(tx, c.ctx.tenantId, id, new Date());
      if (aindaNovo(t.status)) await mudarStatus(tx, c, t, "EM_ANDAMENTO");
    }
    await evento(tx, c.ctx.tenantId, id, c.ctx.userId, "comment", { commentId: comentario.id, anexos: attachmentIds.length }, dados.internal);
    // A mensagem pública muda o chamado para quem acompanha de fora (webhook, 08/12/2026, FUN-1218); a nota interna, não.
    if (!dados.internal) await registrarEvento(tx, c.ctx.tenantId, "chamado.atualizado", dadosDoChamado(t));
  });
  await depois(c, id, "comment");
}

/**
 * O que muda na aprovação quando o chamado troca de categoria: a nova pede
 * aprovação, e o chamado volta para "Aguardando aprovação" com os aprovadores
 * dela; não pede, e a aprovação sai. Com aprovação pendente, decide-se antes.
 * Serve ao "Editar dados" da equipe e à troca avulsa do administrador.
 */
async function aprovacaoDaNovaCategoria(tx: Tx, c: Contexto, t: Awaited<ReturnType<typeof paraAgir>>, cat: Categoria) {
  const tenantId = c.ctx.tenantId, id = t.id;
  if (t.approvalStatus === "PENDING") throw new Error("Decida a aprovação pendente antes de mudar a categoria.");
  if (cat.requiresApproval) {
    const aprovadores = (await tx.user.findMany({ where: { tenantId, active: true, role: { not: "READONLY" }, ...(cat.approvalMode === "SPECIFIC_USERS" ? { id: { in: cat.approvalUserIds, not: t.createdById } } : { id: { not: t.createdById }, OR: [{ role: { in: ["ADMIN", "SUPER_ADMIN"] } }, { role: "SECTOR_ADMIN", sectors: { some: { sectorCode: t.requesterSectorCode } } }] }) }, select: { id: true } })).map(u => u.id);
    if (!aprovadores.length) throw new Error("Não há aprovador ativo para a nova categoria.");
    const ultima = await tx.helpdeskApproval.aggregate({ where: { tenantId, ticketId: id }, _max: { cycleNumber: true } });
    await tx.helpdeskApproval.create({ data: { tenantId, ticketId: id, cycleNumber: (ultima._max.cycleNumber ?? 0) + 1 } });
    await tx.helpdeskTicket.update({ where: { id }, data: { approvalRequired: true, approvalStatus: "PENDING", approverIds: aprovadores } });
    await mudarStatus(tx, c, { ...t, approvalStatus: "PENDING" }, "AGUARDANDO_APROVACAO");
  } else {
    await tx.helpdeskTicket.update({ where: { id }, data: { approvalRequired: false, approvalStatus: "NOT_REQUIRED", approverIds: [] } });
  }
}

/** Depois da aprovação do escritório: os aprovadores da categoria, quando ela pede; senão nulo (o chamado vai para a fila). */
async function proximaAprovacaoDaCategoria(tx: Tx, tenantId: string, t: { categoryId: string; requesterSectorCode: string; createdById: string }): Promise<string[] | null> {
  const cat = categoriaSchema.parse(await tx.helpdeskCategory.findFirstOrThrow({ where: { tenantId, id: t.categoryId } }));
  if (!cat.requiresApproval) return null;
  const aprovadores = await aprovadoresDaCategoria(tx, tenantId, cat, t.requesterSectorCode, t.createdById);
  return aprovadores.length ? aprovadores : null;
}

export async function alterar(c: Contexto, id: string, version: number, operacao: string, valor: unknown) {
  const extra: Record<string, string> = {};
  await getPrisma().$transaction(async tx => {
    await travarEscritorio(tx, c.ctx.tenantId);
    const t = await paraAgir(tx, c, id, version);
    const tenantId = c.ctx.tenantId;
    if (operacao === "teste_retorno") {
      // O retorno do teste (funcionalidade-853): quem abriu o chamado, ou o
      // administrador do escritório. "Funcionou" e "Funcionou, com ressalva"
      // (07/12/2026, MEL-1215) concluem; "Não funcionou" volta para o
      // atendimento; os outros deixam o chamado em teste, e quem atende decide
      // entre prorrogar e concluir.
      if (!emTeste(t.status)) throw new Error("O chamado não está em teste.");
      if (!podeResponderTeste({ userId: c.ctx.userId, role: c.ctx.role, somenteLeitura: c.ctx.subscriptionReadOnly }, t)) throw new Error("Só quem abriu o chamado ou o administrador responde o teste.");
      const d = lerOuRecusar(retornoDoTesteSchema.safeParse(valor));
      const para = EFEITO_DO_RETORNO[d.retorno];
      // Concluiu: sem responsável, fica quem entregou para teste (MEL-1006).
      if (para === "RESOLVIDO") await responsavelSeFaltar(tx, c, t, true);
      if (para) await mudarStatus(tx, c, t, para, false);
      await tx.helpdeskTicket.update({ where: { id }, data: { testFeedback: para ? null : d.retorno } });
      await evento(tx, tenantId, id, c.ctx.userId, "teste", { acao: "retorno", retorno: d.retorno, ...(d.texto ? { texto: d.texto } : {}), ...(para ? { de: t.status, para } : {}) });
      extra.retorno = d.retorno;
    } else if (operacao === "aprovar") {
      if (t.createdById === c.ctx.userId) throw new Error("O solicitante não aprova a própria abertura.");
      if (!isFullWrite(c.ctx.role) && !strings(t.approverIds).includes(c.ctx.userId)) throw new Error("Você não é aprovador deste chamado.");
      const d = z.object({ aprovado: z.boolean(), motivo: z.string().trim().min(1).max(2000) }).parse(valor);
      if (t.approvalStatus !== "PENDING" || t.status !== "AGUARDANDO_APROVACAO") throw new Error("A aprovação já foi decidida ou o chamado foi encerrado.");
      const a = await tx.helpdeskApproval.findFirstOrThrow({ where: { tenantId, ticketId: id, status: "PENDING" }, orderBy: { cycleNumber: "desc" } });
      const status = d.aprovado ? "APPROVED" : "REJECTED";
      await tx.helpdeskApproval.update({ where: { id: a.id }, data: { status, note: d.motivo, decidedAt: new Date(), decidedById: c.ctx.userId } });
      // Aprovado pela coordenação (a regra do escritório, FUN-1071), o chamado
      // ainda passa pela aprovação da categoria, quando ela pede.
      const daCategoria = d.aprovado && a.origem === "ESCRITORIO" ? await proximaAprovacaoDaCategoria(tx, tenantId, t) : null;
      if (daCategoria) {
        await tx.helpdeskApproval.create({ data: { tenantId, ticketId: id, cycleNumber: a.cycleNumber + 1, origem: "CATEGORIA" } });
        await tx.helpdeskTicket.update({ where: { id }, data: { approvalStatus: "PENDING", approverIds: daCategoria } });
        await evento(tx, tenantId, id, c.ctx.userId, "approval", { aprovado: true, seguePara: "categoria" });
      } else {
        await tx.helpdeskTicket.update({ where: { id }, data: { approvalStatus: status } });
        await mudarStatus(tx, c, { ...t, approvalStatus: status }, d.aprovado ? "ABERTO" : "CANCELADO");
        await evento(tx, tenantId, id, c.ctx.userId, "approval", { aprovado: d.aprovado });
      }
    } else if (operacao === "pedir_reabertura") {
      const reason = z.string().trim().min(5).max(2000).parse(valor);
      if (t.status !== "RESOLVIDO") throw new Error("Só um chamado resolvido pode receber pedido de reabertura.");
      // Desde 02/12/2026 (funcionalidade-980): na janela, a resposta reabre direto;
      // fechado não reabre — abre-se outro chamado.
      if (t.finalizedAt) throw new Error("O chamado está fechado e não reabre. Abra um novo chamado, citando este.");
      if (await tx.helpdeskReopenRequest.count({ where: { tenantId, ticketId: id, status: "PENDING" } })) throw new Error("Já existe um pedido de reabertura pendente.");
      await tx.helpdeskReopenRequest.create({ data: { tenantId, ticketId: id, requestedById: c.ctx.userId, reason } });
      await evento(tx, tenantId, id, c.ctx.userId, "reopen_requested");
    } else if (operacao === "decidir_reabertura") {
      exigirGestaoNo(c, t.handlingSectorCode);
      const d = z.object({ aprovado: z.boolean(), motivo: z.string().trim().min(1).max(2000) }).parse(valor);
      const r = await tx.helpdeskReopenRequest.findFirst({ where: { tenantId, ticketId: id, status: "PENDING" } });
      if (!r || t.status !== "RESOLVIDO") throw new Error("Pedido de reabertura indisponível.");
      await tx.helpdeskReopenRequest.update({ where: { id: r.id }, data: { status: d.aprovado ? "APPROVED" : "REJECTED", decidedById: c.ctx.userId, decidedAt: new Date(), note: d.motivo } });
      if (d.aprovado) await mudarStatus(tx, c, t, "EM_ANDAMENTO");
      await evento(tx, tenantId, id, c.ctx.userId, "reopen_decided", { aprovado: d.aprovado });
    } else if (operacao === "redirecionar") {
      // Redirecionar para outro setor administrador (12/11/2026): os responsáveis
      // eram do setor de antes e saem; na fila, o chamado vai para o fim da fila
      // do novo setor. A situação e a conversa seguem como estão.
      //
      // Dois tipos desde 16/11/2026 (funcionalidade-709):
      // - "continuar": o outro setor faz a parte dele, e o de antes passa a
      //   acompanhar o chamado (vê, é avisado das situações, não atende). O que
      //   o outro setor precisa fazer é obrigatório.
      // - "corrigir": o chamado estava no setor errado; o de antes sai, como era.
      if (!podeRedirecionar(c.ctx, c.config, t.handlingSectorCode)) throw new Error("Só a equipe do setor que atende ou o administrador pode redirecionar o chamado.");
      if (fechado(t.status)) throw new Error("O chamado está encerrado.");
      const d = z.object({ setor: z.string().trim().min(1).max(40), motivo: z.string().trim().max(1000).default(""), tipo: z.enum(["continuar", "corrigir"]).default("corrigir") }).parse(valor);
      if (d.tipo === "continuar" && d.motivo.length < 5) throw new Error("Conte o que o outro setor precisa fazer para continuar.");
      if (d.setor === t.handlingSectorCode) throw new Error("O chamado já está com este setor.");
      if (!c.config.sectorCodes.includes(d.setor)) throw new Error("Escolha um dos setores que administram os chamados.");
      let queueOrder = t.queueOrder;
      if (t.status === "NA_FILA") {
        const max = await tx.helpdeskTicket.aggregate({ where: { tenantId, handlingSectorCode: d.setor, status: "NA_FILA" }, _max: { queueOrder: true } });
        queueOrder = (max._max.queueOrder ?? 0) + 1;
      }
      await tx.helpdeskAssignee.deleteMany({ where: { tenantId, ticketId: id } });
      await tx.helpdeskTicket.update({ where: { id }, data: { handlingSectorCode: d.setor, queueOrder } });
      // Quem passa a atender deixa de só acompanhar; quem encaminhou para continuar passa a acompanhar.
      await tx.helpdeskTicketSector.deleteMany({ where: { tenantId, ticketId: id, sectorCode: d.setor } });
      if (d.tipo === "continuar") await tx.helpdeskTicketSector.upsert({ where: { tenantId_ticketId_sectorCode: { tenantId, ticketId: id, sectorCode: t.handlingSectorCode } }, create: { tenantId, ticketId: id, sectorCode: t.handlingSectorCode }, update: {} });
      // Os nomes vão no evento: a linha do tempo roda no navegador, sem o cadastro de setores.
      const nomes = new Map((await tx.sector.findMany({ where: { tenantId, code: { in: [t.handlingSectorCode, d.setor] } }, select: { code: true, label: true } })).map(s => [s.code, s.label]));
      await evento(tx, tenantId, id, c.ctx.userId, "setor", { from: t.handlingSectorCode, to: d.setor, fromLabel: nomes.get(t.handlingSectorCode) ?? t.handlingSectorCode, toLabel: nomes.get(d.setor) ?? d.setor, tipo: d.tipo, ...(d.motivo ? { motivo: d.motivo } : {}) });
    } else if (operacao === "categoria") {
      // Trocar a categoria (25/11/2026, funcionalidade-827): o administrador
      // corrige a da triagem mesmo sem ser do setor que atende — o "Editar
      // dados" é só da equipe. Muda só a categoria: título, descrição e campos
      // ficam como estão, e a aprovação segue a regra da nova categoria.
      if (!isFullWrite(c.ctx.role) && !podeOperarNo(c.ctx, c.config, t.handlingSectorCode)) throw new Error("Só o administrador ou a equipe do setor que atende troca a categoria.");
      if (fechado(t.status)) throw new Error("O chamado está encerrado.");
      if (emTriagem(t.status)) throw new Error("A triagem automática ainda está analisando este chamado. Aguarde alguns segundos e tente de novo.");
      const categoryId = z.string().trim().min(1).max(64).parse(valor);
      if (categoryId === t.categoryId) throw new Error("O chamado já está nessa categoria.");
      if (!categoriasClassificaveis(await categorias(c, true)).some(cat => cat.id === categoryId)) throw new Error("Escolha uma categoria ativa da árvore de chamados, e não um grupo.");
      const cat = categoriaSchema.parse(await tx.helpdeskCategory.findFirstOrThrow({ where: { tenantId, id: categoryId } }));
      await aprovacaoDaNovaCategoria(tx, c, t, cat);
      await tx.helpdeskTicket.update({ where: { id }, data: { categoryId } });
      await evento(tx, tenantId, id, c.ctx.userId, "category", { from: t.categoryId, to: categoryId, manual: true });
    } else {
      exigirOperacao(c, t.handlingSectorCode);
      // O concluído (resolvido, fechado ou cancelado) era todo travado; desde
      // 03/12/2026 a equipe corrige os dados e os responsáveis (MEL-1007) e
      // reabre o resolvido (FUN-1008). O resto continua travado.
      const concluido = fechado(t.status);
      if (concluido && !operaNoConcluido(operacao)) throw new Error("O chamado está encerrado.");
      if (!concluido && operacao === "reabrir") throw new Error("Só um chamado resolvido reabre.");
      // Enquanto a triagem roda (10/11/2026), situação e dados são dela: é ela que
      // grava a categoria, o título e a situação de abertura. O resto (assumir,
      // participantes, prioridade, mensagem) segue liberado.
      if (emTriagem(t.status) && (operacao === "status" || operacao === "dados" || operacao === "teste_pedir")) throw new Error("A triagem automática ainda está analisando este chamado. Aguarde alguns segundos e tente de novo.");
      if (operacao === "resolver") {
        // Resolver pela janela (02/12/2026, funcionalidade-980): a solução e a
        // categoria confirmada. A categoria de abertura fica gravada; a de
        // encerramento é a confirmada, e a troca vai ao histórico.
        const d = lerOuRecusar(resolverSchema.safeParse(valor));
        const [atual, nova] = await Promise.all([
          tx.helpdeskCategory.findFirstOrThrow({ where: { tenantId, id: t.categoryId }, select: { id: true, name: true } }),
          tx.helpdeskCategory.findFirst({ where: { tenantId, id: d.categoryId }, select: { id: true, name: true } }),
        ]);
        if (!nova || !categoriaEncerra(nova.name)) throw new Error(NAO_RESOLVE_A_CLASSIFICAR);
        if (!categoriasClassificaveis(await categorias(c, true)).some(cat => cat.id === nova.id)) throw new Error("Escolha uma categoria ativa da árvore de chamados, e não um grupo.");
        if (nova.id !== t.categoryId) await evento(tx, tenantId, id, c.ctx.userId, "category", { from: t.categoryId, to: nova.id, manual: true, aoResolver: true });
        await tx.helpdeskTicket.update({ where: { id }, data: { categoryId: nova.id, openingCategoryId: aberturaParaGravar(t.openingCategoryId, { id: atual.id, nome: atual.name }), closingCategoryId: nova.id, closingNote: d.solucao } });
        if (emTeste(t.status)) await concluirTeste(tx, c, t);
        else {
          await responsavelSeFaltar(tx, c, t, false);
          await mudarStatus(tx, c, t, "RESOLVIDO", false);
          await evento(tx, tenantId, id, c.ctx.userId, "status", { from: t.status, to: "RESOLVIDO", solucao: d.solucao });
        }
        extra.solucao = "sim";
      }
      else if (operacao === "cancelar") {
        // Cancelar pede o motivo (02/12/2026, funcionalidade-980).
        const d = lerOuRecusar(cancelarSchema.safeParse(valor));
        await tx.helpdeskTicket.update({ where: { id }, data: { closingNote: d.motivo, ...(emTeste(t.status) ? { testFeedback: null } : {}) } });
        await mudarStatus(tx, c, t, "CANCELADO", false);
        await evento(tx, tenantId, id, c.ctx.userId, "status", { from: t.status, to: "CANCELADO", motivo: d.motivo });
      }
      else if (operacao === "reabrir") {
        // Reabrir pela equipe (03/12/2026, FUN-1008): o resolvido, ainda na janela
        // ou já fechado, volta para Em andamento com o motivo da lista. O prazo
        // anda como na reabertura pela resposta de quem pediu (`mudarStatus`
        // abre um ciclo novo e limpa o `finalizedAt`). O cancelado não reabre.
        if (t.status !== "RESOLVIDO") throw new Error("Só um chamado resolvido reabre.");
        const d = lerOuRecusar(reaberturaSchema.safeParse(valor));
        // Um pedido de reabertura antigo que esperava o gestor fica atendido.
        await tx.helpdeskReopenRequest.updateMany({ where: { tenantId, ticketId: id, status: "PENDING" }, data: { status: "APPROVED", decidedById: c.ctx.userId, decidedAt: new Date(), note: "Reaberto pela equipe." } });
        await mudarStatus(tx, c, t, "EM_ANDAMENTO", false);
        await evento(tx, tenantId, id, c.ctx.userId, "status", { from: t.status, to: "EM_ANDAMENTO", reaberto: true, codigo: d.motivo, motivo: textoDaReabertura(d), ...(t.finalizedAt ? { estavaFechado: true } : {}) });
        extra.reabertura = d.motivo;
      }
      else if (operacao === "status") {
        const novo = z.enum(STATUS).parse(valor);
        if (emTriagem(novo)) throw new Error("Só a triagem automática põe o chamado em Aguardando triagem.");
        // Encerrar é pela janela, que pede a solução ou o motivo (02/12/2026).
        if (novo === "RESOLVIDO") throw new Error(RESOLVER_PELA_JANELA);
        if (novo === "CANCELADO") throw new Error(CANCELAR_PELA_JANELA);
        if (emTeste(novo)) throw new Error("Para pôr o chamado em teste, use “Pedir teste”: ele pede o prazo.");
        // Saindo do teste pelo seletor (funcionalidade-853): outra situação
        // encerra o teste, e o evento dele é só histórico — quem avisa é o
        // "status". Resolver o que está em teste é pela janela ("resolver").
        await mudarStatus(tx, c, t, novo);
        if (emTeste(t.status)) {
          await tx.helpdeskTicket.update({ where: { id }, data: { testFeedback: null } });
          await tx.helpdeskEvent.create({ data: { tenantId, ticketId: id, actorId: c.ctx.userId, type: "teste", data: json({ acao: "encerrado", para: novo }), dispatchedAt: new Date() } });
        }
      }
      else if (operacao === "teste_pedir") {
        // Pedir o teste da entrega: quem atende, com o prazo e o que testar.
        if (emTeste(t.status)) throw new Error("O chamado já está em teste. Para mudar o prazo, prorrogue o teste.");
        if (t.approvalStatus === "PENDING") throw new Error("Este chamado aguarda aprovação.");
        const d = lerOuRecusar(pedidoDeTesteSchema.safeParse(valor));
        const erro = erroDoPrazo(d.ate, hoje()); if (erro) throw new Error(erro);
        await mudarStatus(tx, c, t, "EM_TESTE", false);
        await tx.helpdeskTicket.update({ where: { id }, data: { testDueAt: fimDoDia(d.ate), testStartedAt: new Date(), testInstructions: d.oQueTestar || null, testFeedback: null } });
        await evento(tx, tenantId, id, c.ctx.userId, "teste", { acao: "pedido", ate: d.ate, ...(d.oQueTestar ? { oQueTestar: d.oQueTestar } : {}), de: t.status, para: "EM_TESTE" });
      } else if (operacao === "teste_prorrogar") {
        if (!emTeste(t.status)) throw new Error("O chamado não está em teste.");
        const d = lerOuRecusar(prorrogacaoDoTesteSchema.safeParse(valor));
        const erro = erroDoPrazo(d.ate, hoje()); if (erro) throw new Error(erro);
        const antes = t.testDueAt ? diaDoPrazo(t.testDueAt) : null;
        if (antes === d.ate) throw new Error("Escolha um prazo diferente do atual.");
        // O retorno pendente ("Não consegui testar", "Outro") foi decidido: o teste segue com o prazo novo.
        await tx.helpdeskTicket.update({ where: { id }, data: { testDueAt: fimDoDia(d.ate), testFeedback: null } });
        await evento(tx, tenantId, id, c.ctx.userId, "teste", { acao: "prorrogado", ate: d.ate, ...(antes ? { antes } : {}), ...(d.motivo ? { motivo: d.motivo } : {}) });
      } else if (operacao === "teste_concluir") {
        // Concluir mesmo sem retorno: fica registrado como "concluído sem retorno do teste".
        if (!emTeste(t.status)) throw new Error("O chamado não está em teste.");
        await concluirTeste(tx, c, t);
      }
      else if (operacao === "assumir") {
        await tx.helpdeskAssignee.upsert({ where: { tenantId_ticketId_userId: { tenantId, ticketId: id, userId: c.ctx.userId } }, create: { tenantId, ticketId: id, userId: c.ctx.userId }, update: {} });
        await evento(tx, tenantId, id, c.ctx.userId, "assignees", { assumiu: true });
        // Assumir é começar o atendimento (02/12/2026, funcionalidade-980).
        if (aindaNovo(t.status)) await mudarStatus(tx, c, t, "EM_ANDAMENTO");
      } else if (operacao === "responsaveis" || operacao === "participantes") {
        exigirGestaoNo(c, t.handlingSectorCode); const escolhidos = ids.parse(valor);
        const validos = await tx.user.findMany({ where: { tenantId, active: true, id: { in: escolhidos }, ...(operacao === "responsaveis" ? { role: { not: "READONLY" }, sectors: { some: { sectorCode: t.handlingSectorCode } } } : {}) }, select: { id: true } });
        if (validos.length !== escolhidos.length) throw new Error("Usuário inválido, de outro escritório ou fora do setor responsável.");
        if (operacao === "responsaveis") {
          await tx.helpdeskAssignee.deleteMany({ where: { tenantId, ticketId: id } });
          if (escolhidos.length) await tx.helpdeskAssignee.createMany({ data: escolhidos.map(userId => ({ tenantId, ticketId: id, userId })) });
        } else {
          await tx.helpdeskParticipant.deleteMany({ where: { tenantId, ticketId: id } });
          if (escolhidos.length) await tx.helpdeskParticipant.createMany({ data: escolhidos.map(userId => ({ tenantId, ticketId: id, userId })) });
        }
        await evento(tx, tenantId, id, c.ctx.userId, operacao === "responsaveis" ? "assignees" : "participants", { userIds: escolhidos });
        // Ganhar responsável é começar o atendimento (02/12/2026, funcionalidade-980).
        if (operacao === "responsaveis" && escolhidos.length && aindaNovo(t.status)) await mudarStatus(tx, c, t, "EM_ANDAMENTO");
      } else if (operacao === "prioridade") {
        await tx.helpdeskTicket.update({ where: { id }, data: { priority: z.enum(PRIORIDADES).parse(valor) } });
        await evento(tx, tenantId, id, c.ctx.userId, "priority", { priority: valor });
      } else if (operacao === "dados") {
        const d = dadosSchema.parse(valor);
        if (d.requesterSectorCode !== t.requesterSectorCode) throw new Error("O setor de origem é preservado no chamado.");
        const catRow = await tx.helpdeskCategory.findFirstOrThrow({ where: { tenantId, id: d.categoryId } });
        const cat = categoriaSchema.parse(catRow);
        validarFormulario(d, cat, await tx.helpdeskAttachment.findMany({ where: { tenantId, ticketId: id } }));
        if (concluido) {
          // A correção do concluído (03/12/2026, MEL-1007): a situação, a
          // prioridade e a aprovação ficam como estão; a solução (ou o motivo do
          // cancelamento) também se corrige; o resolvido segue numa categoria que
          // encerra, e a de encerramento acompanha a correção. A linha do tempo
          // diz o que mudou.
          const { solucao } = correcaoDoEncerramentoSchema.parse(valor);
          const mudouCategoria = d.categoryId !== t.categoryId;
          if (mudouCategoria && t.status === "RESOLVIDO") {
            if (!categoriaEncerra(catRow.name)) throw new Error(NAO_RESOLVE_A_CLASSIFICAR);
            if (!categoriasClassificaveis(await categorias(c, true)).some(cat => cat.id === d.categoryId)) throw new Error("Escolha uma categoria ativa da árvore de chamados, e não um grupo.");
          }
          const antes = { title: t.title, description: t.description, categoryId: t.categoryId, requestData: t.requestData as Record<string, string>, tags: strings(t.tags), closingNote: t.closingNote };
          const depois = { title: d.title, description: d.description, categoryId: d.categoryId, requestData: d.requestData, tags: d.tags, closingNote: solucao ?? t.closingNote };
          const campos = camposCorrigidos(antes, depois, t.status === "CANCELADO");
          if (!campos.length) throw new Error("Nada mudou nos dados do chamado.");
          await tx.helpdeskTicket.update({ where: { id }, data: { title: d.title, description: d.description, categoryId: d.categoryId, requestData: json(d.requestData), tags: d.tags, closingNote: depois.closingNote, ...(mudouCategoria && t.status === "RESOLVIDO" ? { closingCategoryId: d.categoryId } : {}) } });
          await evento(tx, tenantId, id, c.ctx.userId, mudouCategoria ? "category" : "details", { corrigido: true, campos, ...(mudouCategoria ? { from: t.categoryId, to: d.categoryId } : {}) });
          extra.correcao = campos.join(", ");
          return;
        }
        if (d.categoryId !== t.categoryId) await aprovacaoDaNovaCategoria(tx, c, t, cat);
        await tx.helpdeskTicket.update({ where: { id }, data: { title: d.title, description: d.description, categoryId: d.categoryId, requestData: json(d.requestData), tags: d.tags, priority: d.priority } });
        await evento(tx, tenantId, id, c.ctx.userId, d.categoryId === t.categoryId ? "details" : "category");
      } else if (operacao === "checklist") {
        const d = z.object({ id: identidade, done: z.boolean() }).parse(valor);
        if (!(await tx.helpdeskChecklistItem.updateMany({ where: { id: d.id, tenantId, ticketId: id }, data: { done: d.done, doneById: d.done ? c.ctx.userId : null, doneAt: d.done ? new Date() : null } })).count) throw new Error("Item não encontrado.");
        await evento(tx, tenantId, id, c.ctx.userId, "checklist", {}, true);
      } else if (operacao === "prazo") {
        exigirGestaoNo(c, t.handlingSectorCode); const d = z.object({ prazo: z.iso.datetime({ offset: true }), motivo: z.string().trim().min(5).max(1000) }).parse(valor);
        const ciclo = t.cycles[0]; if (!ciclo || ciclo.resolvedAt) throw new Error("O atendimento ainda não possui SLA ativo.");
        if (new Date(d.prazo) <= ciclo.openedAt) throw new Error("O prazo precisa ser posterior ao início do atendimento.");
        await tx.helpdeskSlaCycle.update({ where: { id: ciclo.id }, data: { resolutionDueAt: new Date(d.prazo), manualDeadline: true } });
        await evento(tx, tenantId, id, c.ctx.userId, "deadline", d);
      } else if (operacao === "fila") {
        exigirGestaoNo(c, t.handlingSectorCode); const posicao = z.number().int().min(1).max(100000).parse(valor);
        if (t.status !== "NA_FILA") throw new Error("O chamado não está na fila.");
        // Uma fila por setor que atende (12/11/2026).
        const fila = await tx.helpdeskTicket.findMany({ where: { tenantId, handlingSectorCode: t.handlingSectorCode, status: "NA_FILA", id: { not: id } }, orderBy: [{ queueOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }], select: { id: true } });
        fila.splice(Math.min(posicao - 1, fila.length), 0, { id });
        for (const [i, item] of fila.entries()) await tx.helpdeskTicket.update({ where: { id: item.id }, data: { queueOrder: i + 1, ...(item.id !== id ? { version: { increment: 1 } } : {}) } });
        await evento(tx, tenantId, id, c.ctx.userId, "queue", { posicao });
      } else throw new Error("Operação desconhecida.");
    }
  });
  await depois(c, id, operacao, extra);
}
