// A carteira no banco (17/12/2026, FUN-1429): o registro da entrada e da saída
// quando a situação da empresa muda, e a leitura para as telas.

import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import { SO_EMPRESA_DE_VERDADE } from "@/lib/demonstracao/marca";
import { hojeEmBrasilia } from "@/lib/honorarios/contrato/regras";
import { honorarioEm, movimentoDaTroca, periodosDoCliente, type EmpresaDaCarteira, type Movimento } from "./clientes";

const paraBanco = (dia: string) => new Date(`${dia}T00:00:00Z`);
const doBanco = (d: Date) => d.toISOString().slice(0, 10);

export type TrocaDeSituacao = {
  tenantId: string;
  userId: string | null;
  companyId: string;
  antes: string | null;
  depois: string;
  /** "AAAA-MM-DD"; sem ela, hoje. */
  data?: string | null;
  motivo?: string | null;
  observacao?: string | null;
};

/**
 * Grava a entrada ou a saída, na mesma transação da troca de situação. Desfazer
 * no mesmo dia (inativou por engano e voltou) apaga o registro do dia, em vez de
 * contar uma saída e uma entrada que não houve.
 */
export async function registrarTrocaDeSituacao(tx: Prisma.TransactionClient, t: TrocaDeSituacao): Promise<void> {
  const tipo = movimentoDaTroca(t.antes, t.depois);
  if (!tipo) return;
  const hoje = hojeEmBrasilia();
  const ultimo = await tx.companyMovement.findFirst({ where: { companyId: t.companyId, tenantId: t.tenantId }, orderBy: [{ data: "desc" }, { createdAt: "desc" }], select: { id: true, tipo: true, createdAt: true } });
  if (ultimo && ultimo.tipo !== tipo && hojeEmBrasilia(ultimo.createdAt) === hoje) {
    await tx.companyMovement.deleteMany({ where: { id: ultimo.id, tenantId: t.tenantId } });
    return;
  }
  await tx.companyMovement.create({
    data: {
      tenantId: t.tenantId,
      companyId: t.companyId,
      tipo,
      data: paraBanco(t.data ?? hoje),
      motivo: tipo === "saida" ? t.motivo ?? null : null,
      observacao: tipo === "saida" ? t.observacao?.slice(0, 500) || null : null,
      registradoPorId: t.userId,
    },
  });
}

/**
 * As empresas da carteira, com tudo o que as contas pedem. Ficam de fora a do
 * próprio escritório, as de demonstração e os prospectos que nunca entraram.
 */
export async function carteiraDoEscritorio(tenantId: string): Promise<(EmpresaDaCarteira & { number: number; logoUrl: string | null })[]> {
  const lista = await getPrisma().company.findMany({
    where: { tenantId, isOfficeCompany: false, ...SO_EMPRESA_DE_VERDADE, OR: [{ status: { not: "PROSPECT" } }, { movimentosDaCarteira: { some: {} } }] },
    select: {
      id: true,
      number: true,
      name: true,
      displayName: true,
      logoUrl: true,
      status: true,
      services: { select: { startDate: true } },
      honorarioContrato: { select: { inicioEm: true, vigencias: { select: { valor: true, desde: true } } } },
      movimentosDaCarteira: { select: { tipo: true, data: true } },
    },
  });
  return lista.map((e) => {
    const inicios = [...e.services.map((s) => s.startDate), e.honorarioContrato?.inicioEm ?? null].filter((d): d is Date => d !== null).map(doBanco).sort();
    return {
      id: e.id,
      number: e.number,
      nome: nomeExibicao(e),
      logoUrl: e.logoUrl,
      ativa: e.status === "ACTIVE",
      inicio: inicios[0] ?? null,
      movimentos: e.movimentosDaCarteira.map((m): Movimento => ({ tipo: m.tipo === "entrada" ? "entrada" : "saida", data: doBanco(m.data) })),
      vigencias: (e.honorarioContrato?.vigencias ?? []).map((v) => ({ valor: Number(v.valor), desde: doBanco(v.desde) })),
    };
  });
}

export type LinhaDaMovimentacao = {
  companyId: string;
  movimentoId: string | null;
  nome: string;
  logoUrl: string | null;
  tipo: "entrada" | "saida";
  /** Nulo: a empresa está fora e ninguém informou quando saiu. */
  data: string | null;
  /** Na saída, desde quando era cliente. */
  desde: string | null;
  honorario: number | null;
  motivo: string | null;
  observacao: string | null;
};

/** As entradas e saídas no período, e as saídas a completar (sem data ou sem motivo), de qualquer época. */
export async function movimentacaoDaCarteira(tenantId: string, carteira: readonly (EmpresaDaCarteira & { logoUrl: string | null })[], de: string, ate: string) {
  const registros = await getPrisma().companyMovement.findMany({
    where: { tenantId, OR: [{ data: { gte: paraBanco(de), lte: paraBanco(ate) } }, { tipo: "saida", motivo: null }] },
    select: { id: true, companyId: true, tipo: true, data: true, motivo: true, observacao: true },
  });
  const porEmpresa = new Map(carteira.map((e) => [e.id, e]));
  const linhas: LinhaDaMovimentacao[] = [];
  const faltaMotivo: LinhaDaMovimentacao[] = [];
  for (const r of registros) {
    const e = porEmpresa.get(r.companyId);
    if (!e) continue;
    const data = doBanco(r.data);
    const saida = r.tipo === "saida";
    const linha: LinhaDaMovimentacao = {
      companyId: e.id,
      movimentoId: r.id,
      nome: e.nome,
      logoUrl: e.logoUrl,
      tipo: saida ? "saida" : "entrada",
      data,
      desde: saida ? periodosDoCliente(e).find((p) => p.ate === data)?.de ?? null : null,
      honorario: honorarioEm(e.vigencias, saida ? data : ate),
      motivo: r.motivo,
      observacao: r.observacao,
    };
    if (data >= de && data <= ate) linhas.push(linha);
    if (saida && !r.motivo) faltaMotivo.push(linha);
  }
  const semData = carteira
    .filter((e) => !e.ativa && [...e.movimentos].sort((a, b) => a.data.localeCompare(b.data)).at(-1)?.tipo !== "saida")
    .map((e): LinhaDaMovimentacao => ({ companyId: e.id, movimentoId: null, nome: e.nome, logoUrl: e.logoUrl, tipo: "saida", data: null, desde: e.inicio, honorario: honorarioEm(e.vigencias, ate), motivo: null, observacao: null }));
  const maisNova = (a: LinhaDaMovimentacao, b: LinhaDaMovimentacao) => (b.data ?? "").localeCompare(a.data ?? "") || a.nome.localeCompare(b.nome, "pt-BR");
  return { linhas: linhas.sort(maisNova), aCompletar: [...faltaMotivo.sort(maisNova), ...semData.sort(maisNova)] };
}
