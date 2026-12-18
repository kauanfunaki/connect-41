// A leitura da conversa livre com o cliente. As regras moram ao lado
// (`regras.ts`); aqui só a busca.
//
// O escopo é o primeiro argumento, como em `financeiro/consultas.ts` e nas
// pendências: a equipe vê o tenant, o cliente vê as empresas do grupo dele, e
// `companyIds: []` casa com nada — cliente sem empresa não herda o tenant por
// uma lista vazia.

import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { nomeExibicao } from "@/lib/companyName";
import { anterioresAo, paginaDeMensagens, type CursorDeMensagem } from "@/lib/whatsapp/conversas";
import { ordenarConversas, type Lado, type MensagemDaConversa, type ResumoDaConversa } from "./regras";

export type EscopoDaConversa = { tenantId: string; companyIds: string[] | null };

function whereDoEscopo(e: EscopoDaConversa): Prisma.CompanyMessageWhereInput {
  return e.companyIds === null ? { tenantId: e.tenantId } : { tenantId: e.tenantId, companyId: { in: e.companyIds } };
}

const SELECAO = {
  id: true,
  body: true,
  createdAt: true,
  companyId: true,
  authorUser: { select: { name: true } },
  authorPortal: { select: { name: true } },
  attachments: { select: { id: true, fileName: true, sizeBytes: true }, orderBy: { createdAt: "asc" } },
} satisfies Prisma.CompanyMessageSelect;

type LinhaCrua = Prisma.CompanyMessageGetPayload<{ select: typeof SELECAO }>;

function paraMensagem(m: LinhaCrua): MensagemDaConversa {
  return {
    id: m.id,
    // Do cliente só quando o autor do portal existe; autor removido (SetNull)
    // cai como equipe, que é o lado que não expõe nome de outro cliente.
    lado: m.authorPortal ? "CLIENTE" : "EQUIPE",
    autorNome: m.authorPortal?.name ?? m.authorUser?.name ?? "Equipe",
    corpo: m.body,
    criadaEm: m.createdAt,
    anexos: m.attachments,
  };
}

/** Se há alguma mensagem no escopo — o histórico que o portal ainda mostra para consulta. */
export async function temConversa(escopo: EscopoDaConversa): Promise<boolean> {
  return (await getPrisma().companyMessage.findFirst({ where: whereDoEscopo(escopo), select: { id: true } })) !== null;
}

// ── A conversa aberta (18/12/2026, MEL-1480) ─────────────────────────────────
//
// Lia as 300 mais recentes e avisava "Mostrando as 300 mensagens mais
// recentes", sem caminho para as anteriores. Agora abre nas mais novas e traz
// as anteriores sob pedido, por cursor — o mesmo jeito de /whatsapp/[id].

/** Quantas mensagens a conversa traz de cada vez. */
export const MENSAGENS_DA_CONVERSA_POR_VEZ = 100;

export type PaginaDaConversa = { mensagens: MensagemDaConversa[]; temAnteriores: boolean };

/** A conversa de uma empresa: as mais novas, da mais antiga para a mais recente, e o total. */
export async function conversaDaEmpresa(escopo: EscopoDaConversa, companyId: string): Promise<PaginaDaConversa & { total: number }> {
  // Em AND, e não espalhado: `{ ...escopo, companyId }` trocava o `companyId: { in }`
  // do alcance do cliente pela empresa pedida.
  const where = { AND: [whereDoEscopo(escopo), { companyId }] };
  const [total, maisNovas] = await Promise.all([
    getPrisma().companyMessage.count({ where }),
    getPrisma().companyMessage.findMany({
      where,
      select: SELECAO,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: MENSAGENS_DA_CONVERSA_POR_VEZ + 1,
    }),
  ]);
  const { mensagens, temAnteriores } = paginaDeMensagens(maisNovas, MENSAGENS_DA_CONVERSA_POR_VEZ);
  return { mensagens: mensagens.map(paraMensagem), temAnteriores, total };
}

