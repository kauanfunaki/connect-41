import "server-only";

// O banco da apuração de IRPJ e CSLL (18/12/2026, FUN-900): a receita sugerida
// pelo acervo, as apurações salvas e a gravação. Sempre preso ao escritório; a
// permissão (ver/agir) é conferida por quem chama — a tela e a ação.

import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import { apurar, type EntradaDaApuracao, type ResultadoDaApuracao } from "./calculo";
import { competenciasDoTrimestre, type Regime, type Trimestre } from "./parametros";
import { sugerirReceita, type NotaParaReceita, type SugestaoDaReceita } from "./receitaDoAcervo";

const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

/** Teto das notas lidas para a sugestão: um trimestre de quem emite muito cabe. */
const LIMITE_DE_NOTAS = 30_000;

export type EmpresaDaApuracao = { id: string; nome: string; cnpj: string | null; regimeSugerido: Regime | null };

export type ApuracaoSalva = {
  id: string;
  companyId: string;
  empresa: string;
  cnpj: string | null;
  ano: number;
  trimestre: number;
  regime: Regime;
  irpjCentavos: number;
  csllCentavos: number;
  revisao: number;
  apuradoPorNome: string | null;
  updatedAt: Date;
};

export type DadosDoTrimestre = {
  empresa: EmpresaDaApuracao;
  sugestao: SugestaoDaReceita | null;
  /** Notas a mais que o teto: a sugestão ficou incompleta. */
  sugestaoLimitada: boolean;
  /** Receita e excedente dos trimestres anteriores do ano já apurados no presumido. */
  anteriores: { trimestres: number[]; receita: number; excedente: number };
  /** Os trimestres anteriores do ano no real: o prejuízo e a base negativa que ficaram. */
  saldosDoReal: { trimestre: number; prejuizo: number; baseNegativa: number } | null;
  salva: (ApuracaoSalva & { entrada: EntradaDaApuracao }) | null;
};

function regimeDoCadastro(kind: string | null): Regime | null {
  if (kind === "LUCRO_PRESUMIDO") return "PRESUMIDO";
  if (kind === "LUCRO_REAL") return "REAL";
  return null;
}

const SELECT_DA_LISTA = {
  id: true,
  companyId: true,
  ano: true,
  trimestre: true,
  regime: true,
  irpjCentavos: true,
  csllCentavos: true,
  revisao: true,
  apuradoPorNome: true,
  updatedAt: true,
  company: { select: { name: true, displayName: true, cnpj: true } },
} as const;

type LinhaDaLista = Prisma.ApuracaoIrpjCsllGetPayload<{ select: typeof SELECT_DA_LISTA }>;

function paraSalva(l: LinhaDaLista): ApuracaoSalva {
  return {
    id: l.id,
    companyId: l.companyId,
    empresa: nomeExibicao(l.company),
    cnpj: l.company.cnpj,
    ano: l.ano,
    trimestre: l.trimestre,
    regime: l.regime === "REAL" ? "REAL" : "PRESUMIDO",
    irpjCentavos: Number(l.irpjCentavos),
    csllCentavos: Number(l.csllCentavos),
    revisao: l.revisao,
    apuradoPorNome: l.apuradoPorNome,
    updatedAt: l.updatedAt,
  };
}

const LIMITE_DA_LISTA = 500;

export async function listarApuracoes(tenantId: string, filtro: { busca?: string | null; ano?: number | null }): Promise<ApuracaoSalva[]> {
  const busca = filtro.busca?.trim();
  const digitos = busca?.replace(/\D/g, "") ?? "";
  const linhas = await getPrisma().apuracaoIrpjCsll.findMany({
    where: {
      tenantId,
      ...(filtro.ano ? { ano: filtro.ano } : {}),
      ...(busca
        ? {
            company: {
              OR: [{ name: { contains: busca } }, { displayName: { contains: busca } }, ...(digitos.length >= 3 ? [{ cnpj: { contains: digitos } }] : [])],
            },
          }
        : {}),
    },
    orderBy: [{ ano: "desc" }, { trimestre: "desc" }, { updatedAt: "desc" }],
    take: LIMITE_DA_LISTA,
    select: SELECT_DA_LISTA,
  });
  return linhas.map(paraSalva);
}

export async function anosComApuracao(tenantId: string): Promise<number[]> {
  const grupos = await getPrisma().apuracaoIrpjCsll.groupBy({ by: ["ano"], where: { tenantId }, orderBy: { ano: "desc" } });
  return grupos.map((g) => g.ano);
}

export async function apuracaoPorId(tenantId: string, id: string): Promise<(ApuracaoSalva & { entrada: EntradaDaApuracao; resultado: ResultadoDaApuracao }) | null> {
  const l = await getPrisma().apuracaoIrpjCsll.findFirst({ where: { id, tenantId }, select: { ...SELECT_DA_LISTA, entrada: true, resultado: true } });
  if (!l) return null;
  return { ...paraSalva(l), entrada: l.entrada as unknown as EntradaDaApuracao, resultado: l.resultado as unknown as ResultadoDaApuracao };
}

