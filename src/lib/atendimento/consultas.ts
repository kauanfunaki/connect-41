// O que as telas do Atendimento leem: a lista, as contagens e a conversa aberta.
//
// A lista vem para o navegador (as abertas inteiras e as encerradas aos
// poucos, desde 18/12/2026) e é recortada lá, como no WhatsApp do Recrutamento: trocar de
// aba ou de conversa não vai ao servidor, e o layout não remonta.

import { getPrisma } from "@/lib/prisma";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { canManageSector } from "@/lib/auth/papeis";
import type { Prisma } from "@/generated/prisma/client";
import { nomeExibicao } from "@/lib/companyName";
import type { Contexto } from "./contexto";
import {
  ehDaTriagem,
  podeAgirNoCiclo,
  podeAssumir,
  podeDecidirPedido,
  podeEncaminharDireto,
  podePedirEncaminhamento,
  podeDecidirPedidoDeAssumir,
  podeResponder,
  podeTirarDaConversa,
  podeVerCiclo,
  setoresDaPessoa,
  veTudo,
} from "./acesso";
import { desfechosDoEscritorio, lerConfiguracao, mensagensPadraoPara, nomesDosContatos, setoresQueAtendem, telefoneLegivel } from "./dados";
import { abreNaTela } from "./midia";
import { DIAS_DAS_ENCERRADAS, variaveisDoModelo, previa, recortesDe, type CartaoParaRecorte, type Recorte, type Situacao } from "./regras";
import { conexaoPeloId, podeEnviarNaConversa } from "./transporte";
import { anterioresAo, paginaDeMensagens, type CursorDeMensagem } from "@/lib/whatsapp/conversas";

/** Teto de segurança das conversas abertas (a fila de trabalho). Passando dele, a lista avisa. */
const LIMITE_DAS_ABERTAS = 1000;
/** Encerradas por leva no "Carregar mais". */
export const ENCERRADAS_POR_VEZ = 50;
/** Mensagens da conversa aberta por leva no "Carregar mensagens anteriores". */
export const MENSAGENS_DO_ATENDIMENTO_POR_VEZ = 100;

/** Os setores em que a pessoa atende, e os que ela gere. */
async function escopo(c: Contexto) {
  const config = await lerConfiguracao(c.ctx.tenantId);
  const maps = await getSectorMaps(c.ctx.tenantId);
  const ativos = maps.options.map((o) => o.value);
  const atendem = setoresQueAtendem(config.setores, ativos, c.cfg.triagem);
  const meus = setoresDaPessoa(c.ctx, c.cfg, atendem);
  const geridos = meus.filter((s) => canManageSector(c.ctx, s));
  return { config, maps, atendem, meus, geridos, triagem: ehDaTriagem(c.ctx, c.cfg), veTudo: veTudo(c.ctx, c.cfg) };
}

/** Tudo o que a pessoa pode ver na lista, numa consulta só (a união dos recortes dela). */
function filtroDaPessoa(c: Contexto, e: Awaited<ReturnType<typeof escopo>>): Prisma.AtendimentoCicloWhereInput {
  const tenantId = c.ctx.tenantId;
  const desde = new Date(Date.now() - DIAS_DAS_ENCERRADAS * 24 * 60 * 60 * 1000);
  const recentes: Prisma.AtendimentoCicloWhereInput = { OR: [{ situacao: { not: "ENCERRADO" } }, { encerradoEm: { gte: desde } }] };
  if (e.triagem || e.veTudo) return { tenantId, ...recentes };
  return {
    tenantId,
    AND: [
      recentes,
      { OR: [{ assignedToId: c.ctx.userId }, { transferidaParaId: c.ctx.userId }, ...(e.meus.length ? [{ sectorCode: { in: e.meus } }] : [])] },
    ],
  };
}