/** As mensagens imediatamente anteriores ao cursor (a mais antiga na tela), em ordem crescente. */
export async function mensagensAnterioresDaEmpresa(
  escopo: EscopoDaConversa,
  companyId: string,
  cursor: CursorDeMensagem
): Promise<PaginaDaConversa> {
  const maisNovas = await getPrisma().companyMessage.findMany({
    where: { AND: [whereDoEscopo(escopo), { companyId }, anterioresAo(cursor)] },
    select: SELECAO,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MENSAGENS_DA_CONVERSA_POR_VEZ + 1,
  });
  const { mensagens, temAnteriores } = paginaDeMensagens(maisNovas, MENSAGENS_DA_CONVERSA_POR_VEZ);
  return { mensagens: mensagens.map(paraMensagem), temAnteriores };
}

/** O cursor que veio do navegador, conferido: data válida e id. */
export function cursorDoNavegador(cursor: { em: Date | string; id: string } | null | undefined): CursorDeMensagem | null {
  const em = new Date(cursor?.em ?? Number.NaN);
  if (Number.isNaN(em.getTime()) || typeof cursor?.id !== "string" || !cursor.id) return null;
  return { em, id: cursor.id };
}

// ── A lista de empresas (18/12/2026, BUG-1481) ───────────────────────────────
//
// Lia até 5 mil mensagens em ordem CRESCENTE e resumia em memória: passando de
// 5 mil no tenant, as conversas mais recentes — justo as que esperam o
// escritório — sumiam da lista. Agora o banco agrupa por empresa (a data da
// última mensagem e quantas são, no índice [tenantId, companyId, createdAt]) e
// só a última mensagem de cada empresa é lida, com o mínimo para saber de quem
// é a vez. A ordem continua a de `ordenarConversas`; o corpo da prévia, o autor
// e os anexos vêm só para a página da tela.

/** Empresas por página na lista da conversa. */
export const CONVERSAS_POR_PAGINA = 50;

export type EmpresaComConversa = {
  empresaId: string;
  empresaNome: string;
  resumo: ResumoDaConversa;
};

/** A posição de cada empresa na ordem da lista — para o ↑↓ do painel atravessar as páginas. */
export type PosicaoNaLista = { id: string; esperandoEscritorio: boolean };

export type PaginaDeConversas = {
  itens: EmpresaComConversa[];
  /** Quantas empresas têm conversa no escopo. */
  total: number;
  pagina: number;
  totalPaginas: number;
  /** A lista inteira, só ids e a vez, na ordem da tela. */
  ordem: PosicaoNaLista[];
  /** O resumo da conversa aberta, esteja ela na página ou não. */
  resumoDaAberta: ResumoDaConversa | null;
};

type Leve = { empresaId: string; empresaNome: string; ultimaId: string; resumo: ResumoDaConversa };

