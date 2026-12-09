// Os rascunhos da Nova NFS-e no banco (09/12/2026, MEL-1292). As regras puras
// — o que se guarda, a leitura defensiva, a conferência — estão em
// ./rascunhoDaNfse.ts; quem pode, nas ações da tela (quem emite pela empresa).
//
// Todo acesso vai com o `tenantId` e o `companyId` juntos do id: o id de um
// rascunho de outro escritório, ou de outra empresa, não acha nada.

import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { decimalDeCentavos } from "@/lib/financeiro/manual";
import { lerConteudoDoRascunho, MAXIMO_DE_RASCUNHOS, type RascunhoDaNfse, type RascunhoParaGravar } from "./rascunhoDaNfse";

/** Os rascunhos da empresa, o salvo por último primeiro. */
export async function listarRascunhos(tenantId: string, companyId: string): Promise<RascunhoDaNfse[]> {
  const prisma = getPrisma();
  const linhas = await prisma.omieNfseRascunho.findMany({
    where: { tenantId, companyId },
    orderBy: { updatedAt: "desc" },
    take: MAXIMO_DE_RASCUNHOS,
  });
  const ids = [...new Set(linhas.map((l) => l.atualizadoPorId))];
  const pessoas = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nome = new Map(pessoas.map((u) => [u.id, u.name]));
  return linhas.map((l) => {
    const conteudo = lerConteudoDoRascunho(l.conteudo);
    return {
      id: l.id,
      campos: conteudo.campos,
      opcoes: conteudo.opcoes,
      tomadorNome: l.tomadorNome,
      servicoDescricao: l.servicoDescricao,
      valorCentavos: l.valor === null ? null : centavosDeDecimal(l.valor),
      atualizadoEm: l.updatedAt,
      atualizadoPor: nome.get(l.atualizadoPorId) ?? "—",
    };
  });
}

/**
 * Grava o rascunho: o novo, ou por cima do que foi retomado. O retomado que
 * outra pessoa excluiu nesse meio-tempo vira um rascunho novo — o
 * preenchimento não se perde.
 */
export async function salvarRascunho(p: {
  tenantId: string;
  companyId: string;
  userId: string;
  rascunhoId: string | null;
  rascunho: RascunhoParaGravar;
}): Promise<{ ok: true; id: string; novo: boolean; atualizadoEm: Date } | { ok: false; erro: string }> {
  const prisma = getPrisma();
  const dados = {
    tomadorNome: p.rascunho.tomadorNome,
    servicoDescricao: p.rascunho.servicoDescricao,
    valor: p.rascunho.valorCentavos === null ? null : decimalDeCentavos(p.rascunho.valorCentavos),
    conteudo: p.rascunho.conteudo as unknown as Prisma.InputJsonValue,
    atualizadoPorId: p.userId,
  };
  if (p.rascunhoId) {
    const r = await prisma.omieNfseRascunho.updateMany({ where: { id: p.rascunhoId, tenantId: p.tenantId, companyId: p.companyId }, data: dados });
    if (r.count > 0) return { ok: true, id: p.rascunhoId, novo: false, atualizadoEm: new Date() };
  }
  const quantos = await prisma.omieNfseRascunho.count({ where: { tenantId: p.tenantId, companyId: p.companyId } });
  if (quantos >= MAXIMO_DE_RASCUNHOS) {
    return { ok: false, erro: `A empresa já tem ${MAXIMO_DE_RASCUNHOS} rascunhos de NFS-e. Exclua os que não servem mais antes de salvar outro.` };
  }
  const criado = await prisma.omieNfseRascunho.create({
    data: { tenantId: p.tenantId, companyId: p.companyId, criadoPorId: p.userId, ...dados },
    select: { id: true, updatedAt: true },
  });
  return { ok: true, id: criado.id, novo: true, atualizadoEm: criado.updatedAt };
}

/** A empresa do rascunho, para as ações conferirem o foco antes de excluir. */
export async function empresaDoRascunho(tenantId: string, rascunhoId: string): Promise<{ companyId: string; tomadorNome: string | null } | null> {
  if (!rascunhoId) return null;
  return getPrisma().omieNfseRascunho.findFirst({ where: { id: rascunhoId, tenantId }, select: { companyId: true, tomadorNome: true } });
}

/** Exclui o rascunho. Volta quantos saíram (0: já não existia). */
export async function excluirRascunho(tenantId: string, companyId: string, rascunhoId: string): Promise<number> {
  const r = await getPrisma().omieNfseRascunho.deleteMany({ where: { id: rascunhoId, tenantId, companyId } });
  return r.count;
}