export type CartaoDaLista = CartaoParaRecorte & {
  cicloId: string;
  titulo: string;
  subtitulo: string | null;
  tipoContato: "DESCONHECIDO" | "CLIENTE" | "NOVO";
  setor: { code: string; label: string; cor: string } | null;
  responsavel: string | null;
  quando: string | null;
  previa: string;
  esperandoResposta: boolean;
  /** Transferida para quem está vendo, esperando que assuma: o cartão fica em destaque. */
  transferidaParaMim: boolean;
  /** O nome de quem recebeu a transferência e ainda não assumiu. */
  transferidaPara: string | null;
  /** Mensagens do cliente desde a última resposta da equipe (o número da bolinha). */
  semResposta: number;
};

export type ListaDoAtendimento = {
  cartoes: CartaoDaLista[];
  /** As abertas passaram do teto de segurança: a lista mostra as mais recentes e avisa. */
  abertasCortadas: boolean;
  /** As encerradas dos últimos dias: quantas são e de onde continuar o "Carregar mais". */
  encerradas: { total: number; proximo: CursorDasEncerradas | null };
  recortes: Recorte[];
  meus: string[];
  geridos: string[];
  userId: string;
  ehTriagem: boolean;
  /** Escolhida nas configurações para ver todos os atendimentos. */
  veTudo: boolean;
  triagem: { code: string; label: string; cor: string };
};

// ── A lista (18/12/2026, MEL-1480) ───────────────────────────────────────────
//
// Lia os 300 ciclos mais recentes (abertos e encerrados juntos), sem aviso de
// corte: as abas e a busca recortavam só esses 300. Agora as abertas — a fila
// de trabalho, todas as abas menos "Encerradas" — vêm todas (com um teto de
// segurança que avisa), e as encerradas vêm de 50 em 50, por cursor, com o
// "Carregar mais" e o total no pé da lista.

const SELECAO_DO_CICLO = {
  id: true,
  situacao: true,
  sectorCode: true,
  assignedToId: true,
  transferidaParaId: true,
  conversa: {
    select: {
      id: true,
      lastMessageAt: true,
      contato: { select: { waPhone: true, nomeNoWhatsapp: true, nome: true, companyId: true, personId: true, tipo: true } },
    },
  },
} satisfies Prisma.AtendimentoCicloSelect;

type CicloDaLista = Prisma.AtendimentoCicloGetPayload<{ select: typeof SELECAO_DO_CICLO }>;

/** Onde a página de encerradas carregada termina: a encerrada mais antiga dela (data em ISO, para atravessar a action). */
export type CursorDasEncerradas = { em: string; id: string };

async function lerEncerradas(
  filtro: Prisma.AtendimentoCicloWhereInput,
  cursor: { em: Date; id: string } | null
): Promise<{ ciclos: CicloDaLista[]; proximo: CursorDasEncerradas | null }> {
  const linhas = await getPrisma().atendimentoCiclo.findMany({
    where: {
      AND: [
        filtro,
        { situacao: "ENCERRADO" },
        ...(cursor ? [{ OR: [{ encerradoEm: { lt: cursor.em } }, { encerradoEm: cursor.em, id: { lt: cursor.id } }] }] : []),
      ],
    },
    orderBy: [{ encerradoEm: "desc" }, { id: "desc" }],
    take: ENCERRADAS_POR_VEZ + 1,
    select: { ...SELECAO_DO_CICLO, encerradoEm: true },
  });
  const ciclos = linhas.slice(0, ENCERRADAS_POR_VEZ);
  const ultima = ciclos.at(-1);
  const proximo = linhas.length > ENCERRADAS_POR_VEZ && ultima?.encerradoEm ? { em: ultima.encerradoEm.toISOString(), id: ultima.id } : null;
  return { ciclos, proximo };
}

/**
 * Os cartões de uma leva de ciclos. A prévia é a última mensagem não interna
 * de cada conversa: o maior instante por conversa (groupBy no índice
 * [conversaId, createdAt]) e as linhas desses instantes — o `distinct` do
 * Prisma lia todas as mensagens das conversas e deduplicava em memória.
 */
