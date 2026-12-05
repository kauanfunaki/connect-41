// A tela NFS-e do Fiscal no modo motor (04/12/2026, MIG-1056 fase 3).
//
// - Resumo: `GET /nfse/resumo` (API-CONNECT §11.1.6), da raiz inteira.
// - Notas e retenções: o acervo do Connect (`FiscalDocument` do tipo NFS-e),
//   nas empresas da raiz que a pessoa vê. Sempre por competência (Notas) ou
//   por um período de até doze meses (Retenções): as duas consultas andam no
//   índice (tenant, empresa, competência).
// As regras (sentido, somas, período) estão em `../nfse.ts`.

import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { whereDoFiltro } from "@/lib/fiscal/data";
import type { AlcanceFiscal } from "@/lib/fiscal/alcance";
import type { ResumoNfse } from "@/lib/sped/telasDoMotor";
import { doMotor, type Leitura } from "../leitura";
import { buscaDasNotas, retencoesPorCompetencia, SENTIDOS_DA_NFSE, type LinhaDeRetencao, type PeriodoDasRetencoes, type SentidoDaNfse } from "../nfse";
import { falha, inteiroDaUrl, MODULO, opcaoDaUrl, podeLer, SEM_PERMISSAO, type Params, type TelaDeLeitura } from "./comum";
import { param } from "../url";

const POR_PAGINA = 50;
/** Teto das notas lidas para as retenções: acima disso a tela avisa, em vez de somar pela metade sem dizer. */
export const TETO_DAS_RETENCOES = 20000;

/** As empresas da raiz que a pessoa vê: o alcance das leituras do acervo. */
function alcanceDaRaiz(tela: TelaDeLeitura): AlcanceFiscal {
  return { tipo: "EMPRESAS", tenantId: tela.ctx.tenantId, companyIds: [...new Set(tela.mapa.visiveis.map((e) => e.companyId))] };
}

export async function carregarResumoNfse(tela: TelaDeLeitura): Promise<Leitura<ResumoNfse> | null> {
  const { contexto, motor } = tela;
  if (!contexto || !podeLer(tela, MODULO.documentos)) return null;
  return doMotor(() => motor.cliente.resumoNfse(contexto.raiz));
}

/** O sentido em `where`: prestador da raiz é saída; tomador da raiz, entrada (ver `sentidoDaNota`). */
export function whereDoSentido(raiz: string, sentido: SentidoDaNfse): Prisma.FiscalDocumentWhereInput {
  const prestadorDaRaiz: Prisma.FiscalDocumentWhereInput = { issuerDocument: { startsWith: raiz } };
  if (sentido === "saida") return prestadorDaRaiz;
  if (sentido === "entrada") return { NOT: prestadorDaRaiz, recipientDocument: { startsWith: raiz } };
  return { NOT: prestadorDaRaiz, OR: [{ recipientDocument: null }, { NOT: { recipientDocument: { startsWith: raiz } } }] };
}

export type NotaDaNfse = {
  id: string;
  numero: string;
  emitidaEm: Date;
  prestador: { nome: string; documento: string };
  tomador: { nome: string | null; documento: string | null };
  valor: string | null;
  xml: boolean;
  cancelada: boolean;
};

export type NotasDaNfse = { notas: NotaDaNfse[]; total: number; pagina: number; temProxima: boolean; porPagina: number; sentido: SentidoDaNfse | undefined; busca: string };