export async function empresaDaApuracao(tenantId: string, companyId: string): Promise<EmpresaDaApuracao | null> {
  const c = await getPrisma().company.findFirst({
    where: { id: companyId, tenantId },
    select: { id: true, name: true, displayName: true, cnpj: true, taxRegimeKind: true },
  });
  return c ? { id: c.id, nome: nomeExibicao(c), cnpj: c.cnpj, regimeSugerido: regimeDoCadastro(c.taxRegimeKind) } : null;
}

/** O que a tela precisa para apurar o trimestre de uma empresa. */
export async function dadosDoTrimestre(tenantId: string, companyId: string, ano: number, trimestre: Trimestre): Promise<DadosDoTrimestre | null> {
  const empresa = await empresaDaApuracao(tenantId, companyId);
  if (!empresa) return null;
  const prisma = getPrisma();
  const cnpj = empresa.cnpj?.replace(/\D/g, "") ?? "";
  const [notas, doAno] = await Promise.all([
    cnpj.length === 14
      ? prisma.fiscalDocument.findMany({
          where: {
            tenantId,
            companyId,
            competence: { in: competenciasDoTrimestre(ano, trimestre) },
            issuerDocument: cnpj,
            removedAtOrigin: false,
          },
          select: { type: true, situation: true, amount: true, cfops: true, finalidade: true, retentionsByTax: true },
          take: LIMITE_DE_NOTAS + 1,
        })
      : Promise.resolve(null),
    prisma.apuracaoIrpjCsll.findMany({
      where: { tenantId, companyId, ano, trimestre: { lte: trimestre } },
      select: { ...SELECT_DA_LISTA, entrada: true, resultado: true },
      orderBy: { trimestre: "asc" },
    }),
  ]);

  const sugestao = notas
    ? sugerirReceita(
        notas.slice(0, LIMITE_DE_NOTAS).map(
          (n): NotaParaReceita => ({
            tipo: n.type,
            situacao: n.situation,
            centavos: n.amount === null ? null : Math.round(Number(n.amount) * 100),
            cfops: n.cfops,
            finalidade: n.finalidade,
            retencoes: n.retentionsByTax,
          }),
        ),
      )
    : null;

  const anteriores = { trimestres: [] as number[], receita: 0, excedente: 0 };
  let saldosDoReal: DadosDoTrimestre["saldosDoReal"] = null;
  let salva: DadosDoTrimestre["salva"] = null;
  for (const a of doAno) {
    const resultado = a.resultado as unknown as ResultadoDaApuracao;
    if (a.trimestre === trimestre) {
      salva = { ...paraSalva(a), entrada: a.entrada as unknown as EntradaDaApuracao };
      continue;
    }
    if (a.regime === "PRESUMIDO") {
      anteriores.trimestres.push(a.trimestre);
      anteriores.receita += resultado.receitaBruta ?? 0;
      anteriores.excedente += resultado.excedenteDoTrimestre ?? 0;
    } else {
      // O último trimestre anterior no real: o que ele deixou para a frente.
      saldosDoReal = { trimestre: a.trimestre, prejuizo: resultado.prejuizoParaFrente ?? 0, baseNegativa: resultado.baseNegativaParaFrente ?? 0 };
    }
  }
  return { empresa, sugestao, sugestaoLimitada: !!notas && notas.length > LIMITE_DE_NOTAS, anteriores, saldosDoReal, salva };
}

/**
 * Grava a apuração do trimestre: recalcula com a entrada (o resultado que vale
 * é o do servidor) e substitui a anterior do mesmo trimestre, se houver.
 */
export async function gravarApuracao(p: {
  tenantId: string;
  userId: string;
  companyId: string;
  entrada: EntradaDaApuracao;
}): Promise<{ id: string; revisao: number; resultado: ResultadoDaApuracao }> {
  const prisma = getPrisma();
  const resultado = apurar(p.entrada);
  const pessoa = await prisma.user.findFirst({ where: { id: p.userId }, select: { name: true } });
  const dados = {
    regime: p.entrada.regime,
    entrada: json(p.entrada),
    resultado: json(resultado),
    irpjCentavos: BigInt(resultado.irpj.devido),
    csllCentavos: BigInt(resultado.csll.devido),
    apuradoPorId: p.userId,
    apuradoPorNome: pessoa?.name ?? null,
  };
  const linha = await prisma.apuracaoIrpjCsll.upsert({
    where: { tenantId_companyId_ano_trimestre: { tenantId: p.tenantId, companyId: p.companyId, ano: p.entrada.ano, trimestre: p.entrada.trimestre } },
    create: { tenantId: p.tenantId, companyId: p.companyId, ano: p.entrada.ano, trimestre: p.entrada.trimestre, ...dados },
    update: { ...dados, revisao: { increment: 1 } },
    select: { id: true, revisao: true },
  });
  return { id: linha.id, revisao: linha.revisao, resultado };
}