async function cartoesDosCiclos(c: Contexto, e: Awaited<ReturnType<typeof escopo>>, ciclos: CicloDaLista[]): Promise<CartaoDaLista[]> {
  if (ciclos.length === 0) return [];
  const prisma = getPrisma();
  const conversaIds = [...new Set(ciclos.map((x) => x.conversa.id))];
  const [maximos, pendentes, responsaveis, nomeDe] = await Promise.all([
    prisma.atendimentoMensagem.groupBy({
      by: ["conversaId"],
      where: { conversaId: { in: conversaIds }, interna: false },
      _max: { createdAt: true },
    }),
    // O pedido pendente por consulta própria: o `take` aninhado lia todos.
    prisma.atendimentoPedido.findMany({
      where: { tenantId: c.ctx.tenantId, cicloId: { in: ciclos.map((x) => x.id) }, status: "PENDENTE" },
      select: { cicloId: true },
    }),
    prisma.user.findMany({
      where: { tenantId: c.ctx.tenantId, id: { in: [...new Set(ciclos.flatMap((x) => [x.assignedToId, x.transferidaParaId]).filter((x): x is string => !!x))] } },
      select: { id: true, name: true },
    }),
    nomesDosContatos(c.ctx.tenantId, ciclos.map((x) => x.conversa.contato)),
  ]);
  const pares = maximos.flatMap((m) => (m._max.createdAt ? [{ conversaId: m.conversaId, createdAt: m._max.createdAt }] : []));
  const ultimas = pares.length
    ? await prisma.atendimentoMensagem.findMany({
        where: { interna: false, OR: pares },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { conversaId: true, body: true, direcao: true },
      })
    : [];
  const ultimaPor = new Map<string, (typeof ultimas)[number]>();
  for (const m of ultimas) if (!ultimaPor.has(m.conversaId)) ultimaPor.set(m.conversaId, m);
  const semRespostaPor = await contarSemResposta([...ultimaPor.values()].filter((m) => m.direcao === "ENTRADA").map((m) => m.conversaId));
  const nomePor = new Map(responsaveis.map((u) => [u.id, u.name]));
  const comPedido = new Set(pendentes.map((p) => p.cicloId));

  return ciclos.map((x) => {
    const n = nomeDe(x.conversa.contato);
    const ultima = ultimaPor.get(x.conversa.id);
    return {
      cicloId: x.id,
      titulo: n.titulo,
      subtitulo: n.subtitulo,
      tipoContato: x.conversa.contato.tipo,
      situacao: x.situacao as Situacao,
      sectorCode: x.sectorCode,
      assignedToId: x.assignedToId,
      pedidoPendente: comPedido.has(x.id),
      transferidaParaId: x.transferidaParaId,
      transferidaParaMim: !!x.transferidaParaId && x.transferidaParaId === c.ctx.userId,
      transferidaPara: x.transferidaParaId ? (nomePor.get(x.transferidaParaId) ?? null) : null,
      setor: x.sectorCode ? { code: x.sectorCode, label: sectorLabel(e.maps.labels, x.sectorCode), cor: e.maps.colors[x.sectorCode] ?? "#586577" } : null,
      responsavel: x.assignedToId ? (nomePor.get(x.assignedToId) ?? null) : null,
      quando: x.conversa.lastMessageAt?.toISOString() ?? null,
      previa: ultima ? previa(ultima.body) : "",
      esperandoResposta: ultima?.direcao === "ENTRADA",
      semResposta: ultima?.direcao === "ENTRADA" ? Math.max(1, semRespostaPor.get(x.conversa.id) ?? 1) : 0,
    };
  });
}

