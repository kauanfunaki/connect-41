// O lado do banco da EFD-Reinf (30/11/2026, funcionalidade-902): as NFS-e da
// empresa na competência, lidas do acervo de documentos fiscais, viram a
// apuração (./apuracao.ts); e o fechamento de cada série (R-2099 e R-4099)
// fica registrado com o recibo que a Receita devolveu.

import "server-only";
import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { apurarReinf, lerResumo, resumoDaSerie, type ApuracaoDaReinf, type NotaDoAcervo, type ResumoDaSerie, type SerieDaReinf } from "./apuracao";

/** Teto de notas lidas por competência: acima disso, a tela avisa em vez de ler pela metade sem dizer. */
export const TETO_DE_NOTAS = 5000;

export async function apuracaoDaCompetencia(
  tenantId: string,
  companyId: string,
  cnpj: string,
  competencia: string
): Promise<{ apuracao: ApuracaoDaReinf; truncada: boolean }> {
  const docs = await getPrisma().fiscalDocument.findMany({
    where: { tenantId, companyId, type: "NFSE", competence: competencia, removedAtOrigin: false },
    select: {
      id: true,
      number: true,
      series: true,
      issuedAt: true,
      issuerName: true,
      issuerDocument: true,
      recipientName: true,
      recipientDocument: true,
      amount: true,
      retentionsByTax: true,
      situation: true,
    },
    orderBy: [{ issuedAt: "asc" }, { id: "asc" }],
    take: TETO_DE_NOTAS + 1,
  });
  const truncada = docs.length > TETO_DE_NOTAS;
  const notas: NotaDoAcervo[] = docs.slice(0, TETO_DE_NOTAS).map((d) => ({
    id: d.id,
    numero: d.number,
    serie: d.series,
    emitidaEm: d.issuedAt.toISOString().slice(0, 10),
    prestador: { documento: d.issuerDocument, nome: d.issuerName },
    tomador: { documento: d.recipientDocument, nome: d.recipientName },
    brutoCentavos: d.amount === null ? null : centavosDeDecimal(d.amount),
    retencoes: d.retentionsByTax,
    cancelada: d.situation === "CANCELADA",
  }));
  return { apuracao: apurarReinf(cnpj, notas), truncada };
}

export type FechamentoNaTela = {
  id: string;
  serie: SerieDaReinf;
  recibo: string;
  enviadoEm: string;
  semMovimento: boolean;
  resumo: ResumoDaSerie | null;
  registradoPor: string | null;
  registradoEm: Date;
};

export async function fechamentosDaCompetencia(tenantId: string, companyId: string, competencia: string): Promise<Partial<Record<SerieDaReinf, FechamentoNaTela>>> {
  const prisma = getPrisma();
  const linhas = await prisma.fiscalReinfFechamento.findMany({
    where: { tenantId, companyId, competencia },
    select: { id: true, serie: true, recibo: true, enviadoEm: true, semMovimento: true, resumo: true, registradoPorId: true, createdAt: true },
  });
  const ids = [...new Set(linhas.map((l) => l.registradoPorId).filter((v): v is string => !!v))];
  const pessoas = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nomeDe = new Map(pessoas.map((u) => [u.id, u.name]));
  const r: Partial<Record<SerieDaReinf, FechamentoNaTela>> = {};
  for (const l of linhas) {
    if (l.serie !== "R2000" && l.serie !== "R4000") continue;
    r[l.serie] = {
      id: l.id,
      serie: l.serie,
      recibo: l.recibo,
      enviadoEm: l.enviadoEm,
      semMovimento: l.semMovimento,
      resumo: lerResumo(l.resumo),
      registradoPor: l.registradoPorId ? (nomeDe.get(l.registradoPorId) ?? null) : null,
      registradoEm: l.createdAt,
    };
  }
  return r;
}

/** Registra (ou corrige) o fechamento da série na competência, com a foto da apuração de agora. */
export async function registrarFechamento(p: {
  tenantId: string;
  userId: string;
  companyId: string;
  cnpj: string;
  serie: SerieDaReinf;
  competencia: string;
  recibo: string;
  enviadoEm: string;
  semMovimento: boolean;
}): Promise<{ id: string; resumo: ResumoDaSerie }> {
  const { apuracao } = await apuracaoDaCompetencia(p.tenantId, p.companyId, p.cnpj, p.competencia);
  const resumo = resumoDaSerie(apuracao, p.serie);
  const dados = { recibo: p.recibo, enviadoEm: p.enviadoEm, semMovimento: p.semMovimento, resumo, registradoPorId: p.userId };
  const r = await getPrisma().fiscalReinfFechamento.upsert({
    where: { tenantId_companyId_competencia_serie: { tenantId: p.tenantId, companyId: p.companyId, competencia: p.competencia, serie: p.serie } },
    create: { tenantId: p.tenantId, companyId: p.companyId, competencia: p.competencia, serie: p.serie, ...dados },
    update: dados,
    select: { id: true },
  });
  return { id: r.id, resumo };
}

/** Desfaz o registro do fechamento (a série foi reaberta na Receita, ou o registro foi por engano). */
export async function apagarFechamento(
  tenantId: string,
  id: string,
  escopoDaEmpresa: Prisma.CompanyWhereInput = {}
): Promise<{ companyId: string; competencia: string; serie: string; recibo: string } | null> {
  const prisma = getPrisma();
  const f = await prisma.fiscalReinfFechamento.findFirst({
    where: { id, tenantId, company: escopoDaEmpresa },
    select: { id: true, companyId: true, competencia: true, serie: true, recibo: true },
  });
  if (!f) return null;
  await prisma.fiscalReinfFechamento.delete({ where: { id: f.id } });
  return f;
}
