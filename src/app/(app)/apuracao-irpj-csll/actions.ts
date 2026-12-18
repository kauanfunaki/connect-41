"use server";

// Ações da apuração de IRPJ e CSLL (18/12/2026, FUN-900): ler os dados do
// trimestre (receita sugerida pelo acervo, trimestres anteriores, apuração
// salva) e gravar a apuração. Gravar confere o módulo no nível "agir", valida
// a entrada e recalcula no servidor; vai para a auditoria. Nada é enviado à
// Receita e nenhum DARF oficial é gerado.

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { validarEntrada } from "@/lib/apuracao-irpj-csll/entrada";
import { MODULO_DA_APURACAO, ROTA_DA_APURACAO, ehTrimestre, rotuloDoPeriodo } from "@/lib/apuracao-irpj-csll/parametros";
import { dadosDoTrimestre, empresaDaApuracao, gravarApuracao, type DadosDoTrimestre } from "@/lib/apuracao-irpj-csll/servidor";

const SESSAO_EXPIRADA = "Sessão expirada. Entre de novo.";

export async function carregarTrimestre(companyId: unknown, ano: unknown, trimestre: unknown): Promise<{ error: string } | { ok: true; dados: DadosDoTrimestre }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: SESSAO_EXPIRADA };
  if (!(await podeNoModulo(ctx, MODULO_DA_APURACAO, "ver"))) return { error: "Você não pode abrir a apuração de IRPJ e CSLL." };
  const a = Number(ano);
  const t = Number(trimestre);
  if (typeof companyId !== "string" || !companyId) return { error: "Escolha a empresa." };
  if (!Number.isInteger(a) || a < 2020 || a > 2100 || !ehTrimestre(t)) return { error: "Escolha o ano e o trimestre." };
  const dados = await dadosDoTrimestre(ctx.tenantId, companyId, a, t);
  if (!dados) return { error: "Empresa não encontrada." };
  return { ok: true, dados };
}

export async function salvarApuracaoIrpjCsll(companyId: unknown, dados: unknown): Promise<{ error: string } | { ok: true; id: string }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: SESSAO_EXPIRADA };
  if (!(await podeNoModulo(ctx, MODULO_DA_APURACAO, "agir"))) return { error: "Você não pode gravar apurações de IRPJ e CSLL." };
  if (typeof companyId !== "string" || !companyId) return { error: "Escolha a empresa." };
  const empresa = await empresaDaApuracao(ctx.tenantId, companyId);
  if (!empresa) return { error: "Empresa não encontrada." };
  const validacao = validarEntrada(dados);
  if (!validacao.ok) return { error: validacao.error };

  const { id, revisao, resultado } = await gravarApuracao({ tenantId: ctx.tenantId, userId: ctx.userId, companyId, entrada: validacao.entrada });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "contabil.apuracao_irpj_csll.salvar",
    entityType: "ApuracaoIrpjCsll",
    entityId: id,
    metadata: {
      nome: `${empresa.nome} — ${rotuloDoPeriodo(validacao.entrada.ano, validacao.entrada.trimestre)}`,
      regime: validacao.entrada.regime,
      revisao,
      irpjCentavos: resultado.irpj.devido,
      csllCentavos: resultado.csll.devido,
    },
  });
  revalidatePath(ROTA_DA_APURACAO);
  return { ok: true, id };
}