export async function listar(c: Contexto): Promise<ListaDoAtendimento> {
  const prisma = getPrisma();
  const e = await escopo(c);
  const filtro = filtroDaPessoa(c, e);

  const [abertas, encerradas, totalDeEncerradas] = await Promise.all([
    prisma.atendimentoCiclo.findMany({
      where: { AND: [filtro, { situacao: { not: "ENCERRADO" } }] },
      orderBy: [{ conversa: { lastMessageAt: "desc" } }, { id: "desc" }],
      take: LIMITE_DAS_ABERTAS + 1,
      select: SELECAO_DO_CICLO,
    }),
    lerEncerradas(filtro, null),
    prisma.atendimentoCiclo.count({ where: { AND: [filtro, { situacao: "ENCERRADO" }] } }),
  ]);
  const cartoes = await cartoesDosCiclos(c, e, [...abertas.slice(0, LIMITE_DAS_ABERTAS), ...encerradas.ciclos]);

  return {
    cartoes,
    abertasCortadas: abertas.length > LIMITE_DAS_ABERTAS,
    encerradas: { total: totalDeEncerradas, proximo: encerradas.proximo },
    recortes: recortesDe(e),
    meus: e.meus,
    geridos: e.geridos,
    userId: c.ctx.userId,
    ehTriagem: e.triagem,
    veTudo: e.veTudo,
    triagem: { code: c.cfg.triagem, label: sectorLabel(e.maps.labels, c.cfg.triagem), cor: e.maps.colors[c.cfg.triagem] ?? "#586577" },
  };
}

/** As próximas encerradas, depois do cursor — o "Carregar mais" do pé da lista. */
export async function maisEncerradas(c: Contexto, cursor: { em: Date; id: string }): Promise<{ cartoes: CartaoDaLista[]; proximo: CursorDasEncerradas | null }> {
  const e = await escopo(c);
  const { ciclos, proximo } = await lerEncerradas(filtroDaPessoa(c, e), cursor);
  return { cartoes: await cartoesDosCiclos(c, e, ciclos), proximo };
}

/** O número do menu: o que espera alguém agir (triagem, pedidos e "sem responsável" dos meus setores). */
/**
 * Quantas mensagens o cliente mandou depois da última resposta da equipe, por
 * conversa (12/11/2026: a bolinha mostrava sempre 1). Notas internas não contam
 * como resposta.
 */
async function contarSemResposta(conversaIds: string[]): Promise<Map<string, number>> {
  if (conversaIds.length === 0) return new Map();
  const prisma = getPrisma();
  const saidas = await prisma.atendimentoMensagem.groupBy({
    by: ["conversaId"],
    where: { conversaId: { in: conversaIds }, direcao: "SAIDA", interna: false },
    _max: { createdAt: true },
  });
  const ultimaSaida = new Map(saidas.map((s) => [s.conversaId, s._max.createdAt]));
  const contagem = await prisma.atendimentoMensagem.groupBy({
    by: ["conversaId"],
    where: {
      direcao: "ENTRADA",
      OR: conversaIds.map((id) => {
        const desde = ultimaSaida.get(id);
        return desde ? { conversaId: id, createdAt: { gt: desde } } : { conversaId: id };
      }),
    },
    _count: { _all: true },
  });
  return new Map(contagem.map((x) => [x.conversaId, x._count._all]));
}

/**
 * Uma marca barata do que mudou na caixa: a última mensagem do escritório e
 * quantos atendimentos há em cada situação. A tela confere a cada poucos
 * segundos e só recarrega a lista quando a marca muda (12/11/2026: conversa
 * nova só aparecia recarregando a página).
 */
export async function marcaDaCaixa(tenantId: string): Promise<string> {
  const prisma = getPrisma();
  const [ultima, porSituacao] = await Promise.all([
    prisma.atendimentoConversa.aggregate({ where: { tenantId }, _max: { lastMessageAt: true } }),
    prisma.atendimentoCiclo.groupBy({ by: ["situacao"], where: { tenantId }, _count: { _all: true } }),
  ]);
  const situacoes = porSituacao
    .map((s) => `${s.situacao}:${s._count._all}`)
    .sort()
    .join(",");
  return `${ultima._max.lastMessageAt?.toISOString() ?? "-"}|${situacoes}`;
}

