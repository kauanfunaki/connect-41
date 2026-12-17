"use server";

// Ações do preço por item até 2033 (17/12/2026, FUN-1434): salvar e excluir a
// simulação (nível "agir" no módulo da calculadora) e a planilha, que só
// calcula com o que vem da tela (basta ver o módulo).

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { MODULO_DA_CALCULADORA } from "@/lib/tributario/calculadora/regras";
import { ROTA_DOS_PRECOS, simulacaoSchema } from "@/lib/tributario/calculadora/precoPorItem";
import {
  apagarSimulacaoDePreco,
  gravarSimulacaoDePreco,
  lerArquivoDePrecos,
  montarPlanilhaDoPreco,
  type ArquivoDoPreco,
  type LeituraDaPlanilha,
} from "@/lib/tributario/calculadora/precoPorItemServidor";

const SESSAO_EXPIRADA = "Sessão expirada. Entre de novo.";
const SEM_ACESSO = "Você não tem acesso à Calculadora da reforma.";
const SEM_PERMISSAO = "Você pode simular, mas não pode guardar ou excluir simulações.";

export async function salvarSimulacaoDePreco(entrada: {
  id: unknown;
  revisao: unknown;
  nome: unknown;
  companyId: unknown;
  dados: unknown;
}): Promise<{ error: string } | { ok: true; id: string; revisao: number }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: SESSAO_EXPIRADA };
  if (!(await podeNoModulo(ctx, MODULO_DA_CALCULADORA, "agir"))) return { error: SEM_PERMISSAO };

  const nome = typeof entrada.nome === "string" ? entrada.nome.trim() : "";
  if (!nome) return { error: "Dê um nome à simulação." };
  if (nome.length > 160) return { error: "O nome vai até 160 letras." };
  const id = typeof entrada.id === "string" && entrada.id ? entrada.id : null;
  const revisao = Number(entrada.revisao);
  if (id && !Number.isInteger(revisao)) return { error: "Simulação inválida." };
  const dados = simulacaoSchema.safeParse(entrada.dados);
  if (!dados.success) return { error: "Confira os campos da empresa e dos itens antes de salvar." };
  if (dados.data.itens.length === 0) return { error: "Adicione ao menos um item antes de salvar." };

  const companyId = typeof entrada.companyId === "string" && entrada.companyId ? entrada.companyId : null;
  const r = await gravarSimulacaoDePreco(ctx.tenantId, ctx.userId, { id, revisao, nome, companyId, dados: dados.data });
  if (!r.ok) return { error: r.error };

  const trilha = { tenantId: ctx.tenantId, userId: ctx.userId, entityType: "SimulacaoDePreco", entityId: r.id, metadata: { nome, itens: dados.data.itens.length } };
  if (id) await logAudit({ ...trilha, action: "fiscal.simulacao_de_preco.salvar" });
  else await logAudit({ ...trilha, action: "fiscal.simulacao_de_preco.criar" });
  revalidatePath(ROTA_DOS_PRECOS);
  return { ok: true, id: r.id, revisao: r.revisao };
}

export async function excluirSimulacaoDePreco(id: string, revisao: number): Promise<{ error: string } | { ok: true }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: SESSAO_EXPIRADA };
  if (!(await podeNoModulo(ctx, MODULO_DA_CALCULADORA, "agir"))) return { error: SEM_PERMISSAO };
  if (typeof id !== "string" || !id || !Number.isInteger(revisao)) return { error: "Simulação inválida." };

  const r = await apagarSimulacaoDePreco(ctx.tenantId, id, revisao);
  if (!r.ok) return { error: r.error };
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "fiscal.simulacao_de_preco.excluir",
    entityType: "SimulacaoDePreco",
    entityId: id,
    metadata: { nome: r.nome },
  });
  revalidatePath(ROTA_DOS_PRECOS);
  return { ok: true };
}

/** O Excel: com `dados`, o resultado; com `null`, o modelo para preencher. */
export async function baixarPlanilhaDePrecos(dados: unknown): Promise<ArquivoDoPreco> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: SESSAO_EXPIRADA };
  if (!(await podeNoModulo(ctx, MODULO_DA_CALCULADORA, "ver"))) return { error: SEM_ACESSO };
  const r = await montarPlanilhaDoPreco(dados);
  if ("ok" in r && dados !== null) {
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "fiscal.exportacao.simulacao_de_preco", metadata: { formato: "xlsx", arquivo: r.nome } });
  }
  return r;
}

export async function lerPlanilhaDaEquipe(form: FormData): Promise<LeituraDaPlanilha> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: SESSAO_EXPIRADA };
  if (!(await podeNoModulo(ctx, MODULO_DA_CALCULADORA, "ver"))) return { error: SEM_ACESSO };
  return lerArquivoDePrecos(form);
}
