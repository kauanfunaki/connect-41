// Os gatilhos dos quadros no servidor (02/12/2026, funcionalidade-955): o que a
// tela "Abertura automática" lê e o motor que abre as tarefas. A regra mora em
// `gatilhos.ts`; a gravação, nas actions da tela.
//
// O motor roda no agendador dos alertas (a cada 15 min) e logo depois de mexer
// num chamado. Cada evento vira tarefa uma vez só: o disparo é gravado na mesma
// transação da tarefa, com chave única por gatilho e origem — duas passadas ao
// mesmo tempo não abrem em dobro. Só conta o que aconteceu depois de o gatilho
// ser ligado: ligar não despeja o passado no quadro.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { criarComNumero } from "@/lib/enderecoCurtoNumeracao";
import { boardPath } from "@/lib/kanbanPaths";
import { getSectorUsers } from "@/lib/sectorUsers";
import { endereco } from "@/lib/enderecoCurto";
import { isModuleEnabled } from "@/lib/modules";
import { addDaysToKey, saoPauloParts } from "@/lib/agenda";
import { nomeExibicao } from "@/lib/companyName";
import { ROTULO_DA_CERTIDAO, type TipoDeCertidao } from "@/lib/certidoes/regras";
import { formatarReais, formatCalendarDate } from "@/lib/format";
import { MOTIVO_LABEL, type MotivoCanonico } from "@/lib/rescisao/motivos";
import { enderecoNoDp, fimDoGozo } from "@/lib/dp/ciclo";
import { rotuloDaOrigem } from "@/lib/recrutamento/fichaDoCandidato";
import { rotuloDaOrigem as origemDoLead } from "@/lib/leads/regras";
import { tituloDoCartao as tituloDoCartaoDaRegra } from "@/lib/drive/regrasDaPasta/regras";
import {
  ANTECEDENCIA_DAS_CONTAS,
  ANTECEDENCIA_DO_VENCIMENTO,
  LOTE_POR_GATILHO,
  STATUS_DO_CHAMADO_QUE_DISPARA,
  eventoDoGatilho,
  origemDoVencimento,
  competenciaLegivel,
  rotuloDoSped,
  tituloDasContasDoDia,
  tituloDaTarefaDaPessoa,
  PRIORIDADE_DA_TRANSFERENCIA,
  tituloDaTarefaDaSolicitacao,
  tituloDaTarefaDaTransferencia,
  tituloDaTarefaDeVencimento,
  tituloDaTarefaDoChamado,
  trechoDoPedido,
  vencimentoDispara,
} from "./gatilhos";
import { EVENTO_POR_DATA, ORIGEM_DA_DATA, ajusteDaRegra, lerRegraDaData, ocorrenciaDevida, quandoDaRegra, tituloDaOcorrencia } from "./gatilhoPorData";
import { feriadosDoEscritorio } from "@/lib/feriados";
import { tituloDaTransferencia } from "@/lib/handoffs";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { sanitizeDocumentHtml } from "@/lib/clientDocuments";
import { lerDadosDoModelo } from "./novaTarefa";

export type GatilhoNaTela = {
  id: string;
  evento: string;
  rotulo: string;
  modulo: string;
  ativo: boolean;
  coluna: string | null;
  responsavel: string | null;
  disparos: number;
  /** O gatilho por data (06/12/2026, MEL-1137): a regra em palavras e o título; nulo no gatilho por evento. */
  porData: { quando: string; ajuste: string | null; titulo: string } | null;
};

export type QuadroDoSetor = {
  id: string;
  nome: string;
  espaco: string;
  pasta: string | null;
  automatico: boolean;
  colunas: { id: string; name: string }[];
  /** As colunas como o "Editar estágios" as grava: a faixa de colunas da tela (06/12/2026, MEL-1137). */
  colunasParaEditar: { id: string; name: string; color: string; type: "NOT_STARTED" | "IN_PROGRESS" | "PENDING" | "DONE" }[];
  gatilhos: GatilhoNaTela[];
};

/** Os quadros ativos do setor, cada um com os gatilhos dele. */
export async function quadrosComGatilhos(tenantId: string, sectorCode: string): Promise<QuadroDoSetor[]> {
  const prisma = getPrisma();
  const [listas, gatilhos, pessoas] = await Promise.all([
    prisma.pipeline.findMany({
      where: { tenantId, sectorCode, active: true },
      orderBy: [{ space: { order: "asc" } }, { space: { name: "asc" } }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        systemKey: true,
        space: { select: { name: true } },
        folder: { select: { name: true } },
        stages: { orderBy: { order: "asc" }, select: { id: true, name: true, color: true, type: true, isTerminal: true } },
      },
    }),
    prisma.gatilhoDoQuadro.findMany({
      where: { tenantId, sectorCode },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        pipelineId: true,
        evento: true,
        ativo: true,
        stageId: true,
        responsavelId: true,
        regraDaData: true,
        tituloDaTarefa: true,
        _count: { select: { disparos: true } },
      },
    }),
    getSectorUsers(tenantId, sectorCode),
  ]);
  const nomeDaPessoa = new Map(pessoas.map((p) => [p.id, p.name]));
  return listas.map((l) => ({
    id: l.id,
    nome: l.name,
    espaco: l.space.name,
    pasta: l.folder?.name ?? null,
    automatico: l.systemKey != null,
    colunas: l.stages.map((s) => ({ id: s.id, name: s.name })),
    // Como o quadro passa ao "Editar estágios" (src/app/(app)/kanban/[id]/page.tsx).
    colunasParaEditar: l.stages.map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color ?? "#586577",
      type: s.isTerminal ? ("DONE" as const) : s.type === "DONE" ? ("NOT_STARTED" as const) : s.type,
    })),
    gatilhos: gatilhos
      .filter((g) => g.pipelineId === l.id)
      .map((g) => {
        const ev = eventoDoGatilho(g.evento);
        const regra = g.evento === EVENTO_POR_DATA ? lerRegraDaData(g.regraDaData) : null;
        return {
          id: g.id,
          evento: g.evento,
          rotulo: regra ? "Numa data" : (ev?.rotulo ?? g.evento),
          modulo: regra ? "Data" : (ev?.modulo ?? ""),
          ativo: g.ativo,
          coluna: l.stages.find((s) => s.id === g.stageId)?.name ?? null,
          responsavel: g.responsavelId ? (nomeDaPessoa.get(g.responsavelId) ?? null) : null,
          disparos: g._count.disparos,
          porData:
            regra && regra.ok
              ? { quando: quandoDaRegra(regra.dados), ajuste: ajusteDaRegra(regra.dados), titulo: g.tituloDaTarefa ?? "" }
              : null,
        };
      }),
  }));
}

