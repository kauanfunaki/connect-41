// As consultas dos blocos de ação do Meu dia (02/12/2026, FUN-948).
//
// A regra que separa as telas (decisão do Kauan): o Início mostra o número; o
// Meu dia mostra a lista com a ação. Por isso cada bloco aqui é uma lista
// recortada em quem abre — a carteira dela (CompanyService do setor com ela de
// responsável) ou o que está com ela —, e não repete o número de um cartão do
// Início (src/lib/home/cartoes.ts), que conta o escritório inteiro:
//
// - Contas a pagar de hoje: o Início tem as vencidas e as da semana, do
//   escritório; aqui, as que vencem hoje, da carteira;
// - Conciliação pendente: o Início conta linhas; aqui, as contas bancárias da
//   carteira com linha a conciliar, e quantas linhas cada uma tem;
// - Aprovações aguardando: o Início conta as do escritório; aqui, as da carteira;
// - Obrigações da semana: o Início conta as em risco do setor; aqui, as da
//   pessoa (atividade com ela), da data legal recém-passada aos próximos 7 dias;
// - Guias a vencer: o Início conta as do escritório até domingo; aqui, as da
//   carteira, nos próximos 7 dias.
//
// Custo: só os blocos ligados são consultados (a página pede só eles). Cada um
// é uma contagem e uma leitura de até `POR_BLOCO` linhas pelo índice que a tela
// de destino já usa — nunca a lista inteira. Um bloco cuja consulta falha não
// derruba a tela: vira `null` e o bloco diz que não deu para carregar.

import { cache } from "react";
import { unstable_rethrow } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { setoresDoModulo } from "@/lib/modules";
import { addDaysToKey, saoPauloParts, weekdayLabel } from "@/lib/agenda";
import { somarDias } from "@/lib/datas/calendario";
import { nomeExibicao } from "@/lib/companyName";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { inicioDeHoje } from "@/lib/financeiro/consultas";
import { moeda } from "@/lib/financeiro/formato";
import { TODAS_AS_EMPRESAS } from "@/lib/empresas/escolhaDaEmpresa";
import { SO_EMPRESA_DE_VERDADE } from "@/lib/demonstracao/marca";
import { feriadosDoEscritorio } from "@/lib/feriados";
import { DIAS_DEPOIS_DA_DATA_LEGAL, riscoDeMulta } from "@/lib/obrigacoes/riscoDeMulta";
import { enderecoDaTarefa } from "@/lib/enderecoCurto";
import type { TomDoSelo } from "@/components/ui/Selo";
import type { TaskWidgetKey } from "@/lib/taskWidgets";

/** Quantas linhas cada bloco de ação mostra; o resto fica no "+N" e no destino. */
export const POR_BLOCO_DE_ACAO = 6;

/** Os blocos de ação desta entrega — os outros blocos do catálogo a página monta. */
export const BLOCOS_DE_ACAO = ["bpo-contas-hoje", "bpo-conciliacao", "bpo-aprovacoes", "fiscal-obrigacoes", "fiscal-guias"] as const;
export type ChaveDeAcao = (typeof BLOCOS_DE_ACAO)[number];
export const ehBlocoDeAcao = (k: TaskWidgetKey): k is ChaveDeAcao => (BLOCOS_DE_ACAO as readonly string[]).includes(k);

/** Uma linha de bloco de ação: o que é, de quem, quanto, a situação e o botão da ação. */
export type LinhaDeAcao = {
  id: string;
  titulo: string;
  detalhe: string;
  /** À direita: o valor, a data ou a quantidade. */
  valor?: string;
  selo?: { texto: string; tom: TomDoSelo };
  href: string;
  acao: string;
};

export type DadosDoBlocoDeAcao = {
  linhas: LinhaDeAcao[];
  total: number;
  /** A tela onde o bloco inteiro se resolve. */
  verTodas: { href: string; rotulo: string };
  /** A frase do bloco vazio — diferente para quem não tem carteira. */
  vazio: string;
};

/** A consulta, ou `null` quando ela falha — o erro fica no log do servidor. */
async function tentar<T>(nome: string, consulta: () => Promise<T>): Promise<T | null> {
  try {
    return await consulta();
  } catch (err) {
    unstable_rethrow(err);
    console.error(`[meu dia] bloco indisponível: ${nome}`, err);
    return null;
  }
}

/**
 * A carteira da pessoa num setor: as empresas em que ela é a responsável pelo
 * serviço do setor (CompanyService ativo — a "Carteira do BPO" usa o mesmo).
 * Uma leitura por requisição e setores.
 */