/** A aba Notas: as NFS-e da competência, com sentido e busca (número, nome ou CNPJ) da URL. */
export async function carregarNotasNfse(tela: TelaDeLeitura, params: Params): Promise<Leitura<NotasDaNfse>> {
  if (!podeLer(tela, MODULO.documentos)) return falha(SEM_PERMISSAO, "sem_permissao", 403);
  const { contexto } = tela;
  if (!contexto || !tela.ctx.tenantId) return falha("Nenhuma raiz de CNPJ liberada.");
  const sentido = opcaoDaUrl(params, "sentido", SENTIDOS_DA_NFSE);
  const pagina = inteiroDaUrl(params, "pagina") ?? 1;
  const busca = buscaDasNotas(param(params, "q"));
  const base = whereDoFiltro(alcanceDaRaiz(tela), { tipo: "NFSE", competencia: contexto.competencia, ...(busca && "texto" in busca ? { busca: busca.texto } : {}) });
  const where: Prisma.FiscalDocumentWhereInput = { AND: [
    base,
    ...(sentido ? [whereDoSentido(contexto.raiz, sentido)] : []),
    ...(busca && "cnpj" in busca ? [{ OR: [{ issuerDocument: busca.cnpj }, { recipientDocument: busca.cnpj }] }] : []),
  ] };
  try {
    const prisma = getPrisma();
    const [linhas, total] = await Promise.all([
      prisma.fiscalDocument.findMany({
        where,
        orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
        skip: (pagina - 1) * POR_PAGINA,
        take: POR_PAGINA + 1,
        select: { id: true, number: true, issuedAt: true, issuerName: true, issuerDocument: true, recipientName: true, recipientDocument: true, amount: true, renderizavel: true, situation: true },
      }),
      prisma.fiscalDocument.count({ where }),
    ]);
    return { dados: {
      notas: linhas.slice(0, POR_PAGINA).map((d) => ({
        id: d.id, numero: d.number, emitidaEm: d.issuedAt,
        prestador: { nome: d.issuerName, documento: d.issuerDocument },
        tomador: { nome: d.recipientName, documento: d.recipientDocument },
        valor: d.amount === null ? null : d.amount.toString(),
        xml: d.renderizavel,
        cancelada: d.situation === "CANCELADA",
      })),
      total, pagina, temProxima: linhas.length > POR_PAGINA, porPagina: POR_PAGINA, sentido, busca: param(params, "q")?.trim() ?? "",
    }, erro: null };
  } catch (err) {
    console.error("[fiscal/motor/nfse] notas", err);
    return falha("Não foi possível ler as NFS-e do acervo do Connect.");
  }
}

export type RetencoesDaNfse = { linhas: LinhaDeRetencao[]; truncada: boolean; lidas: number };

/** A aba Retenções e a planilha: as NFS-e do período, somadas por competência e sentido. */
export async function carregarRetencoesNfse(tela: TelaDeLeitura, periodo: PeriodoDasRetencoes): Promise<Leitura<RetencoesDaNfse>> {
  if (!podeLer(tela, MODULO.documentos)) return falha(SEM_PERMISSAO, "sem_permissao", 403);
  const { contexto } = tela;
  if (!contexto || !tela.ctx.tenantId) return falha("Nenhuma raiz de CNPJ liberada.");
  if (periodo.erro) return falha(periodo.erro, "parametro_invalido", 422);
  try {
    const docs = await getPrisma().fiscalDocument.findMany({
      where: { AND: [whereDoFiltro(alcanceDaRaiz(tela), { tipo: "NFSE" }), { competence: { gte: periodo.de, lte: periodo.ate } }] },
      select: { competence: true, issuerDocument: true, recipientDocument: true, retentionsByTax: true, origin: true, situation: true },
      orderBy: [{ competence: "asc" }, { id: "asc" }],
      take: TETO_DAS_RETENCOES + 1,
    });
    const lidas = docs.slice(0, TETO_DAS_RETENCOES);
    return { dados: {
      linhas: retencoesPorCompetencia(contexto.raiz, lidas.map((d) => ({
        competencia: d.competence, prestador: d.issuerDocument, tomador: d.recipientDocument,
        retencoes: d.retentionsByTax, origem: d.origin, cancelada: d.situation === "CANCELADA",
      }))),
      truncada: docs.length > TETO_DAS_RETENCOES,
      lidas: lidas.length,
    }, erro: null };
  } catch (err) {
    console.error("[fiscal/motor/nfse] retenções", err);
    return falha("Não foi possível ler as retenções no acervo do Connect.");
  }
}