function revalidar(pipelineId: string) {
  // Fora de uma requisição (o agendador) não há o que revalidar.
  try {
    revalidatePath(boardPath({ id: pipelineId }));
  } catch {
    /* sem requisição */
  }
}

type GatilhoAtivo = {
  id: string;
  tenantId: string;
  sectorCode: string;
  pipelineId: string;
  stageId: string | null;
  responsavelId: string | null;
  createdAt: Date;
  /** Só no gatilho por data (06/12/2026, MEL-1137). */
  regraDaData?: unknown;
  tituloDaTarefa?: string | null;
  modeloId?: string | null;
};

/** A coluna de entrada e o responsável do gatilho, conferidos na hora (a lista e o setor mudam). */
async function destinoDoGatilho(g: GatilhoAtivo): Promise<{ stageId: string; responsavelId: string | null } | null> {
  const prisma = getPrisma();
  const lista = await prisma.pipeline.findFirst({
    where: { id: g.pipelineId, tenantId: g.tenantId, active: true },
    select: { stages: { orderBy: { order: "asc" }, select: { id: true } } },
  });
  if (!lista || lista.stages.length === 0) return null;
  const stageId = lista.stages.some((s) => s.id === g.stageId) ? g.stageId! : lista.stages[0].id;
  // Quem saiu do setor deixa de receber: a tarefa nasce sem responsável.
  const responsavelId = g.responsavelId && (await getSectorUsers(g.tenantId, g.sectorCode)).some((u) => u.id === g.responsavelId) ? g.responsavelId : null;
  return { stageId, responsavelId };
}

