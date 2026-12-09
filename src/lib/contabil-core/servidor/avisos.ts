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

/**
 * Código reduzido repetido (09/12/2026). O reduzido é o código que o Domínio usa: duas contas com o mesmo
 * número caem na mesma conta lá. O original deixava repetir sem dizer nada; aqui avisa e pede confirmação.
 * `contaId` é a conta em edição, que não conta contra ela mesma.
 */
export async function avisoDeReduzidoRepetido(tenantId: string, empresaId: string, contaNumero: number | null, contaId: string | null): Promise<string | null> {
  if (contaNumero === null) return null;
  const outras = await getPrisma().corePlanoConta.findMany({
    where: { tenantId, empresaId, contaNumero, deletedAt: null, ...(contaId ? { id: { not: contaId } } : {}) },
    select: { codigo: true, descricao: true },
    orderBy: { codigo: "asc" },
    take: 3,
  });
  if (!outras.length) return null;
  const quais = outras.map((c) => `${c.codigo} · ${c.descricao}`).join("; ");
  return `O código reduzido ${contaNumero} já é usado por ${outras.length > 1 ? "estas contas" : "esta conta"}: ${quais}. No Domínio, os lançamentos das duas caem na mesma conta. Confira o número no plano do Domínio.`;
}

/**
 * Conta contábil do banco fora do Ativo analítico (09/12/2026). A conta do banco é a perna fixa de todo
 * lançamento do extrato: se for de outro grupo (uma despesa, um passivo) ou sintética (que não recebe
 * lançamento no Domínio), o saldo do banco some do balanço. O original aceitava qualquer conta; aqui avisa.
 */
export async function avisoDeContaDoBancoForaDoAtivo(tenantId: string, empresaId: string, contaId: string | null): Promise<string | null> {
  if (!contaId) return null;
  const conta = await getPrisma().corePlanoConta.findFirst({
    where: { id: contaId, tenantId, empresaId, deletedAt: null },
    select: { codigo: true, descricao: true, tipo: true, tipoSa: true },
  });
  if (!conta) return null;
  const nome = `${conta.codigo} · ${conta.descricao}`;
  if (conta.tipo !== "ativo") {
    return `A conta ${nome} não é do Ativo. A conta do banco entra em todo lançamento do extrato, e o saldo do banco ficaria fora do grupo Disponível no balanço. Escolha uma conta do Ativo (ex.: 1.1.1.02 Bancos conta movimento).`;
  }
  if (conta.tipoSa === "S") {
    return `A conta ${nome} é sintética (agrupa outras contas). O Domínio não aceita lançamento em conta sintética: escolha a conta analítica do banco, embaixo dela.`;
  }
  return null;
}