export async function contarParaMenu(c: Contexto): Promise<number> {
  const prisma = getPrisma();
  const e = await escopo(c);
  const tenantId = c.ctx.tenantId;
  const filtros: Prisma.AtendimentoCicloWhereInput[] = [];
  if (e.triagem) filtros.push({ situacao: "TRIAGEM" }, { situacao: { not: "ENCERRADO" }, pedidos: { some: { status: "PENDENTE" } } });
  if (e.meus.length > 0) filtros.push({ situacao: "NO_SETOR", sectorCode: { in: e.meus } });
  // Transferida para a pessoa e ainda não assumida (12/11/2026).
  filtros.push({ transferidaParaId: c.ctx.userId, situacao: { not: "ENCERRADO" } });
  if (filtros.length === 0) return 0;
  return prisma.atendimentoCiclo.count({ where: { tenantId, OR: filtros } });
}

// ─── A conversa aberta ───────────────────────────────────────────────────────
//
// Desde 18/12/2026 (MEL-1480) a conversa abre nas 100 mensagens mais novas e
// traz as anteriores sob pedido, por cursor, como /whatsapp/[id] — era um teto
// de 300 sem aviso. O caminho (movimentos) e o pedido pendente vêm por consulta
// própria: o `take` aninhado do Prisma 7 lia todas as linhas e cortava em memória.

const SELECAO_DA_MENSAGEM = {
  id: true,
  cicloId: true,
  direcao: true,
  body: true,
  status: true,
  erro: true,
  senderUserId: true,
  assinatura: true,
  interna: true,
  automatica: true,
  midiaTipo: true,
  midiaPath: true,
  midiaNome: true,
  midiaMime: true,
  createdAt: true,
} satisfies Prisma.AtendimentoMensagemSelect;

type MensagemCrua = Prisma.AtendimentoMensagemGetPayload<{ select: typeof SELECAO_DA_MENSAGEM }>;

function mensagemNaTela(m: MensagemCrua, cicloAtualId: string, nomeDaPessoa: Map<string, string>) {
  return {
    id: m.id,
    doCicloAtual: m.cicloId === cicloAtualId,
    direcao: m.direcao,
    texto: m.body,
    status: m.status,
    erro: m.erro,
    assinatura: m.assinatura ?? (m.senderUserId ? (nomeDaPessoa.get(m.senderUserId) ?? null) : null),
    interna: m.interna,
    automatica: m.automatica,
    midia: !!m.midiaTipo,
    arquivo: m.midiaPath ? { nome: m.midiaNome ?? "arquivo", mime: m.midiaMime ?? "", imagem: abreNaTela(m.midiaMime) } : null,
    quando: m.createdAt.toISOString(),
  };
}

export type MensagemDoAtendimento = ReturnType<typeof mensagemNaTela>;

