// A distribuição de lucros no banco (18/12/2026, FUN-1470).

import "server-only";
import { getPrisma } from "@/lib/prisma";
import { centavosDoDecimal, diaDoBanco } from "@/lib/contabil/telasDoContabil";
import { chaveDoSocio, PARAMETROS_DA_LEI, type PagamentoDeLucro, type ParametrosDaRetencao } from "./regras";

export async function parametrosDaRetencao(tenantId: string): Promise<ParametrosDaRetencao> {
  const p = await getPrisma().distribuicaoLucroParametro.findUnique({ where: { tenantId } });
  return p ? { limiteMensalCentavos: centavosDoDecimal(p.limiteMensal), aliquota: Number(p.aliquota.toString()) } : { ...PARAMETROS_DA_LEI };
}

export type PagamentoDaTela = PagamentoDeLucro & { partnerId: string | null; dataPagamento: string | null; observacao: string | null };

/** Os pagamentos da empresa num ano, do mais antigo ao mais novo. */
export async function pagamentosDoAno(tenantId: string, companyId: string, ano: number): Promise<PagamentoDaTela[]> {
  const linhas = await getPrisma().distribuicaoLucro.findMany({
    where: { tenantId, companyId, competencia: { startsWith: `${ano}-` } },
    orderBy: [{ competencia: "asc" }, { createdAt: "asc" }],
  });
  return linhas.map((l) => ({
    id: l.id,
    partnerId: l.partnerId,
    socioChave: chaveDoSocio(l),
    socioNome: l.socioNome,
    socioDocumento: l.socioDocumento,
    competencia: l.competencia,
    dataPagamento: l.dataPagamento ? diaDoBanco(l.dataPagamento) : null,
    valorCentavos: centavosDoDecimal(l.valor),
    foraDaRetencao: l.foraDaRetencao,
    observacao: l.observacao,
  }));
}

export async function limiteDoAno(tenantId: string, companyId: string, ano: number) {
  const l = await getPrisma().distribuicaoLucroLimite.findFirst({ where: { tenantId, companyId, ano } });
  return l ? { valorCentavos: centavosDoDecimal(l.valor), base: l.base, observacao: l.observacao } : null;
}

/** Os sócios do quadro societário: os de hoje e os que saíram no ano. */
export async function sociosDaEmpresa(tenantId: string, companyId: string, ano: number) {
  const inicioDoAno = new Date(Date.UTC(ano, 0, 1));
  return getPrisma().companyPartner.findMany({
    where: { tenantId, companyId, OR: [{ exitDate: null }, { exitDate: { gte: inicioDoAno } }] },
    select: { id: true, name: true, document: true, exitDate: true },
    orderBy: { name: "asc" },
  });
}
