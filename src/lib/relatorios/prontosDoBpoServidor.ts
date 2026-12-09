// A leitura do banco dos relatórios prontos do BPO (08/12/2026, MEL-1150).
// O cálculo é de `prontosDoBpo.ts`; aqui só o que o espelho do Omie e o acervo
// do Fiscal já guardam — nada é pedido ao Omie.

import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { canViewSector, type AuthContext } from "@/lib/auth/context";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { nomeExibicao } from "@/lib/companyName";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { leituraNoFoco } from "@/lib/empresas/focoServidor";
import { fimDoDia, inicioDoDia } from "@/lib/auditoria/dias";
import { MODULO_DA_TABELA_DINAMICA } from "./tabelaDinamica";
import type { NotaDoFaturamento, PedidoAFaturar, TipoDaNotaEmitida } from "./prontosDoBpo";

const dia = (d: Date | null) => (d ? saoPauloParts(d).dateKey : null);

export type EmpresaDaExportacao = { id: string; nome: string; cnpj: string | null };

/**
 * Quem exporta um relatório pronto e de qual empresa: o mesmo acesso da tela
 * (o setor do módulo dos Relatórios, ligado) e a empresa do endereço, do
 * escritório e dentro do foco — o arquivo sai pelo endereço, sem passar pela
 * tela. Uma empresa por vez, como a tela.
 */
export async function empresaDaExportacao(
  ctx: AuthContext,
  empresa: string | null
): Promise<{ ok: true; empresa: EmpresaDaExportacao } | { ok: false; status: 400 | 403 | 404; erro: string }> {
  const naoAchou = { ok: false as const, status: 404 as const, erro: "Não encontrado" };
  if (!ctx.tenantId) return naoAchou;
  const setores = await setoresDoModulo(ctx.tenantId, MODULO_DA_TABELA_DINAMICA);
  if (!setores || !canViewSector(ctx, setores) || !(await isModuleEnabled(ctx.tenantId, MODULO_DA_TABELA_DINAMICA))) return naoAchou;
  if (!empresa) return { ok: false, status: 400, erro: "Escolha a empresa antes de exportar." };
  const noFoco = await leituraNoFoco(ctx, empresa);
  if (!noFoco.ok) return { ok: false, status: 403, erro: noFoco.erro };
  if (!noFoco.empresaId) return { ok: false, status: 400, erro: "O relatório é de uma empresa por vez." };
  const c = await getPrisma().company.findFirst({
    where: { id: noFoco.empresaId, tenantId: ctx.tenantId },
    select: { id: true, name: true, displayName: true, cnpj: true },
  });
  return c ? { ok: true, empresa: { id: c.id, nome: nomeExibicao(c), cnpj: c.cnpj } } : naoAchou;
}

export type PedidosDoRelatorio = {
  pedidos: PedidoAFaturar[];
  /** As etapas de faturamento da empresa no Omie, na ordem do código. */
  etapas: { codigo: string; nome: string }[];
  /** Quando os pedidos foram lidos do Omie pela última vez; nulo, nunca. */
  lidosEm: Date | null;
};

/** Os pedidos de venda em aberto da empresa, como a última leitura do Omie os guardou. */
export async function pedidosDoRelatorio(tenantId: string, companyId: string): Promise<PedidosDoRelatorio> {
  const prisma = getPrisma();
  const [pedidos, etapas] = await Promise.all([
    prisma.salesOrder.findMany({
      where: { tenantId, companyId },
      select: {
        id: true,
        number: true,
        customerName: true,
        stageCode: true,
        forecastDate: true,
        includedDate: true,
        totalAmount: true,
        installments: true,
        fetchedAt: true,
      },
    }),
    prisma.omieOrderStage.findMany({ where: { tenantId, companyId }, select: { code: true, name: true }, orderBy: { code: "asc" } }),
  ]);
  return {
    pedidos: pedidos.map((p) => ({
      id: p.id,
      numero: p.number,
      cliente: p.customerName,
      etapaCodigo: p.stageCode,
      inclusao: dia(p.includedDate),
      previsao: dia(p.forecastDate),
      totalCentavos: centavosDeDecimal(p.totalAmount),
      parcelas: p.installments,
    })),
    etapas: etapas.map((e) => ({ codigo: e.code, nome: e.name })),
    lidosEm: pedidos.reduce<Date | null>((a, p) => (a === null || p.fetchedAt > a ? p.fetchedAt : a), null),
  };
}

/** Teto das notas de um fechamento: um ano de uma empresa que emite muito cabe. */
export const LIMITE_DE_NOTAS = 5000;

/**
 * As notas que a empresa emitiu de `de` a `ate` (dias "AAAA-MM-DD" de São
 * Paulo, pela emissão, desde 09/12/2026, MEL-1291; era a competência) — as do
 * acervo em que ela é a emitente, de NF-e, NFC-e e NFS-e, autorizadas e
 * canceladas (o cálculo separa).
 */
export async function notasDoFaturamento(p: {
  tenantId: string;
  companyId: string;
  cnpj: string;
  de: string;
  ate: string;
  tipo: TipoDaNotaEmitida | null;
}): Promise<{ notas: NotaDoFaturamento[]; limitada: boolean }> {
  const linhas = await getPrisma().fiscalDocument.findMany({
    where: {
      tenantId: p.tenantId,
      companyId: p.companyId,
      issuedAt: { gte: inicioDoDia(p.de), lt: fimDoDia(p.ate) },
      issuerDocument: p.cnpj.replace(/\D/g, ""),
      removedAtOrigin: false,
      type: p.tipo ? p.tipo : { in: ["NFE", "NFCE", "NFSE"] },
    },
    select: { id: true, type: true, number: true, series: true, recipientName: true, issuedAt: true, amount: true, situation: true, cfops: true },
    orderBy: [{ issuedAt: "asc" }, { id: "asc" }],
    take: LIMITE_DE_NOTAS + 1,
  });
  return {
    notas: linhas.slice(0, LIMITE_DE_NOTAS).map((d) => ({
      id: d.id,
      tipo: d.type as TipoDaNotaEmitida,
      numero: d.number,
      serie: d.series,
      emissao: saoPauloParts(d.issuedAt).dateKey,
      cliente: d.recipientName,
      cfops: d.cfops,
      situacao: d.situation,
      centavos: d.amount === null ? null : centavosDeDecimal(d.amount),
    })),
    limitada: linhas.length > LIMITE_DE_NOTAS,
  };
}