/** A lista inteira, leve: uma linha por empresa, sem corpo de mensagem. */
async function listaLeve(escopo: EscopoDaConversa): Promise<Leve[]> {
  const prisma = getPrisma();
  const where = whereDoEscopo(escopo);
  const grupos = await prisma.companyMessage.groupBy({
    by: ["companyId"],
    where,
    _max: { createdAt: true },
    _count: { _all: true },
  });
  const pares = grupos.flatMap((g) => (g._max.createdAt ? [{ companyId: g.companyId, createdAt: g._max.createdAt }] : []));
  if (pares.length === 0) return [];

  const ids = pares.map((p) => p.companyId);
  const [ultimas, empresas] = await Promise.all([
    prisma.companyMessage.findMany({
      where: { ...where, OR: pares },
      select: { id: true, companyId: true, createdAt: true, authorPortalUserId: true },
      // Empate no mesmo instante fica com o maior id, o mesmo desempate da conversa.
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
    prisma.company.findMany({ where: { id: { in: ids }, tenantId: escopo.tenantId }, select: { id: true, name: true, displayName: true } }),
  ]);
  const ultimaPorEmpresa = new Map<string, (typeof ultimas)[number]>();
  for (const u of ultimas) if (!ultimaPorEmpresa.has(u.companyId)) ultimaPorEmpresa.set(u.companyId, u);
  const nomePorId = new Map(empresas.map((e) => [e.id, nomeExibicao(e)]));
  const contagem = new Map(grupos.map((g) => [g.companyId, g._count._all]));

  return ids.flatMap((empresaId) => {
    const ultima = ultimaPorEmpresa.get(empresaId);
    if (!ultima) return [];
    const lado: Lado = ultima.authorPortalUserId ? "CLIENTE" : "EQUIPE";
    return [
      {
        empresaId,
        empresaNome: nomePorId.get(empresaId) ?? "Empresa",
        ultimaId: ultima.id,
        resumo: {
          ultima: { lado, autorNome: "", corpo: "", criadaEm: ultima.createdAt },
          mensagens: contagem.get(empresaId) ?? 0,
          anexos: 0,
          esperandoEscritorio: lado === "CLIENTE",
        },
      },
    ];
  });
}

/**
 * Uma página das empresas que já têm conversa, na ordem em que o setor precisa
 * olhar: quem espera o escritório primeiro (ver `ordenarConversas`).
 *
 * Sem `pagina`, abre na página da conversa `aberta` (o ↑↓ do painel e o link
 * de uma conversa levam a lista junto); sem as duas, na primeira.
 */
export async function empresasComConversa(
  escopo: EscopoDaConversa,
  opcoes: { pagina?: number | null; aberta?: string | null; porPagina?: number } = {}
): Promise<PaginaDeConversas> {
  const porPagina = opcoes.porPagina ?? CONVERSAS_POR_PAGINA;
  const ordenadas = ordenarConversas(await listaLeve(escopo));
  const total = ordenadas.length;
  const totalPaginas = Math.max(1, Math.ceil(total / porPagina));
  const posicaoDaAberta = opcoes.aberta ? ordenadas.findIndex((e) => e.empresaId === opcoes.aberta) : -1;
  const pedida = opcoes.pagina ?? (posicaoDaAberta >= 0 ? Math.floor(posicaoDaAberta / porPagina) + 1 : 1);
  const pagina = Math.min(Math.max(1, Math.trunc(pedida) || 1), totalPaginas);
  const daPagina = ordenadas.slice((pagina - 1) * porPagina, pagina * porPagina);
  const aberta = posicaoDaAberta >= 0 ? ordenadas[posicaoDaAberta]! : null;

  // O detalhe (corpo, autor, anexos) só da página — e da aberta, se estiver fora dela.
  const detalhar = aberta && !daPagina.includes(aberta) ? [...daPagina, aberta] : daPagina;
  const prisma = getPrisma();
  const [ultimas, comAnexo] = detalhar.length
    ? await Promise.all([
        prisma.companyMessage.findMany({ where: { ...whereDoEscopo(escopo), id: { in: detalhar.map((e) => e.ultimaId) } }, select: SELECAO }),
        prisma.companyMessage.findMany({
          where: { ...whereDoEscopo(escopo), companyId: { in: detalhar.map((e) => e.empresaId) }, attachments: { some: {} } },
          select: { companyId: true, _count: { select: { attachments: true } } },
        }),
      ])
    : [[], []];
  const ultimaPorId = new Map(ultimas.map((u) => [u.id, paraMensagem(u)]));
  const anexosPorEmpresa = new Map<string, number>();
  for (const m of comAnexo) anexosPorEmpresa.set(m.companyId, (anexosPorEmpresa.get(m.companyId) ?? 0) + m._count.attachments);

  const completo = (e: Leve): EmpresaComConversa => {
    const ultima = ultimaPorId.get(e.ultimaId);
    return {
      empresaId: e.empresaId,
      empresaNome: e.empresaNome,
      resumo: {
        ...e.resumo,
        ultima: ultima ? { lado: ultima.lado, autorNome: ultima.autorNome, corpo: ultima.corpo, criadaEm: ultima.criadaEm } : e.resumo.ultima,
        anexos: anexosPorEmpresa.get(e.empresaId) ?? 0,
      },
    };
  };

  return {
    itens: daPagina.map(completo),
    total,
    pagina,
    totalPaginas,
    ordem: ordenadas.map((e) => ({ id: e.empresaId, esperandoEscritorio: e.resumo.esperandoEscritorio })),
    resumoDaAberta: aberta ? completo(aberta).resumo : null,
  };
}

/** Quantas conversas esperam o escritório — o número que a home do setor mostra. */
export async function conversasEsperandoEscritorio(escopo: EscopoDaConversa): Promise<number> {
  return (await listaLeve(escopo)).filter((e) => e.resumo.esperandoEscritorio).length;
}
