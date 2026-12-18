// O banco do balancete e do razão importados da Domínio (18/12/2026, FUN-1463). Toda consulta leva o
// tenant e a empresa; quem chama já passou pelo módulo (`abrirTelaDoModulo` na tela, `podeNoModulo`
// na rota) e conferiu a empresa (`empresaDoBalancete`). As regras puras moram em `regras.ts`, e a
// leitura dos arquivos em `leitores.ts`.

import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { AuthContext } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import type { BalanceteLido, RazaoLido } from "./leitores";
import { MAX_IGNORADAS_GUARDADAS, type ContaDoBalancete, type Ignorada, type TipoDaImportacao } from "./regras";

/** Quantas linhas por `createMany`. */
const LOTE = 1_000;
/** Um razão grande leva tempo para apagar e regravar: a transação espera mais que o padrão de 5 s. */
const OPCOES_DA_TRANSACAO = { timeout: 180_000, maxWait: 10_000 };

// ─── Dinheiro ───────────────────────────────────────────────────────────────

/** Centavos com sinal → "1234.56" para o `Decimal(15,2)`. */
export function decimalDeCentavos(centavos: number): string {
  const n = Math.round(centavos);
  const abs = Math.abs(n);
  return `${n < 0 ? "-" : ""}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** O `Decimal(15,2)` do banco → centavos com sinal, sem passar por ponto flutuante. */
export function centavosDoDecimal(d: { toString(): string }): number {
  const t = d.toString();
  const negativo = t.startsWith("-");
  const [inteira, fracao = ""] = t.replace(/^[-+]/, "").split(".");
  const v = Number(inteira) * 100 + Number((fracao + "00").slice(0, 2));
  return negativo ? -v : v;
}

// ─── Gravação ───────────────────────────────────────────────────────────────

export type DadosDaImportacao = {
  tenantId: string;
  companyId: string;
  competencia: string;
  tipo: TipoDaImportacao;
  arquivoNome: string;
  formato: string;
  periodo: string | null;
  usuarioId: string | null;
} & ({ tipo: "balancete"; lido: BalanceteLido } | { tipo: "razao"; lido: RazaoLido });

/** O pedaço do cliente do Prisma que a gravação usa (os testes passam um falso). */
export type BancoDaImportacao = {
  $transaction<T>(fn: (tx: TransacaoDaImportacao) => Promise<T>, opcoes?: { timeout?: number; maxWait?: number }): Promise<T>;
};
export type TransacaoDaImportacao = {
  dominioImportacao: {
    deleteMany(args: { where: Prisma.DominioImportacaoWhereInput }): Promise<{ count: number }>;
    create(args: { data: Prisma.DominioImportacaoUncheckedCreateInput; select: { id: true } }): Promise<{ id: string }>;
  };
  dominioBalanceteConta: { createMany(args: { data: Prisma.DominioBalanceteContaCreateManyInput[] }): Promise<{ count: number }> };
  dominioRazaoConta: { createMany(args: { data: Prisma.DominioRazaoContaCreateManyInput[] }): Promise<{ count: number }> };
  dominioRazaoLancamento: { createMany(args: { data: Prisma.DominioRazaoLancamentoCreateManyInput[] }): Promise<{ count: number }> };
};

const corta = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1) + "…" : t);

/** As ignoradas que cabem na importação: as primeiras e, depois delas, quantas mais houve. */
export function ignoradasParaGuardar(ignoradas: readonly Ignorada[]): Ignorada[] | null {
  if (!ignoradas.length) return null;
  const guardadas = ignoradas.slice(0, MAX_IGNORADAS_GUARDADAS);
  const resto = ignoradas.length - guardadas.length;
  if (resto > 0) guardadas.push({ onde: "e mais", motivo: `${resto} linha${resto > 1 ? "s" : ""} ignorada${resto > 1 ? "s" : ""}` });
  return guardadas;
}

async function emLotes<T>(itens: readonly T[], gravar: (lote: T[]) => Promise<unknown>) {
  for (let i = 0; i < itens.length; i += LOTE) await gravar(itens.slice(i, i + LOTE));
}

/**
 * Grava a importação. Reimportar a mesma empresa, competência e tipo substitui a anterior: apaga a
 * importação (as linhas vão junto, pela chave estrangeira em cascata) e grava a nova, tudo numa
 * transação — ou entra a nova inteira, ou fica a anterior como estava.
 */
export async function gravarImportacao(db: BancoDaImportacao, d: DadosDaImportacao): Promise<{ id: string; linhasLidas: number; substituiu: boolean }> {
  const chave = { tenantId: d.tenantId, companyId: d.companyId, competencia: d.competencia, tipo: d.tipo };
  const linhasLidas = d.tipo === "balancete" ? d.lido.contas.length : d.lido.lancamentos.length;
  return db.$transaction(async (tx) => {
    const { count } = await tx.dominioImportacao.deleteMany({ where: chave });
    const { id } = await tx.dominioImportacao.create({
      data: {
        ...chave,
        arquivoNome: corta(d.arquivoNome, 255),
        formato: d.formato,
        periodo: d.periodo,
        linhasLidas,
        ignoradas: (ignoradasParaGuardar(d.lido.ignoradas) ?? undefined) as Prisma.InputJsonValue | undefined,
        avisos: d.lido.avisos.length ? (d.lido.avisos.slice(0, 50) as Prisma.InputJsonValue) : undefined,
        importadoPorId: d.usuarioId,
      },
      select: { id: true },
    });
    if (d.tipo === "balancete") {
      await emLotes(
        d.lido.contas.map((c, ordem) => ({
          importacaoId: id,
          ordem,
          codigo: c.codigo ? corta(c.codigo, 30) : null,
          classificacao: corta(c.classificacao, 60),
          descricao: corta(c.descricao, 255),
          saldoAnterior: decimalDeCentavos(c.saldoAnterior),
          debito: decimalDeCentavos(c.debito),
          credito: decimalDeCentavos(c.credito),
          saldoAtual: decimalDeCentavos(c.saldoAtual),
        })),
        (data) => tx.dominioBalanceteConta.createMany({ data }),
      );
    } else {
      await emLotes(
        d.lido.contas.map((c, ordem) => ({
          importacaoId: id,
          ordem,
          codigo: corta(c.codigo, 30),
          classificacao: c.classificacao ? corta(c.classificacao, 60) : null,
          descricao: corta(c.descricao, 255),
          saldoAnterior: c.saldoAnterior === null ? null : decimalDeCentavos(c.saldoAnterior),
          totalDebito: decimalDeCentavos(c.totalDebito),
          totalCredito: decimalDeCentavos(c.totalCredito),
        })),
        (data) => tx.dominioRazaoConta.createMany({ data }),
      );
      await emLotes(
        d.lido.lancamentos.map((l, ordem) => ({
          importacaoId: id,
          ordem,
          contaCodigo: corta(l.contaCodigo, 30),
          data: new Date(`${l.data}T00:00:00.000Z`),
          lote: l.lote ? corta(l.lote, 30) : null,
          historico: corta(l.historico, 1000),
          contrapartida: l.contrapartida ? corta(l.contrapartida, 30) : null,
          debito: decimalDeCentavos(l.debito),
          credito: decimalDeCentavos(l.credito),
          saldo: l.saldo === null ? null : decimalDeCentavos(l.saldo),
        })),
        (data) => tx.dominioRazaoLancamento.createMany({ data }),
      );
    }
    return { id, linhasLidas, substituiu: count > 0 };
  }, OPCOES_DA_TRANSACAO);
}

/** `gravarImportacao` no banco de verdade. */
export function gravarImportacaoNoBanco(d: DadosDaImportacao) {
  return gravarImportacao(getPrisma() as unknown as BancoDaImportacao, d);
}

// ─── Consulta ───────────────────────────────────────────────────────────────

/** A empresa, se a pessoa a vê neste escritório; `null` fora do escritório ou inexistente. */
export async function empresaDoBalancete(ctx: AuthContext, companyId: string): Promise<{ id: string; nome: string } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(companyId)) return null;
  const c = await getPrisma().company.findFirst({ where: { ...(await scopedCompanyWhere(ctx)), id: companyId }, select: { id: true, name: true, displayName: true } });
  return c ? { id: c.id, nome: c.displayName || c.name } : null;
}

export type ImportacaoDaTela = {
  id: string;
  tipo: TipoDaImportacao;
  arquivoNome: string;
  periodo: string | null;
  linhasLidas: number;
  ignoradas: Ignorada[];
  avisos: string[];
  quando: Date;
  quem: string | null;
};

const listaDe = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** As importações (balancete e razão) da empresa na competência. */
export async function importacoesDaCompetencia(tenantId: string, companyId: string, competencia: string): Promise<Partial<Record<TipoDaImportacao, ImportacaoDaTela>>> {
  const prisma = getPrisma();
  const linhas = await prisma.dominioImportacao.findMany({
    where: { tenantId, companyId, competencia },
    select: { id: true, tipo: true, arquivoNome: true, periodo: true, linhasLidas: true, ignoradas: true, avisos: true, updatedAt: true, importadoPorId: true },
  });
  const ids = [...new Set(linhas.map((l) => l.importadoPorId).filter((x): x is string => !!x))];
  const pessoas = ids.length ? await prisma.user.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nome = new Map(pessoas.map((p) => [p.id, p.name]));
  const saida: Partial<Record<TipoDaImportacao, ImportacaoDaTela>> = {};
  for (const l of linhas) {
    if (l.tipo !== "balancete" && l.tipo !== "razao") continue;
    saida[l.tipo] = {
      id: l.id,
      tipo: l.tipo,
      arquivoNome: l.arquivoNome,
      periodo: l.periodo,
      linhasLidas: l.linhasLidas,
      ignoradas: listaDe<Ignorada>(l.ignoradas),
      avisos: listaDe<string>(l.avisos),
      quando: l.updatedAt,
      quem: l.importadoPorId ? (nome.get(l.importadoPorId) ?? null) : null,
    };
  }
  return saida;
}

/** As contas do balancete importado, na ordem do arquivo. */
export async function contasDoBalancete(importacaoId: string): Promise<ContaDoBalancete[]> {
  const linhas = await getPrisma().dominioBalanceteConta.findMany({ where: { importacaoId }, orderBy: { ordem: "asc" } });
  return linhas.map((c) => ({
    codigo: c.codigo,
    classificacao: c.classificacao,
    descricao: c.descricao,
    saldoAnterior: centavosDoDecimal(c.saldoAnterior),
    debito: centavosDoDecimal(c.debito),
    credito: centavosDoDecimal(c.credito),
    saldoAtual: centavosDoDecimal(c.saldoAtual),
  }));
}

/**
 * As contas do razão importado no formato do balancete, para a lista quando a competência só tem o
 * razão: o saldo atual é o anterior mais os débitos menos os créditos do mês.
 */
export async function contasDoRazaoComoBalancete(importacaoId: string): Promise<ContaDoBalancete[]> {
  const linhas = await getPrisma().dominioRazaoConta.findMany({ where: { importacaoId }, orderBy: { ordem: "asc" } });
  return linhas.map((c) => {
    const anterior = c.saldoAnterior === null ? 0 : centavosDoDecimal(c.saldoAnterior);
    const debito = centavosDoDecimal(c.totalDebito);
    const credito = centavosDoDecimal(c.totalCredito);
    return { codigo: c.codigo, classificacao: c.classificacao ?? "", descricao: c.descricao, saldoAnterior: anterior, debito, credito, saldoAtual: anterior + debito - credito };
  });
}

export type LancamentoDaTela = {
  data: string;
  lote: string | null;
  historico: string;
  contrapartida: string | null;
  /** A descrição da contrapartida, achada no razão ou no balancete da mesma competência. */
  contrapartidaDescricao: string | null;
  debito: number;
  credito: number;
  saldo: number | null;
};

export type RazaoDaConta = {
  codigo: string;
  classificacao: string | null;
  descricao: string;
  saldoAnterior: number | null;
  lancamentos: LancamentoDaTela[];
};

/**
 * O razão de uma conta na competência. A conta vem pela chave da tela (o código reduzido; sem ele, a
 * classificação, que se acha no razão). `null` quando o razão não tem a conta.
 */
export async function razaoDaConta(importacaoDoRazao: string, importacaoDoBalancete: string | null, chave: string): Promise<RazaoDaConta | null> {
  const prisma = getPrisma();
  const conta = await prisma.dominioRazaoConta.findFirst({
    where: { importacaoId: importacaoDoRazao, OR: [{ codigo: chave }, { classificacao: chave }] },
    orderBy: { ordem: "asc" },
  });
  if (!conta) return null;
  const lancamentos = await prisma.dominioRazaoLancamento.findMany({ where: { importacaoId: importacaoDoRazao, contaCodigo: conta.codigo }, orderBy: { ordem: "asc" } });
  const codigos = [...new Set(lancamentos.map((l) => l.contrapartida).filter((x): x is string => !!x))];
  const nomes = new Map<string, string>();
  if (codigos.length) {
    const [doRazao, doBalancete] = await Promise.all([
      prisma.dominioRazaoConta.findMany({ where: { importacaoId: importacaoDoRazao, codigo: { in: codigos } }, select: { codigo: true, descricao: true } }),
      importacaoDoBalancete
        ? prisma.dominioBalanceteConta.findMany({ where: { importacaoId: importacaoDoBalancete, codigo: { in: codigos } }, select: { codigo: true, descricao: true } })
        : [],
    ]);
    for (const c of doBalancete) if (c.codigo) nomes.set(c.codigo, c.descricao);
    for (const c of doRazao) nomes.set(c.codigo, c.descricao);
  }
  return {
    codigo: conta.codigo,
    classificacao: conta.classificacao,
    descricao: conta.descricao,
    saldoAnterior: conta.saldoAnterior === null ? null : centavosDoDecimal(conta.saldoAnterior),
    lancamentos: lancamentos.map((l) => ({
      data: l.data.toISOString().slice(0, 10),
      lote: l.lote,
      historico: l.historico,
      contrapartida: l.contrapartida,
      contrapartidaDescricao: l.contrapartida ? (nomes.get(l.contrapartida) ?? null) : null,
      debito: centavosDoDecimal(l.debito),
      credito: centavosDoDecimal(l.credito),
      saldo: l.saldo === null ? null : centavosDoDecimal(l.saldo),
    })),
  };
}