const carteira = cache(async (tenantId: string, userId: string, setores: string): Promise<string[]> => {
  const linhas = await getPrisma().companyService.findMany({
    where: { tenantId, responsibleUserId: userId, status: "ACTIVE", sectorCode: { in: setores.split(",") } },
    select: { companyId: true },
    take: 2000,
  });
  return linhas.map((l) => l.companyId);
});

async function carteiraDoModulo(ctx: AuthContext, modulo: string, setorDoCatalogo: string): Promise<string[]> {
  const setores = (await setoresDoModulo(ctx.tenantId, modulo)) ?? [setorDoCatalogo];
  return carteira(ctx.tenantId, ctx.userId, [...setores].sort().join(","));
}

const SEM_CARTEIRA = "Você não é responsável por nenhuma empresa neste setor.";

/** "Hoje", "Amanhã" ou "Qui, 03/12". */
function rotuloDoDia(dia: string, hojeKey: string): string {
  if (dia === hojeKey) return "Hoje";
  if (dia === addDaysToKey(hojeKey, 1)) return "Amanhã";
  return `${weekdayLabel(dia)}, ${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}

const empresaDe = (c: { name: string; displayName: string | null }) => nomeExibicao(c);
const CAMPOS_DA_EMPRESA = { select: { name: true, displayName: true } } as const;

// ─── BPO ───────────────────────────────────────────────────────────────────

async function contasDeHoje(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: `/pagar?recorte=hoje&empresa=${TODAS_AS_EMPRESAS}`, rotulo: "Abrir Contas a pagar" };
  const empresas = await carteiraDoModulo(ctx, "bpo_contas_pagar", "bpo");
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  const prisma = getPrisma();
  // "Em aberto" é o de `contasPorJanela`: nem paga nem cancelada. Pelo índice [tenantId, dueDate].
  const where = {
    tenantId: ctx.tenantId,
    companyId: { in: empresas },
    kind: "PAGAR" as const,
    paidAt: null,
    status: { notIn: ["CANCELADO" as const, "PAGO" as const] },
    dueDate: { gte: inicioDeHoje(hojeKey), lt: inicioDeHoje(addDaysToKey(hojeKey, 1)) },
  };
  const [total, contas] = await Promise.all([
    prisma.financeEntry.count({ where }),
    prisma.financeEntry.findMany({
      where,
      orderBy: [{ amount: "desc" }, { id: "asc" }],
      take: POR_BLOCO_DE_ACAO,
      select: {
        id: true,
        companyId: true,
        amount: true,
        paidPrincipal: true,
        description: true,
        approvalStatus: true,
        counterparty: { select: { name: true } },
        company: CAMPOS_DA_EMPRESA,
      },
    }),
  ]);
  return {
    total,
    verTodas,
    vazio: "Nenhuma conta da sua carteira vence hoje.",
    linhas: contas.map((c) => ({
      id: c.id,
      titulo: c.counterparty.name,
      detalhe: [empresaDe(c.company), c.description].filter(Boolean).join(" · "),
      valor: moeda(centavosDeDecimal(c.amount) - centavosDeDecimal(c.paidPrincipal)),
      // A aprovação trava a baixa: a conta de hoje que espera alguém avisa.
      selo:
        c.approvalStatus === "AGUARDANDO"
          ? { texto: "Aguardando aprovação", tom: "atencao" }
          : c.approvalStatus === "REPROVADO"
            ? { texto: "Reprovada", tom: "perigo" }
            : undefined,
      href: `/pagar?recorte=hoje&empresa=${c.companyId}`,
      acao: "Abrir",
    })),
  };
}

async function conciliacaoPendente(ctx: AuthContext): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/conciliacao", rotulo: "Abrir Conciliação" };
  const empresas = await carteiraDoModulo(ctx, "bpo_conciliacao", "bpo");
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  const prisma = getPrisma();
  const contas = await prisma.bankAccount.findMany({
    where: { tenantId: ctx.tenantId, companyId: { in: empresas } },
    select: { id: true, nickname: true, companyId: true, company: CAMPOS_DA_EMPRESA },
    take: 1000,
  });
  // Uma soma por conta, pelo índice [tenantId, bankAccountId, status, postedAt].
  const grupos = contas.length
    ? await prisma.bankTransaction.groupBy({
        by: ["bankAccountId"],
        where: { tenantId: ctx.tenantId, bankAccountId: { in: contas.map((c) => c.id) }, status: "PENDENTE" },
        _count: { _all: true },
        _min: { postedAt: true },
      })
    : [];
  const contaDe = new Map(contas.map((c) => [c.id, c]));
  const ordenados = [...grupos].sort((a, b) => b._count._all - a._count._all);
  return {
    total: ordenados.length,
    verTodas,
    vazio: "Nenhuma conta da sua carteira com linha a conciliar.",
    linhas: ordenados.slice(0, POR_BLOCO_DE_ACAO).map((g) => {
      const conta = contaDe.get(g.bankAccountId)!;
      const n = g._count._all;
      const desde = g._min.postedAt ? saoPauloParts(g._min.postedAt).dateKey : null;
      return {
        id: conta.id,
        titulo: conta.nickname,
        detalhe: [empresaDe(conta.company), desde ? `desde ${desde.slice(8, 10)}/${desde.slice(5, 7)}` : null].filter(Boolean).join(" · "),
        valor: `${n} ${n === 1 ? "linha" : "linhas"}`,
        href: `/conciliacao?empresa=${conta.companyId}&conta=${conta.id}`,
        acao: "Conciliar",
      };
    }),
  };
}

async function aprovacoesAguardando(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/aprovacoes?situacao=aguardando", rotulo: "Abrir Aprovações" };
  const empresas = await carteiraDoModulo(ctx, "bpo_aprovacoes", "bpo");
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  const prisma = getPrisma();
  // O recorte "Aguardando" de /aprovacoes, pelo índice [tenantId, approvalStatus, companyId].
  const where = {
    tenantId: ctx.tenantId,
    kind: "PAGAR" as const,
    status: { not: "CANCELADO" as const },
    approvalStatus: "AGUARDANDO" as const,
    companyId: { in: empresas },
  };
  const [total, contas] = await Promise.all([
    prisma.financeEntry.count({ where }),
    prisma.financeEntry.findMany({
      where,
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
      take: POR_BLOCO_DE_ACAO,
      select: {
        id: true,
        companyId: true,
        amount: true,
        dueDate: true,
        counterparty: { select: { name: true } },
        company: CAMPOS_DA_EMPRESA,
      },
    }),
  ]);
  const inicio = inicioDeHoje(hojeKey);
  return {
    total,
    verTodas,
    vazio: "Nenhuma conta da sua carteira esperando aprovação.",
    linhas: contas.map((c) => {
      const venceKey = saoPauloParts(c.dueDate).dateKey;
      return {
        id: c.id,
        titulo: c.counterparty.name,
        detalhe: `${empresaDe(c.company)} · vence ${venceKey.slice(8, 10)}/${venceKey.slice(5, 7)}`,
        valor: moeda(centavosDeDecimal(c.amount)),
        selo: c.dueDate < inicio ? { texto: "Vencida", tom: "perigo" as const } : undefined,
        href: `/aprovacoes?situacao=aguardando&empresa=${c.companyId}`,
        acao: "Abrir",
      };
    }),
  };
}

// ─── Fiscal ────────────────────────────────────────────────────────────────

async function obrigacoesDaSemana(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/agenda", rotulo: "Abrir Agenda" };
  const prisma = getPrisma();
  // Pelo índice (tenantId, dataLegal); a obrigação se cumpre na atividade, e
  // "com você" é a atividade aberta com a pessoa entre os responsáveis.
  const where = {
    tenantId: ctx.tenantId,
    dataLegal: { gte: somarDias(hojeKey, -DIAS_DEPOIS_DA_DATA_LEGAL), lte: addDaysToKey(hojeKey, 6) },
    company: SO_EMPRESA_DE_VERDADE,
    pipelineItem: { is: { stage: { isTerminal: false, type: { not: "DONE" as const } }, assignees: { some: { userId: ctx.userId } } } },
  };
  const [total, linhas] = await Promise.all([
    prisma.obrigacaoGerada.count({ where }),
    prisma.obrigacaoGerada.findMany({
      where,
      orderBy: [{ dataLegal: "asc" }, { id: "asc" }],
      take: POR_BLOCO_DE_ACAO,
      select: {
        id: true,
        dataLegal: true,
        prazoInterno: true,
        modelo: { select: { nome: true } },
        company: CAMPOS_DA_EMPRESA,
        pipelineItem: { select: { id: true, number: true, pipelineId: true } },
      },
    }),
  ]);
  const feriados = linhas.length ? new Set((await feriadosDoEscritorio(ctx.tenantId)).keys()) : new Set<string>();
  return {
    total,
    verTodas,
    vazio: "Nenhuma obrigação com você nesta semana.",
    linhas: linhas.map((o) => {
      const risco = riscoDeMulta(o.dataLegal, hojeKey, feriados);
      return {
        id: o.id,
        titulo: o.modelo.nome,
        detalhe: `${empresaDe(o.company)} · prazo interno ${o.prazoInterno.slice(8, 10)}/${o.prazoInterno.slice(5, 7)}`,
        valor: rotuloDoDia(o.dataLegal, hojeKey),
        selo: !risco
          ? undefined
          : risco.situacao === "PASSOU"
            ? { texto: `Data legal passou há ${risco.dias} ${risco.dias === 1 ? "dia" : "dias"}`, tom: "perigo" as const }
            : risco.situacao === "HOJE"
              ? { texto: "Data legal hoje", tom: "perigo" as const }
              : { texto: "Risco de multa", tom: "atencao" as const },
        href: o.pipelineItem ? enderecoDaTarefa(o.pipelineItem.pipelineId, o.pipelineItem) : "/agenda",
        acao: "Abrir",
      };
    }),
  };
}

async function guiasAVencer(ctx: AuthContext, hojeKey: string): Promise<DadosDoBlocoDeAcao> {
  const verTodas = { href: "/autorizacoes/guias", rotulo: "Abrir Guias do mês" };
  const empresas = await carteiraDoModulo(ctx, "fiscal_autorizacoes", "fiscal");
  if (empresas.length === 0) return { linhas: [], total: 0, verTodas, vazio: SEM_CARTEIRA };
  const prisma = getPrisma();
  const ate = addDaysToKey(hojeKey, 6);
  // Pelo índice (tenantId, vencimento); a DCTFWeb e a parcela, sem vencimento,
  // pelo "válido até" — a mesma regra dos Prazos da Agenda.
  const where = {
    tenantId: ctx.tenantId,
    companyId: { in: empresas },
    pagaEm: null,
    OR: [{ vencimento: { gte: hojeKey, lte: ate } }, { vencimento: null, validoAte: { gte: hojeKey, lte: ate } }],
  };
  const [total, guias] = await Promise.all([
    prisma.guia.count({ where }),
    prisma.guia.findMany({
      where,
      orderBy: [{ vencimento: "asc" }, { validoAte: "asc" }, { id: "asc" }],
      take: POR_BLOCO_DE_ACAO,
      select: { id: true, descricao: true, vencimento: true, validoAte: true, valor: true, company: CAMPOS_DA_EMPRESA },
    }),
  ]);
  return {
    total,
    verTodas,
    vazio: "Nenhuma guia da sua carteira vence nos próximos 7 dias.",
    linhas: guias.map((g) => {
      const dia = (g.vencimento ?? g.validoAte)!;
      return {
        id: g.id,
        titulo: g.descricao,
        detalhe: [empresaDe(g.company), g.valor ? moeda(centavosDeDecimal(g.valor)) : null].filter(Boolean).join(" · "),
        valor: rotuloDoDia(dia, hojeKey),
        selo: dia === hojeKey ? { texto: "Vence hoje", tom: "atencao" as const } : undefined,
        href: `/autorizacoes/guias?mes=${dia.slice(0, 7)}`,
        acao: "Abrir",
      };
    }),
  };
}

const CONSULTAS: Record<ChaveDeAcao, (ctx: AuthContext, hojeKey: string) => Promise<DadosDoBlocoDeAcao>> = {
  "bpo-contas-hoje": contasDeHoje,
  "bpo-conciliacao": (ctx) => conciliacaoPendente(ctx),
  "bpo-aprovacoes": aprovacoesAguardando,
  "fiscal-obrigacoes": obrigacoesDaSemana,
  "fiscal-guias": guiasAVencer,
};

/**
 * Os dados dos blocos de ação ligados — só deles: bloco desligado não chega
 * aqui e não consulta nada. `null` no bloco que falhou.
 */
export async function dadosDosBlocosDeAcao(
  ctx: AuthContext,
  ligados: readonly TaskWidgetKey[],
  hojeKey: string,
): Promise<Partial<Record<ChaveDeAcao, DadosDoBlocoDeAcao | null>>> {
  if (!ctx.tenantId || !ctx.userId) return {};
  const chaves = ligados.filter(ehBlocoDeAcao);
  const dados = await Promise.all(chaves.map((k) => tentar(k, () => CONSULTAS[k](ctx, hojeKey))));
  return Object.fromEntries(chaves.map((k, i) => [k, dados[i]]));
}
