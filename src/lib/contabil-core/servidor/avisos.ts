import "server-only";

// Os avisos do Contábil Core que dependem do banco de dados (09/12/2026). O padrão está em `../avisos.ts`.

import { getPrisma } from "@/lib/prisma";
import { rotuloDaAgencia } from "../tela";

/** O escopo das contas bancárias: as transações escolhidas, uma conta bancária, ou todas as da empresa. */
export type EscopoDoBanco = { transacaoIds?: readonly string[]; agenciaId?: string | null };

/**
 * D e C na mesma conta (09/12/2026). Classificar uma transação na conta contábil do próprio banco gera
 * débito e crédito na mesma conta (D 1.1.1.02 / C 1.1.1.02): o Domínio recebe uma linha que não move
 * nada e o lançamento de verdade some. O original deixa; aqui avisa e pede confirmação.
 */
export async function avisoDeContaDoBanco(tenantId: string, empresaId: string, contaIds: readonly string[], escopo: EscopoDoBanco): Promise<string | null> {
  if (!contaIds.length) return null;
  const prisma = getPrisma();
  let agenciaIds: string[] | null = null;
  if (escopo.transacaoIds?.length) {
    const ts = await prisma.coreTransacao.findMany({ where: { tenantId, empresaId, id: { in: [...escopo.transacaoIds] } }, select: { agenciaId: true }, distinct: ["agenciaId"] });
    agenciaIds = ts.map((t) => t.agenciaId);
  } else if (escopo.agenciaId) agenciaIds = [escopo.agenciaId];
  const agencias = await prisma.coreAgencia.findMany({
    where: { tenantId, empresaId, deletedAt: null, contaContabilId: { in: [...contaIds] }, ...(agenciaIds ? { id: { in: agenciaIds } } : {}) },
    select: { bancoSigla: true, agencia: true, numero: true, digito: true, contaContabil: { select: { codigo: true, descricao: true } } },
  });
  const a = agencias[0];
  if (!a?.contaContabil) return null;
  const conta = `${a.contaContabil.codigo} · ${a.contaContabil.descricao}`;
  return (
    `A conta ${conta} é a conta contábil do banco ${rotuloDaAgencia(a)}: o lançamento sairia com débito e crédito ` +
    `na mesma conta, e o Domínio receberia uma linha que não movimenta nada. Escolha a conta da contrapartida ` +
    `(a despesa, a receita, o fornecedor ou o cliente), ou confirme se é isso mesmo.`
  );
}