/** Abre a tarefa e grava o disparo juntos; a origem que já abriu é pulada. */
async function abrirTarefa(
  g: GatilhoAtivo,
  destino: { stageId: string; responsavelId: string | null },
  origem: { tipo: string; id: string },
  tarefa: {
    title: string;
    description: string;
    dueDate?: Date | null;
    priority?: number;
    tagIds?: string[];
    /** A empresa ou a pessoa do cartão, quando a origem tem uma. */
    entidade?: { tipo: "COMPANY" | "PERSON"; id: string };
    /** Quem já cuida da origem: vale no lugar do responsável do gatilho. */
    responsaveis?: string[];
  },
): Promise<boolean> {
  const responsaveis = tarefa.responsaveis?.length ? tarefa.responsaveis : destino.responsavelId ? [destino.responsavelId] : [];
  // A parte da transferência e o chamado têm a coluna única na tarefa (18/12/2026,
  // FUN-1472): a mesma origem nunca vira duas tarefas, pelo gatilho ou pela
  // abertura automática do setor. A que já tem tarefa só registra o disparo.
  const colunaDaOrigem = origem.tipo === "HandoffSector" ? { handoffSectorId: origem.id } : origem.tipo === "HelpdeskTicket" ? { helpdeskTicketId: origem.id } : null;
  if (colunaDaOrigem) {
    const ja = await getPrisma().pipelineItem.findFirst({ where: { tenantId: g.tenantId, ...colunaDaOrigem }, select: { id: true } });
    if (ja) {
      await getPrisma()
        .disparoDoGatilho.create({ data: { tenantId: g.tenantId, gatilhoId: g.id, origemTipo: origem.tipo, origemId: origem.id, pipelineItemId: ja.id } })
        .catch(() => {});
      return false;
    }
  }
  try {
    await criarComNumero("tarefa", g.tenantId, async (tx, number) => {
      const item = await tx.pipelineItem.create({
        data: {
          tenantId: g.tenantId,
          number,
          pipelineId: g.pipelineId,
          stageId: destino.stageId,
          title: tarefa.title,
          description: tarefa.description,
          dueDate: tarefa.dueDate ?? null,
          priority: tarefa.priority ?? 0,
          tags: tarefa.tagIds && tarefa.tagIds.length > 0 ? { create: tarefa.tagIds.map((tagId) => ({ tagId })) } : undefined,
          assignees: responsaveis.length > 0 ? { create: responsaveis.map((userId) => ({ userId })) } : undefined,
          ...(tarefa.entidade ? { entityType: tarefa.entidade.tipo, entityId: tarefa.entidade.id } : {}),
          ...(colunaDaOrigem ?? {}),
        },
        select: { id: true },
      });
      await tx.disparoDoGatilho.create({
        data: { tenantId: g.tenantId, gatilhoId: g.id, origemTipo: origem.tipo, origemId: origem.id, pipelineItemId: item.id },
      });
      return item;
    });
    return true;
  } catch (err) {
    // A chave única do disparo: outra passada abriu primeiro. Nada a fazer.
    if (typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002") return false;
    throw err;
  }
}

const JANELA_EM_DIAS = 30;

function escapar(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** "Chamado chegou ao setor": os chamados com o setor, abertos depois de ligado o gatilho. */
async function dispararChamados(g: GatilhoAtivo): Promise<number> {
  const prisma = getPrisma();
  const evento = eventoDoGatilho("chamado.no_setor")!;
  // A janela: o que entrou depois de ligado o gatilho e nos últimos 30 dias. O
  // agendador passa a cada 15 min, então nada fica de fora, e a lista do que
  // já abriu não cresce sem fim.
  const desde = new Date(Math.max(g.createdAt.getTime(), Date.now() - JANELA_EM_DIAS * 86_400_000));
  const ja = await prisma.disparoDoGatilho.findMany({
    where: { gatilhoId: g.id, origemTipo: evento.origemTipo, createdAt: { gte: new Date(desde.getTime() - 86_400_000) } },
    select: { origemId: true },
  });
  const chamados = await prisma.helpdeskTicket.findMany({
    where: {
      tenantId: g.tenantId,
      handlingSectorCode: g.sectorCode,
      status: { in: [...STATUS_DO_CHAMADO_QUE_DISPARA] },
      createdAt: { gte: desde },
      ...(ja.length > 0 ? { id: { notIn: ja.map((d) => d.origemId) } } : {}),
    },
    orderBy: { createdAt: "asc" },
    take: LOTE_POR_GATILHO,
    select: { id: true, number: true, title: true },
  });
  if (chamados.length === 0) return 0;
  const destino = await destinoDoGatilho(g);
  if (!destino) return 0;
  let abertas = 0;
  for (const c of chamados) {
    const href = endereco("chamado", c.number);
    const ok = await abrirTarefa(g, destino, { tipo: evento.origemTipo, id: c.id }, {
      title: tituloDaTarefaDoChamado(c.number, c.title),
      description: `<p>Aberta pelo gatilho do quadro quando o chamado chegou ao setor.</p><p><a href="${escapar(href)}">Abrir o chamado nº ${c.number}</a></p>`,
    });
    if (ok) abertas++;
  }
  if (abertas > 0) revalidar(g.pipelineId);
  return abertas;
}

// ── 2º grupo (02/12/2026): os vencimentos do Societário ─────────────────────
// Os módulos são os do e-mail diário de vencimentos (avisoDeVencimentoServidor.ts).
const MODULO_DAS_LICENCAS = "societario_licencas";
const MODULO_DAS_CERTIDOES = "societario_certidoes";

type Vencimento = { id: string; documento: string; empresa: string; venceEm: string; caminho: string; tela: string };

/** Abre as tarefas dos vencimentos que entraram na antecedência e ainda não abriram. */
async function abrirVencimentos(g: GatilhoAtivo, codigo: keyof typeof ANTECEDENCIA_DO_VENCIMENTO, candidatos: Vencimento[], hoje: string): Promise<number> {
  const evento = eventoDoGatilho(codigo)!;
  const ligadoEm = saoPauloParts(g.createdAt).dateKey;
  const noPrazo = candidatos.filter((v) => vencimentoDispara(v.venceEm, ANTECEDENCIA_DO_VENCIMENTO[codigo], ligadoEm, hoje));
  if (noPrazo.length === 0) return 0;
  const origens = noPrazo.map((v) => origemDoVencimento(v.id, v.venceEm));
  const ja = new Set(
    (await getPrisma().disparoDoGatilho.findMany({ where: { gatilhoId: g.id, origemTipo: evento.origemTipo, origemId: { in: origens } }, select: { origemId: true } })).map((d) => d.origemId),
  );
  const novos = noPrazo.filter((v) => !ja.has(origemDoVencimento(v.id, v.venceEm))).slice(0, LOTE_POR_GATILHO);
  if (novos.length === 0) return 0;
  const destino = await destinoDoGatilho(g);
  if (!destino) return 0;
  let abertas = 0;
  for (const v of novos) {
    const [ano, mes, dia] = v.venceEm.split("-");
    const ok = await abrirTarefa(g, destino, { tipo: evento.origemTipo, id: origemDoVencimento(v.id, v.venceEm) }, {
      title: tituloDaTarefaDeVencimento(v.documento, v.empresa, v.venceEm),
      description: `<p>Aberta pelo gatilho do quadro: ${escapar(v.documento)} de ${escapar(v.empresa)} vence em ${dia}/${mes}/${ano}.</p><p><a href="${escapar(v.caminho)}">Abrir ${escapar(v.tela)}</a></p>`,
      // O prazo da tarefa é o vencimento, gravado como o "Vencimento" da Nova tarefa.
      dueDate: new Date(`${v.venceEm}T00:00:00Z`),
    });
    if (ok) abertas++;
  }
  if (abertas > 0) revalidar(g.pipelineId);
  return abertas;
}

/** "Licença a 30 dias de vencer": as licenças em vigor de empresas ativas. */
async function dispararLicencas(g: GatilhoAtivo): Promise<number> {
  if (!(await isModuleEnabled(g.tenantId, MODULO_DAS_LICENCAS))) return 0;
  const hoje = saoPauloParts(new Date()).dateKey;
  const ate = new Date(`${addDaysToKey(hoje, ANTECEDENCIA_DO_VENCIMENTO["licenca.vencendo"] + 1)}T23:59:59Z`);
  const licencas = await getPrisma().license.findMany({
    where: { tenantId: g.tenantId, revokedAt: null, expiresAt: { gte: new Date(`${addDaysToKey(hoje, -1)}T00:00:00Z`), lte: ate }, company: { status: "ACTIVE" } },
    select: { id: true, kind: true, expiresAt: true, company: { select: { name: true, displayName: true } } },
  });
  return abrirVencimentos(
    g,
    "licenca.vencendo",
    licencas.map((l) => ({ id: l.id, documento: l.kind, empresa: nomeExibicao(l.company), venceEm: saoPauloParts(l.expiresAt!).dateKey, caminho: "/licencas", tela: "Licenças" })),
    hoje,
  );
}

/**
 * "Certidão a 15 dias de vencer": vale a mais nova de cada empresa e tipo, como
 * na tela de Certidões — a que já foi renovada não abre tarefa.
 */
async function dispararCertidoes(g: GatilhoAtivo): Promise<number> {
  if (!(await isModuleEnabled(g.tenantId, MODULO_DAS_CERTIDOES))) return 0;
  const prisma = getPrisma();
  const hoje = saoPauloParts(new Date()).dateKey;
  const ate = addDaysToKey(hoje, ANTECEDENCIA_DO_VENCIMENTO["certidao.vencendo"]);
  const perto = await prisma.certidao.findMany({
    where: { tenantId: g.tenantId, situacao: { not: "NAO_SAIU" }, validaAte: { gte: hoje, lte: ate }, company: { status: "ACTIVE" } },
    select: { companyId: true },
  });
  if (perto.length === 0) return 0;
  const certidoes = await prisma.certidao.findMany({
    where: { tenantId: g.tenantId, situacao: { not: "NAO_SAIU" }, companyId: { in: [...new Set(perto.map((c) => c.companyId))] } },
    orderBy: { createdAt: "desc" },
    select: { id: true, companyId: true, tipo: true, validaAte: true, company: { select: { name: true, displayName: true } } },
  });
  const vistas = new Set<string>();
  const queValem = certidoes.filter((c) => {
    const chave = `${c.companyId}:${c.tipo}`;
    if (vistas.has(chave)) return false;
    vistas.add(chave);
    return true;
  });
  return abrirVencimentos(
    g,
    "certidao.vencendo",
    queValem.flatMap((c) =>
      c.validaAte
        ? [{ id: c.id, documento: `Certidão ${ROTULO_DA_CERTIDAO[c.tipo as TipoDeCertidao] ?? c.tipo}`, empresa: nomeExibicao(c.company), venceEm: c.validaAte, caminho: "/certidoes", tela: "Certidões" }]
        : [],
    ),
    hoje,
  );
}

// ── Os eventos de registro novo (02/12/2026, 3º grupo em diante) ──────────────
// O mesmo molde do chamado: o que foi criado depois de ligado o gatilho e nos
// últimos 30 dias, uma tarefa por registro. Cada evento diz só como buscar.

type OrigemNova = {
  id: string;
  titulo: string;
  descricao: string;
  prazo?: Date | null;
  prioridade?: number;
  entidade?: { tipo: "COMPANY" | "PERSON"; id: string };
  responsaveis?: string[];
};

async function dispararNovos(g: GatilhoAtivo, codigo: string, buscar: (desde: Date, jaAbertos: string[]) => Promise<OrigemNova[]>): Promise<number> {
  const evento = eventoDoGatilho(codigo)!;
  const desde = new Date(Math.max(g.createdAt.getTime(), Date.now() - JANELA_EM_DIAS * 86_400_000));
  const ja = await getPrisma().disparoDoGatilho.findMany({
    where: { gatilhoId: g.id, origemTipo: evento.origemTipo, createdAt: { gte: new Date(desde.getTime() - 86_400_000) } },
    select: { origemId: true },
  });
  const origens = (await buscar(desde, ja.map((d) => d.origemId))).slice(0, LOTE_POR_GATILHO);
  if (origens.length === 0) return 0;
  const destino = await destinoDoGatilho(g);
  if (!destino) return 0;
  let abertas = 0;
  for (const o of origens) {
    const ok = await abrirTarefa(g, destino, { tipo: evento.origemTipo, id: o.id }, {
      title: o.titulo,
      description: o.descricao,
      dueDate: o.prazo ?? null,
      priority: o.prioridade,
      entidade: o.entidade,
      responsaveis: o.responsaveis,
    });
    if (ok) abertas++;
  }
  if (abertas > 0) revalidar(g.pipelineId);
  return abertas;
}

/** A descrição padrão: de onde veio, o começo do pedido e o link da tela. */
function descricaoDaOrigem(motivo: string, link: { href: string; rotulo: string }, trecho?: string): string {
  return `<p>Aberta pelo gatilho do quadro: ${escapar(motivo)}.</p>${trecho ? `<blockquote>${escapar(trecho)}</blockquote>` : ""}<p><a href="${escapar(link.href)}">${escapar(link.rotulo)}</a></p>`;
}

/**
 * "Solicitação do portal chegou ao setor": as solicitações abertas que o
 * assunto levou ao setor do gatilho. O prazo da tarefa é o prazo de resposta.
 */
async function dispararSolicitacoes(g: GatilhoAtivo): Promise<number> {
  if (!(await isModuleEnabled(g.tenantId, "portal_solicitacoes"))) return 0;
  return dispararNovos(g, "solicitacao.no_setor", async (desde, ja) => {
    const lista = await getPrisma().serviceRequest.findMany({
      where: { tenantId: g.tenantId, sectorCode: g.sectorCode, status: { in: ["ABERTA", "EM_ANDAMENTO", "AGUARDANDO_CLIENTE"] }, createdAt: { gte: desde }, ...(ja.length > 0 ? { id: { notIn: ja } } : {}) },
      orderBy: { createdAt: "asc" },
      take: LOTE_POR_GATILHO,
      select: { id: true, number: true, description: true, responseDue: true, subject: { select: { label: true } }, company: { select: { name: true, displayName: true } } },
    });
    return lista.map((s) => ({
      id: s.id,
      titulo: tituloDaTarefaDaSolicitacao(s.number, s.subject.label, nomeExibicao(s.company)),
      descricao: descricaoDaOrigem("o cliente abriu a solicitação pelo portal", { href: endereco("solicitacao", s.number), rotulo: `Abrir a solicitação nº ${s.number}` }, trechoDoPedido(s.description)),
      prazo: s.responseDue,
    }));
  });
}

/**
 * "Transferência chegou ao setor" (17/12/2026, FUN-1425): as partes que
 * esperam o setor do gatilho. A tarefa leva a empresa (ou a pessoa), a
 * prioridade, o prazo e quem já responde pela parte; a instrução do setor e as
 * tarefas da parte vão na descrição. Finalizar continua sendo na transferência.
 */
async function dispararTransferencias(g: GatilhoAtivo): Promise<number> {
  return dispararNovos(g, "transferencia.no_setor", async (desde, ja) => {
    const prisma = getPrisma();
    const partes = await prisma.handoffSector.findMany({
      where: { tenantId: g.tenantId, sectorCode: g.sectorCode, status: { in: ["NEW", "IN_PROGRESS"] }, createdAt: { gte: desde }, ...(ja.length > 0 ? { id: { notIn: ja } } : {}) },
      orderBy: { createdAt: "asc" },
      take: LOTE_POR_GATILHO,
      select: {
        id: true,
        instruction: true,
        assignees: { select: { userId: true } },
        tasks: { orderBy: { position: "asc" }, select: { title: true } },
        handoff: { select: { number: true, subject: true, description: true, fromSector: true, priority: true, prazo: true, entityType: true, entityId: true } },
      },
    });
    if (partes.length === 0) return [];
    const ids = (tipo: "COMPANY" | "PERSON") => [...new Set(partes.filter((p) => p.handoff.entityType === tipo).map((p) => p.handoff.entityId))];
    const [empresas, pessoas, { labels }] = await Promise.all([
      prisma.company.findMany({ where: { tenantId: g.tenantId, id: { in: ids("COMPANY") } }, select: { id: true, name: true, displayName: true } }),
      prisma.person.findMany({ where: { tenantId: g.tenantId, id: { in: ids("PERSON") } }, select: { id: true, name: true } }),
      getSectorMaps(g.tenantId),
    ]);
    const nomes = new Map([...empresas.map((e) => [e.id, nomeExibicao(e)] as const), ...pessoas.map((p) => [p.id, p.name] as const)]);
    return partes.map(({ id, instruction, assignees, tasks, handoff: h }) => ({
      id,
      titulo: tituloDaTarefaDaTransferencia(h.number, tituloDaTransferencia(h), nomes.get(h.entityId) ?? null),
      descricao:
        descricaoDaOrigem(
          `transferência pedida pelo setor ${sectorLabel(labels, h.fromSector)}`,
          { href: endereco("transferencia", h.number), rotulo: `Abrir a transferência nº ${h.number}` },
          trechoDoPedido(instruction || h.description || "") || undefined,
        ) + (tasks.length > 0 ? `<ul>${tasks.map((t) => `<li>${escapar(t.title)}</li>`).join("")}</ul>` : ""),
      prazo: h.prazo,
      prioridade: PRIORIDADE_DA_TRANSFERENCIA[h.priority],
      // A empresa ou pessoa excluída não vira vínculo do cartão.
      entidade: nomes.has(h.entityId) ? { tipo: h.entityType, id: h.entityId } : undefined,
      responsaveis: assignees.map((a) => a.userId),
    }));
  });
}

// ── 4º grupo (02/12/2026): o DP ──────────────────────────────────────────────
// A pessoa e a empresa onde ela está. O motivo do afastamento (dado médico) não
// vai para a tarefa: fica no eSocial do DP, com a permissão dele.
//
// Desde 07/12/2026 (MIG-1173, etapa 2 do DP único) os gatilhos leem o DP que
// calcula a folha: a rescisão gravada (`Dp2Rescisao`), as férias gravadas
// (`Dp2Ferias`) e o afastamento gerado no eSocial (S-2230), e não mais o DP
// atual — uma fonte só, para a mesma rescisão não abrir duas tarefas. As
// chaves dos gatilhos ("dp.rescisao", "dp.ferias", "dp.afastamento") ficaram.
const PESSOA = { select: { name: true, currentCompany: { select: { name: true, displayName: true } } } } as const;
const empresaDa = (p: { currentCompany: { name: string; displayName: string | null } | null }) => (p.currentCompany ? nomeExibicao(p.currentCompany) : null);

/** "Rescisão registrada": a rescisão gravada no DP; o prazo é a data do desligamento. */
async function dispararRescisoes(g: GatilhoAtivo): Promise<number> {
  if (!(await isModuleEnabled(g.tenantId, "dp2_rescisoes"))) return 0;
  return dispararNovos(g, "dp.rescisao", async (desde, ja) => {
    const lista = await getPrisma().dp2Rescisao.findMany({
      where: { tenantId: g.tenantId, createdAt: { gte: desde }, ...(ja.length > 0 ? { id: { notIn: ja } } : {}) },
      orderBy: { createdAt: "asc" },
      take: LOTE_POR_GATILHO,
      select: { id: true, companyId: true, personId: true, motivo: true, desligamento: true, person: PESSOA },
    });
    return lista.map((r) => ({
      id: r.id,
      titulo: tituloDaTarefaDaPessoa("Rescisão", r.person.name, empresaDa(r.person)),
      descricao: descricaoDaOrigem(
        `a rescisão (${(MOTIVO_LABEL[r.motivo as MotivoCanonico] ?? r.motivo).toLowerCase()}) de ${r.person.name} foi gravada, com desligamento em ${formatCalendarDate(r.desligamento)}`,
        { href: enderecoNoDp("rescisao", { personId: r.personId, companyId: r.companyId }), rotulo: "Abrir Rescisões" }
      ),
      prazo: r.desligamento,
    }));
  });
}

/** "Férias registradas": as férias gravadas no DP; o prazo é o início do gozo. */
async function dispararFerias(g: GatilhoAtivo): Promise<number> {
  if (!(await isModuleEnabled(g.tenantId, "dp2_ferias"))) return 0;
  return dispararNovos(g, "dp.ferias", async (desde, ja) => {
    const lista = await getPrisma().dp2Ferias.findMany({
      where: { tenantId: g.tenantId, createdAt: { gte: desde }, ...(ja.length > 0 ? { id: { notIn: ja } } : {}) },
      orderBy: { createdAt: "asc" },
      take: LOTE_POR_GATILHO,
      select: { id: true, companyId: true, personId: true, inicioGozo: true, diasGozo: true, person: PESSOA },
    });
    return lista.map((f) => {
      const periodo = ` de ${formatCalendarDate(f.inicioGozo)} a ${fimDoGozo(f.inicioGozo, f.diasGozo).split("-").reverse().join("/")}`;
      return {
        id: f.id,
        titulo: tituloDaTarefaDaPessoa("Férias", f.person.name, empresaDa(f.person)),
        descricao: descricaoDaOrigem(`as férias de ${f.person.name}${periodo} foram gravadas`, {
          href: enderecoNoDp("ferias", { personId: f.personId, companyId: f.companyId }),
          rotulo: "Abrir Férias",
        }),
        prazo: f.inicioGozo,
      };
    });
  });
}

/** "Afastamento lançado": o S-2230 gerado no eSocial do DP (o recusado fica de fora), sem o motivo. */
async function dispararAfastamentos(g: GatilhoAtivo): Promise<number> {
  if (!(await isModuleEnabled(g.tenantId, "dp2_esocial"))) return 0;
  return dispararNovos(g, "dp.afastamento", async (desde, ja) => {
    const lista = await getPrisma().dp2EventoEsocial.findMany({
      where: {
        tenantId: g.tenantId,
        tipo: "S-2230",
        situacao: { notIn: ["REJEITADO", "EXCLUIDO", "TESTE"] },
        personId: { not: null },
        createdAt: { gte: desde },
        ...(ja.length > 0 ? { id: { notIn: ja } } : {}),
      },
      orderBy: { createdAt: "asc" },
      take: LOTE_POR_GATILHO,
      select: { id: true, companyId: true, xml: true, person: PESSOA },
    });
    return lista.map((a) => {
      const inicio = /<dtIniAfast>(\d{4}-\d{2}-\d{2})<\/dtIniAfast>/.exec(a.xml)?.[1] ?? null;
      const nome = a.person?.name ?? "colaborador";
      return {
        id: a.id,
        titulo: tituloDaTarefaDaPessoa("Afastamento", nome, a.person ? empresaDa(a.person) : null),
        descricao: descricaoDaOrigem(`afastamento de ${nome} lançado${inicio ? `, a partir de ${inicio.split("-").reverse().join("/")}` : ""}`, {
          href: `/dp/esocial?empresa=${a.companyId}`,
          rotulo: "Abrir o eSocial do DP",
        }),
      };
    });
  });
}

// ── 5º grupo (02/12/2026): o Recrutamento ────────────────────────────────────

/** "Vaga aberta": as vagas abertas ou em andamento, criadas depois de ligado o gatilho. */
async function dispararVagas(g: GatilhoAtivo): Promise<number> {
  if (!(await isModuleEnabled(g.tenantId, "recrutamento_vagas"))) return 0;
  return dispararNovos(g, "recrutamento.vaga", async (desde, ja) => {
    const lista = await getPrisma().vaga.findMany({
      where: { tenantId: g.tenantId, status: { in: ["ABERTA", "EM_ANDAMENTO"] }, createdAt: { gte: desde }, ...(ja.length > 0 ? { id: { notIn: ja } } : {}) },
      orderBy: { createdAt: "asc" },
      take: LOTE_POR_GATILHO,
      select: { id: true, title: true, company: { select: { name: true, displayName: true } } },
    });
    return lista.map((v) => ({
      id: v.id,
      titulo: tituloDaTarefaDaPessoa("Vaga", v.title, nomeExibicao(v.company)),
      descricao: descricaoDaOrigem(`a vaga ${v.title} foi aberta`, { href: `/vagas/${v.id}`, rotulo: "Abrir a vaga" }),
    }));
  });
}

/** "Candidatura nova numa vaga": cada candidatura em andamento, com a pessoa, a vaga e a origem. */
async function dispararCandidaturas(g: GatilhoAtivo): Promise<number> {
  if (!(await isModuleEnabled(g.tenantId, "recrutamento_vagas"))) return 0;
  return dispararNovos(g, "recrutamento.candidatura", async (desde, ja) => {
    const lista = await getPrisma().candidatura.findMany({
      where: { tenantId: g.tenantId, status: "EM_ANDAMENTO", createdAt: { gte: desde }, ...(ja.length > 0 ? { id: { notIn: ja } } : {}) },
      orderBy: { createdAt: "asc" },
      take: LOTE_POR_GATILHO,
      select: { id: true, origin: true, person: { select: { name: true } }, vaga: { select: { id: true, title: true } } },
    });
    return lista.map((c) => {
      const origem = rotuloDaOrigem(c.origin);
      return {
        id: c.id,
        titulo: tituloDaTarefaDaPessoa("Candidatura", c.person.name, c.vaga.title),
        descricao: descricaoDaOrigem(`${c.person.name} se candidatou à vaga ${c.vaga.title}${origem ? ` (${origem})` : ""}`, { href: `/vagas/${c.vaga.id}`, rotulo: "Abrir a vaga" }),
      };
    });
  });
}

// ── 6º grupo (02/12/2026): o Fiscal ──────────────────────────────────────────

/**
 * "SPED parou e precisa de alguém": a geração do SPED que o agente devolveu com
 * aviso, depois de ligado o gatilho (pela última mudança da tarefa do robô). O
 * aviso do agente vai na descrição.
 */
async function dispararSpedParado(g: GatilhoAtivo): Promise<number> {
  return dispararNovos(g, "fiscal.sped_precisa_de_gente", async (desde, ja) => {
    const prisma = getPrisma();
    const tarefas = await prisma.robotTask.findMany({
      where: { tenantId: g.tenantId, kind: "gerar_sped", status: "PRECISA_DE_GENTE", updatedAt: { gte: desde }, ...(ja.length > 0 ? { id: { notIn: ja } } : {}) },
      orderBy: { updatedAt: "asc" },
      take: LOTE_POR_GATILHO,
      select: { id: true, companyId: true, reason: true },
    });
    if (tarefas.length === 0) return [];
    const [geracoes, empresas] = await Promise.all([
      prisma.spedFiscalGeneration.findMany({ where: { tenantId: g.tenantId, robotTaskId: { in: tarefas.map((t) => t.id) } }, select: { robotTaskId: true, competence: true, obligation: true } }),
      prisma.company.findMany({ where: { tenantId: g.tenantId, id: { in: tarefas.flatMap((t) => (t.companyId ? [t.companyId] : [])) } }, select: { id: true, name: true, displayName: true } }),
    ]);
    const geracaoDa = new Map(geracoes.map((x) => [x.robotTaskId, x]));
    const empresaDe = new Map(empresas.map((e) => [e.id, nomeExibicao(e)]));
    return tarefas.map((t) => {
      const geracao = geracaoDa.get(t.id);
      const sped = rotuloDoSped(geracao?.obligation);
      const oQue = geracao ? `${sped} ${competenciaLegivel(geracao.competence)}` : sped;
      return {
        id: t.id,
        titulo: tituloDaTarefaDaPessoa(`${oQue} parou`, (t.companyId && empresaDe.get(t.companyId)) || "empresa não encontrada", null),
        descricao: descricaoDaOrigem(`a geração do ${oQue} parou e precisa de alguém`, { href: "/sped-fiscal", rotulo: "Abrir o SPED Fiscal" }, t.reason ?? undefined),
      };
    });
  });
}

// ── 7º grupo (02/12/2026): a pendência que o cliente respondeu ───────────────

/**
 * "Cliente respondeu a pendência": a pendência do setor do gatilho (a sem setor
 * é do BPO, como na tela) que o cliente respondeu pelo portal depois de ligado
 * o gatilho. Uma tarefa por pendência, na primeira resposta; as seguintes ficam
 * na conversa da pendência.
 */
async function dispararPendenciasRespondidas(g: GatilhoAtivo): Promise<number> {
  if (!(await isModuleEnabled(g.tenantId, "bpo_pendencias"))) return 0;
  return dispararNovos(g, "pendencia.respondida", async (desde, ja) => {
    const doSetor = g.sectorCode === "bpo" ? { OR: [{ sectorCode: "bpo" }, { sectorCode: null }] } : { sectorCode: g.sectorCode };
    const lista = await getPrisma().clientRequest.findMany({
      where: {
        tenantId: g.tenantId,
        ...doSetor,
        status: { in: ["ABERTA", "RESPONDIDA"] },
        messages: { some: { authorPortalUserId: { not: null }, createdAt: { gte: desde } } },
        ...(ja.length > 0 ? { id: { notIn: ja } } : {}),
      },
      orderBy: { updatedAt: "asc" },
      take: LOTE_POR_GATILHO,
      select: { id: true, number: true, title: true, dueDate: true, company: { select: { name: true, displayName: true } } },
    });
    return lista.map((p) => ({
      id: p.id,
      titulo: tituloDaTarefaDaPessoa(`Pendência nº ${p.number} respondida`, p.title, nomeExibicao(p.company)),
      descricao: descricaoDaOrigem(`o cliente respondeu a pendência “${p.title}”`, { href: endereco("pendencia", p.number), rotulo: `Abrir a pendência nº ${p.number}` }),
      prazo: p.dueDate,
    }));
  });
}

// ── 8º grupo (02/12/2026): o BPO ─────────────────────────────────────────────

/**
 * "Contas a pagar a 3 dias de vencer": as contas em aberto, juntas por empresa
 * e dia de vencimento — uma tarefa "Pagar 4 contas — Empresa (vencem 05/12)",
 * com a lista na descrição. A origem é a empresa com o dia: a conta lançada
 * depois que a tarefa do dia abriu entra na lista de Contas a pagar, não numa
 * tarefa nova. Como nos vencimentos do Societário, só o dia que entrar na
 * antecedência depois de ligado o gatilho.
 */
async function dispararContasAVencer(g: GatilhoAtivo): Promise<number> {
  if (!(await isModuleEnabled(g.tenantId, "bpo_contas_pagar"))) return 0;
  const prisma = getPrisma();
  const evento = eventoDoGatilho("bpo.contas_a_vencer")!;
  const hoje = saoPauloParts(new Date()).dateKey;
  const ligadoEm = saoPauloParts(g.createdAt).dateKey;
  // O vencimento da conta é data de calendário (meia-noite UTC).
  const contas = await prisma.financeEntry.findMany({
    where: {
      tenantId: g.tenantId,
      kind: "PAGAR",
      status: { notIn: ["PAGO", "CANCELADO"] },
      paidAt: null,
      dueDate: { gte: new Date(`${hoje}T00:00:00Z`), lte: new Date(`${addDaysToKey(hoje, ANTECEDENCIA_DAS_CONTAS)}T23:59:59Z`) },
    },
    orderBy: [{ dueDate: "asc" }, { amount: "desc" }],
    take: 2000,
    select: { companyId: true, dueDate: true, amount: true, description: true, counterparty: { select: { name: true } }, company: { select: { name: true, displayName: true } } },
  });
  const grupos = new Map<string, { companyId: string; empresa: string; venceEm: string; contas: typeof contas }>();
  for (const c of contas) {
    const venceEm = c.dueDate.toISOString().slice(0, 10);
    if (!vencimentoDispara(venceEm, ANTECEDENCIA_DAS_CONTAS, ligadoEm, hoje)) continue;
    const chave = origemDoVencimento(c.companyId, venceEm);
    const grupo = grupos.get(chave) ?? { companyId: c.companyId, empresa: nomeExibicao(c.company), venceEm, contas: [] };
    grupo.contas.push(c);
    grupos.set(chave, grupo);
  }
  if (grupos.size === 0) return 0;
  const ja = new Set(
    (await prisma.disparoDoGatilho.findMany({ where: { gatilhoId: g.id, origemTipo: evento.origemTipo, origemId: { in: [...grupos.keys()] } }, select: { origemId: true } })).map((d) => d.origemId),
  );
  const novos = [...grupos.entries()].filter(([chave]) => !ja.has(chave)).slice(0, LOTE_POR_GATILHO);
  if (novos.length === 0) return 0;
  const destino = await destinoDoGatilho(g);
  if (!destino) return 0;
  let abertas = 0;
  for (const [chave, grupo] of novos) {
    const total = grupo.contas.reduce((soma, c) => soma + Number(c.amount), 0);
    const itens = grupo.contas
      .slice(0, 30)
      .map((c) => `<li>${escapar(c.counterparty.name)}${c.description ? ` — ${escapar(c.description)}` : ""}: ${escapar(formatarReais(Number(c.amount)))}</li>`)
      .join("");
    const resto = grupo.contas.length > 30 ? `<p>E mais ${grupo.contas.length - 30} na tela de Contas a pagar.</p>` : "";
    const ok = await abrirTarefa(g, destino, { tipo: evento.origemTipo, id: chave }, {
      title: tituloDasContasDoDia(grupo.contas.length, grupo.empresa, grupo.venceEm),
      description: `<p>Aberta pelo gatilho do quadro: contas de ${escapar(grupo.empresa)} a vencer, ${escapar(formatarReais(total))} no total.</p><ul>${itens}</ul>${resto}<p><a href="/pagar">Abrir Contas a pagar</a></p>`,
      dueDate: new Date(`${grupo.venceEm}T00:00:00Z`),
    });
    if (ok) abertas++;
  }
  if (abertas > 0) revalidar(g.pipelineId);
  return abertas;
}

/** "Pagamento mandado para aprovação": cada envio da conta ao cliente para aprovar. */
async function dispararAprovacoesPedidas(g: GatilhoAtivo): Promise<number> {
  if (!(await isModuleEnabled(g.tenantId, "bpo_aprovacoes"))) return 0;
  return dispararNovos(g, "bpo.aprovacao_pedida", async (desde, ja) => {
    const lista = await getPrisma().financeApprovalEvent.findMany({
      where: { decision: "ENVIADO", createdAt: { gte: desde }, entry: { tenantId: g.tenantId }, ...(ja.length > 0 ? { id: { notIn: ja } } : {}) },
      orderBy: { createdAt: "asc" },
      take: LOTE_POR_GATILHO,
      select: {
        id: true,
        entry: { select: { amount: true, dueDate: true, description: true, counterparty: { select: { name: true } }, company: { select: { name: true, displayName: true } } } },
      },
    });
    return lista.map((e) => {
      const valor = formatarReais(Number(e.entry.amount));
      return {
        id: e.id,
        titulo: tituloDaTarefaDaPessoa(`Aprovação de ${valor}`, e.entry.counterparty.name, nomeExibicao(e.entry.company)),
        descricao: descricaoDaOrigem(`o pagamento de ${valor} a ${e.entry.counterparty.name} foi mandado para a aprovação do cliente`, { href: "/aprovacoes", rotulo: "Abrir Aprovações" }, e.entry.description ?? undefined),
        prazo: e.entry.dueDate,
      };
    });
  });
}

// ── 9º grupo (02/12/2026): o Comercial ───────────────────────────────────────

/** "Lead novo": o lead que entrou como novo depois de ligado o gatilho, com a origem. */
async function dispararLeads(g: GatilhoAtivo): Promise<number> {
  if (!(await isModuleEnabled(g.tenantId, "comercial_leads"))) return 0;
  return dispararNovos(g, "comercial.lead", async (desde, ja) => {
    const lista = await getPrisma().lead.findMany({
      where: { tenantId: g.tenantId, status: "NOVO", createdAt: { gte: desde }, ...(ja.length > 0 ? { id: { notIn: ja } } : {}) },
      orderBy: { createdAt: "asc" },
      take: LOTE_POR_GATILHO,
      select: { id: true, name: true, companyName: true, source: true },
    });
    return lista.map((l) => ({
      id: l.id,
      titulo: tituloDaTarefaDaPessoa("Lead", l.name, l.companyName),
      descricao: descricaoDaOrigem(`o lead ${l.name} entrou (${origemDoLead(l.source)})`, { href: `/leads/${l.id}`, rotulo: "Abrir o lead" }),
    }));
  });
}

// ── 10º grupo (15/12/2026, FUN-1335): as regras das pastas dos Arquivos ───────

/**
 * "Arquivo precisa de revisão": o lote em que a regra da pasta deixou arquivo
 * para revisão, nas regras que pedem cartão neste setor. Um cartão por lote,
 * quando o lote inteiro já passou pela fila; o motivo de cada arquivo vai na
 * descrição.
 */
async function dispararRevisaoDosArquivos(g: GatilhoAtivo): Promise<number> {
  return dispararNovos(g, "arquivos.precisa_de_revisao", async (desde, ja) => {
    const prisma = getPrisma();
    const revisoes = await prisma.driveRuleRun.findMany({
      where: {
        tenantId: g.tenantId,
        situacao: "REVISAO",
        updatedAt: { gte: desde },
        regra: { abrirCartao: true, setorDoCartao: g.sectorCode },
        ...(ja.length > 0 ? { loteId: { notIn: ja } } : {}),
      },
      orderBy: { updatedAt: "asc" },
      take: LOTE_POR_GATILHO * 10,
      select: {
        loteId: true,
        nomeAntes: true,
        motivo: true,
        regra: { select: { folderId: true, folder: { select: { name: true, company: { select: { name: true, displayName: true } } } } } },
      },
    });
    if (revisoes.length === 0) return [];
    const lotes = [...new Set(revisoes.map((r) => r.loteId))];
    // O lote que ainda tem arquivo na fila espera a próxima passada: um cartão só, com o lote inteiro.
    const naFila = await prisma.driveRuleRun.findMany({
      where: { tenantId: g.tenantId, loteId: { in: lotes }, situacao: { in: ["PENDENTE", "PROCESSANDO"] } },
      select: { loteId: true },
      distinct: ["loteId"],
    });
    const esperando = new Set(naFila.map((n) => n.loteId));
    return lotes
      .filter((l) => !esperando.has(l))
      .slice(0, LOTE_POR_GATILHO)
      .map((loteId) => {
        const doLote = revisoes.filter((r) => r.loteId === loteId);
        const primeira = doLote[0].regra;
        const empresa = primeira.folder.company ? nomeExibicao(primeira.folder.company) : null;
        const itens = doLote.map((r) => `<li><strong>${escapar(r.nomeAntes)}</strong>: ${escapar(r.motivo ?? "sem motivo")}</li>`).join("");
        return {
          id: loteId,
          titulo: tituloDoCartaoDaRegra(doLote.length, primeira.folder.name, empresa),
          descricao:
            descricaoDaOrigem("a regra da pasta deixou arquivos para revisão", { href: `/arquivos/pasta/${primeira.folderId}`, rotulo: "Abrir a pasta" }) +
            `<ul>${itens}</ul>`,
        };
      });
  });
}

const DISPARADORES: Record<string, (g: GatilhoAtivo) => Promise<number>> = {
  "arquivos.precisa_de_revisao": dispararRevisaoDosArquivos,
  "comercial.lead": dispararLeads,
  "bpo.contas_a_vencer": dispararContasAVencer,
  "bpo.aprovacao_pedida": dispararAprovacoesPedidas,
  "pendencia.respondida": dispararPendenciasRespondidas,
  "fiscal.sped_precisa_de_gente": dispararSpedParado,
  "recrutamento.vaga": dispararVagas,
  "recrutamento.candidatura": dispararCandidaturas,
  "dp.rescisao": dispararRescisoes,
  "dp.ferias": dispararFerias,
  "dp.afastamento": dispararAfastamentos,
  "solicitacao.no_setor": dispararSolicitacoes,
  "chamado.no_setor": dispararChamados,
  "transferencia.no_setor": dispararTransferencias,
  "licenca.vencendo": dispararLicencas,
  "certidao.vencendo": dispararCertidoes,
  [EVENTO_POR_DATA]: dispararPorData,
};

// ── Gatilho por data (06/12/2026, MEL-1137) ────────────────────────────────
// Os feriados do escritório, lidos uma vez por escritório numa passada.
const feriadosDaPassada = new Map<string, { em: number; datas: Promise<Set<string>> }>();

function feriadosParaOMotor(tenantId: string): Promise<Set<string>> {
  const guardado = feriadosDaPassada.get(tenantId);
  // O agendador passa a cada 15 min: dez minutos de lembrança bastam.
  if (guardado && Date.now() - guardado.em < 10 * 60_000) return guardado.datas;
  const datas = feriadosDoEscritorio(tenantId).then((m) => new Set(m.keys()));
  feriadosDaPassada.set(tenantId, { em: Date.now(), datas });
  return datas;
}

/**
 * "Numa data": abre a tarefa da ocorrência que chegou (hoje, ou a que o
 * agendador perdeu) e ainda não abriu, com a data como prazo. O modelo de
 * tarefa, quando há, entra com a descrição, a prioridade e as etiquetas do
 * setor.
 */
async function dispararPorData(g: GatilhoAtivo): Promise<number> {
  const regra = lerRegraDaData(g.regraDaData);
  if (!regra.ok || !g.tituloDaTarefa?.trim()) return 0;
  const prisma = getPrisma();
  const hoje = saoPauloParts(new Date()).dateKey;
  const ocorrencia = ocorrenciaDevida(regra.dados, hoje, saoPauloParts(g.createdAt).dateKey, await feriadosParaOMotor(g.tenantId));
  if (!ocorrencia) return 0;
  const ja = await prisma.disparoDoGatilho.findFirst({ where: { gatilhoId: g.id, origemTipo: ORIGEM_DA_DATA, origemId: ocorrencia }, select: { id: true } });
  if (ja) return 0;
  const destino = await destinoDoGatilho(g);
  if (!destino) return 0;

  const modelo = g.modeloId
    ? await prisma.modeloDeTarefa.findFirst({ where: { id: g.modeloId, tenantId: g.tenantId, sectorCode: g.sectorCode }, select: { dados: true } })
    : null;
  const dados = modelo ? lerDadosDoModelo(modelo.dados) : null;
  // As etiquetas do modelo que ainda são do setor.
  const tagIds =
    dados && dados.etiquetas.length > 0
      ? (await prisma.tag.findMany({ where: { tenantId: g.tenantId, sectorCode: g.sectorCode, id: { in: dados.etiquetas } }, select: { id: true } })).map((t) => t.id)
      : [];
  const [ano, mes, dia] = ocorrencia.split("-");
  const descricaoDoModelo = dados?.descricao ? sanitizeDocumentHtml(dados.descricao) : "";
  const ok = await abrirTarefa(g, destino, { tipo: ORIGEM_DA_DATA, id: ocorrencia }, {
    title: tituloDaOcorrencia(g.tituloDaTarefa, ocorrencia),
    description: `${descricaoDoModelo}<p>Aberta pelo gatilho do quadro, na data de ${dia}/${mes}/${ano}.</p>`,
    dueDate: new Date(`${ocorrencia}T00:00:00Z`),
    priority: dados?.prioridade ?? 0,
    tagIds,
  });
  if (ok) revalidar(g.pipelineId);
  return ok ? 1 : 0;
}

/**
 * Roda os gatilhos ligados — de um escritório e de um evento, quando quem chama
 * sabe o que mudou (o chamado), ou todos (o agendador). Um gatilho que falha
 * não para os outros.
 */
export async function rodarGatilhosDosQuadros(filtro: { tenantId?: string; evento?: string } = {}): Promise<{ gatilhos: number; abertas: number }> {
  const prisma = getPrisma();
  const ativos = await prisma.gatilhoDoQuadro.findMany({
    where: { ativo: true, ...(filtro.tenantId ? { tenantId: filtro.tenantId } : {}), ...(filtro.evento ? { evento: filtro.evento } : {}) },
    select: {
      id: true,
      tenantId: true,
      sectorCode: true,
      pipelineId: true,
      evento: true,
      stageId: true,
      responsavelId: true,
      createdAt: true,
      regraDaData: true,
      tituloDaTarefa: true,
      modeloId: true,
    },
  });
  let abertas = 0;
  for (const g of ativos) {
    const disparar = DISPARADORES[g.evento];
    if (!disparar) continue;
    try {
      abertas += await disparar(g);
    } catch (err) {
      console.error(`[gatilhos] o gatilho ${g.id} (${g.evento}) falhou`, err);
    }
  }
  return { gatilhos: ativos.length, abertas };
}