/** As mensagens da conversa antes do cursor (a mais antiga na tela), em ordem crescente. Nulo sem acesso ao ciclo. */
export async function mensagensAnterioresDoAtendimento(
  c: Contexto,
  cicloId: string,
  cursor: CursorDeMensagem
): Promise<{ mensagens: MensagemDoAtendimento[]; temAnteriores: boolean } | null> {
  const prisma = getPrisma();
  const tenantId = c.ctx.tenantId;
  const ciclo = await prisma.atendimentoCiclo.findFirst({
    where: { id: cicloId, tenantId },
    select: { id: true, conversaId: true, sectorCode: true, assignedToId: true, situacao: true },
  });
  if (!ciclo || !podeVerCiclo(c.ctx, c.cfg, { sectorCode: ciclo.sectorCode, assignedToId: ciclo.assignedToId, situacao: ciclo.situacao as Situacao })) return null;
  const maisNovas = await prisma.atendimentoMensagem.findMany({
    where: { AND: [{ conversaId: ciclo.conversaId }, anterioresAo(cursor)] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MENSAGENS_DO_ATENDIMENTO_POR_VEZ + 1,
    select: SELECAO_DA_MENSAGEM,
  });
  const { mensagens, temAnteriores } = paginaDeMensagens(maisNovas, MENSAGENS_DO_ATENDIMENTO_POR_VEZ);
  const ids = [...new Set(mensagens.flatMap((m) => (m.senderUserId ? [m.senderUserId] : [])))];
  const gente = ids.length ? await prisma.user.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nomeDaPessoa = new Map(gente.map((u) => [u.id, u.name]));
  return { mensagens: mensagens.map((m) => mensagemNaTela(m, ciclo.id, nomeDaPessoa)), temAnteriores };
}

export async function lerDetalhe(c: Contexto, cicloId: string) {
  const prisma = getPrisma();
  const tenantId = c.ctx.tenantId;
  const ciclo = await prisma.atendimentoCiclo.findFirst({
    where: { id: cicloId, tenantId },
    include: { conversa: { include: { contato: true } } },
  });
  if (!ciclo) return null;
  const alvo = { sectorCode: ciclo.sectorCode, assignedToId: ciclo.assignedToId, situacao: ciclo.situacao as Situacao };
  if (!podeVerCiclo(c.ctx, c.cfg, alvo)) return null;

  const e = await escopo(c);
  const contato = ciclo.conversa.contato;
  const setorDaConversa = ciclo.sectorCode ?? c.cfg.triagem;

  const [maisNovas, movimentos, pedidos, conexao, nomeDe, empresa, desfechos, padrao, pessoasDoSetor, temPortal, modelos] = await Promise.all([
    prisma.atendimentoMensagem.findMany({
      where: { conversaId: ciclo.conversaId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: MENSAGENS_DO_ATENDIMENTO_POR_VEZ + 1,
      select: SELECAO_DA_MENSAGEM,
    }),
    prisma.atendimentoMovimento.findMany({ where: { cicloId: ciclo.id, tenantId }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.atendimentoPedido.findMany({ where: { cicloId: ciclo.id, tenantId, status: "PENDENTE" }, take: 1 }),
    conexaoPeloId(tenantId, ciclo.conversa.integrationId),
    nomesDosContatos(tenantId, [contato]),
    contato.companyId
      ? prisma.company.findFirst({ where: { id: contato.companyId, tenantId }, select: { id: true, name: true, displayName: true, cnpj: true } })
      : null,
    desfechosDoEscritorio(tenantId),
    mensagensPadraoPara(tenantId, setorDaConversa),
    prisma.user.findMany({
      where: { tenantId, active: true, sectors: { some: { sectorCode: { in: [setorDaConversa, ...e.atendem] } } } },
      select: { id: true, name: true, sectors: { select: { sectorCode: true } } },
      orderBy: { name: "asc" },
    }),
    contato.companyId ? prisma.portalUserCompany.count({ where: { tenantId, companyId: contato.companyId } }) : Promise.resolve(0),
    prisma.atendimentoModelo.findMany({ where: { tenantId, canal: "escritorio", ativo: true }, orderBy: { rotulo: "asc" }, select: { id: true, rotulo: true, texto: true } }),
  ]);

  const { mensagens, temAnteriores } = paginaDeMensagens(maisNovas, MENSAGENS_DO_ATENDIMENTO_POR_VEZ);
  const idsDeGente = new Set<string>();
  for (const m of mensagens) if (m.senderUserId) idsDeGente.add(m.senderUserId);
  for (const mv of movimentos) {
    if (mv.porUserId) idsDeGente.add(mv.porUserId);
    if (mv.paraUserId) idsDeGente.add(mv.paraUserId);
  }
  if (ciclo.assignedToId) idsDeGente.add(ciclo.assignedToId);
  if (ciclo.transferidaParaId) idsDeGente.add(ciclo.transferidaParaId);
  if (ciclo.pedidoAssumirPorId) idsDeGente.add(ciclo.pedidoAssumirPorId);
  for (const p of pedidos) idsDeGente.add(p.pedidoPorId);
  const gente = await prisma.user.findMany({ where: { tenantId, id: { in: [...idsDeGente] } }, select: { id: true, name: true } });
  const nomeDaPessoa = new Map(gente.map((u) => [u.id, u.name]));
  const rotulo = (code: string | null) => (code ? sectorLabel(e.maps.labels, code) : null);

  const agora = new Date();
  const janela = conexao
    ? podeEnviarNaConversa(ciclo.conversa, conexao.provedor, agora)
    : ({ ok: false, motivo: "O número do escritório está desconectado. Confira nas configurações do Atendimento." } as const);
  const janelaAte =
    conexao && ciclo.conversa.lastInboundAt && conexao.provedor.politica.janelaLivreHoras !== null
      ? new Date(ciclo.conversa.lastInboundAt.getTime() + conexao.provedor.politica.janelaLivreHoras * 3600_000).toISOString()
      : null;

  const n = nomeDe(contato);
  const pedido = pedidos[0] ?? null;

  return {
    ciclo: {
      id: ciclo.id,
      situacao: ciclo.situacao as Situacao,
      setor: ciclo.sectorCode ? { code: ciclo.sectorCode, label: rotulo(ciclo.sectorCode)!, cor: e.maps.colors[ciclo.sectorCode] ?? "#586577" } : null,
      responsavel: ciclo.assignedToId ? { id: ciclo.assignedToId, nome: nomeDaPessoa.get(ciclo.assignedToId) ?? "Alguém da equipe" } : null,
      transferidaPara: ciclo.transferidaParaId
        ? { id: ciclo.transferidaParaId, nome: nomeDaPessoa.get(ciclo.transferidaParaId) ?? "Alguém da equipe", paraMim: ciclo.transferidaParaId === c.ctx.userId }
        : null,
      abertoEm: ciclo.abertoEm.toISOString(),
    },
    contato: {
      titulo: n.titulo,
      subtitulo: n.subtitulo,
      telefone: telefoneLegivel(contato.waPhone),
      nomeNoWhatsapp: contato.nomeNoWhatsapp,
      tipo: contato.tipo,
      nome: contato.nome,
      interesse: contato.interesse,
      empresa: empresa ? { id: empresa.id, nome: nomeExibicao(empresa), cnpj: empresa.cnpj } : null,
      temPortal: temPortal > 0,
    },
    mensagens: mensagens.map((m) => mensagemNaTela(m, ciclo.id, nomeDaPessoa)),
    temAnteriores,
    caminho: movimentos.map((mv) => ({
      id: mv.id,
      tipo: mv.tipo,
      quando: mv.createdAt.toISOString(),
      por: mv.porUserId ? (nomeDaPessoa.get(mv.porUserId) ?? null) : null,
      para: mv.paraUserId ? (nomeDaPessoa.get(mv.paraUserId) ?? null) : null,
      de: rotulo(mv.deSector),
      paraSetor: rotulo(mv.paraSector),
      nota: mv.nota,
    })),
    pedido: pedido
      ? {
          id: pedido.id,
          de: rotulo(pedido.deSector),
          para: rotulo(pedido.paraSector),
          paraCode: pedido.paraSector,
          motivo: pedido.motivo,
          por: nomeDaPessoa.get(pedido.pedidoPorId) ?? "Alguém da equipe",
          quando: pedido.createdAt.toISOString(),
        }
      : null,
    janela: { ok: janela.ok, motivo: janela.ok ? null : janela.motivo, ate: janelaAte },
    setores: e.atendem.map((code) => ({ code, label: rotulo(code)!, cor: e.maps.colors[code] ?? "#586577" })),
    setorDaTriagem: { code: c.cfg.triagem, label: rotulo(c.cfg.triagem)! },
    pessoasDoSetor: pessoasDoSetor
      .filter((p) => p.id !== ciclo.assignedToId && p.sectors.some((s) => s.sectorCode === setorDaConversa))
      .map((p) => ({ id: p.id, nome: p.name })),
    pessoasPorSetor: Object.fromEntries(
      e.atendem.map((code) => [code, pessoasDoSetor.filter((p) => p.sectors.some((s) => s.sectorCode === code)).map((p) => ({ id: p.id, nome: p.name }))])
    ) as Record<string, { id: string; nome: string }[]>,
    desfechos: desfechos.map((d) => ({ id: d.id, label: d.label })),
    modelos: modelos.map((m) => ({ id: m.id, rotulo: m.rotulo, texto: m.texto, variaveis: variaveisDoModelo(m.texto) })),
    enviaArquivo: !!conexao?.provedor.enviarMidia,
    mensagensPadrao: padrao.map((m) => ({ id: m.id, titulo: m.titulo, texto: m.texto, setor: rotulo(m.sectorCode) })),
    pode: {
      assumir: podeAssumir(c.ctx, c.cfg, alvo),
      responder: podeResponder(c.ctx, c.cfg, alvo),
      agir: podeAgirNoCiclo(c.ctx, c.cfg, alvo),
      encaminharDireto: podeEncaminharDireto(c.ctx, c.cfg, alvo),
      pedirEncaminhamento: podePedirEncaminhamento(c.ctx, c.cfg, alvo) && !pedido,
      decidirPedido: !!pedido && podeDecidirPedido(c.ctx, c.cfg),
      decidirPedidoDeAssumir: !!ciclo.pedidoAssumirPorId && podeDecidirPedidoDeAssumir(c.ctx, c.cfg, alvo),
      tirar: podeTirarDaConversa(c.ctx, c.cfg, alvo),
      vincular: podeAgirNoCiclo(c.ctx, c.cfg, alvo),
      convidar: ehDaTriagem(c.ctx, c.cfg) && !c.ctx.subscriptionReadOnly && c.ctx.role !== "READONLY" && ciclo.situacao !== "ENCERRADO",
    },
    /** Alguém pediu para assumir a conversa de quem está com ela (13/11/2026). */
    pedidoAssumir: ciclo.pedidoAssumirPorId
      ? { porId: ciclo.pedidoAssumirPorId, por: nomeDaPessoa.get(ciclo.pedidoAssumirPorId) ?? "Alguém da equipe", quando: ciclo.pedidoAssumirEm?.toISOString() ?? null }
      : null,
    eu: { id: c.ctx.userId },
  };
}

export type DetalheDoAtendimento = NonNullable<Awaited<ReturnType<typeof lerDetalhe>>>;

/** Empresas para ligar um contato, pelo nome ou CNPJ. */
/**
 * As empresas ativas do escritório, para o "Quem é?" escolher numa lista que
 * filtra enquanto se digita (12/11/2026). Carregadas só quando o painel abre.
 */
export async function empresasParaVincular(c: Contexto) {
  const prisma = getPrisma();
  const [empresas, portais] = await Promise.all([
    prisma.company.findMany({
      where: { tenantId: c.ctx.tenantId, status: "ACTIVE" },
      select: { id: true, name: true, displayName: true, cnpj: true, logoUrl: true, parentCompanyId: true },
      orderBy: { name: "asc" },
    }),
    prisma.portalUserCompany.groupBy({ by: ["companyId"], where: { tenantId: c.ctx.tenantId }, _count: { _all: true } }),
  ]);
  const comPortal = new Set(portais.map((p) => p.companyId));
  return empresas.map((x) => ({
    id: x.id,
    nome: nomeExibicao(x),
    cnpj: x.cnpj,
    logoUrl: x.logoUrl,
    parentCompanyId: x.parentCompanyId,
    temPortal: comPortal.has(x.id),
  }));
}
