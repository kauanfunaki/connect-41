"use server";

// Ações do contrato do honorário (06/12/2026, MEL-1149): cadastrar e editar o
// contrato, registrar um valor e tirar um valor registrado por engano. O
// envio ao Acessórias continua na tela Honorários, com o valor do contrato.

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { getPrisma } from "@/lib/prisma";
import { nomeDeQuemFez, rodarAcao, type ResultadoDaAcao } from "@/lib/honorarios/acesso";
import { moeda } from "@/lib/honorarios/rotulos";
import { contratoSchema, vigenciaSchema, MOTIVOS_A_MAO } from "@/lib/honorarios/contrato/regras";
import { apagarVigencia, registrarVigencia, salvarContrato } from "@/lib/honorarios/contrato/servidor";

const SEM_PERMISSAO = "Você não tem permissão para isso em Contratos e honorários.";

function recarregar() {
  revalidatePath("/honorarios", "layout");
}

async function nomeDaEmpresa(tenantId: string, companyId: string) {
  const e = await getPrisma().company.findFirst({ where: { id: companyId, tenantId }, select: { name: true } });
  return e?.name ?? null;
}

/**
 * Cadastra ou edita o contrato do honorário. No cadastro vem junto o primeiro
 * valor (`valorInicial`): o contrato não nasce sem valor.
 */
export async function salvarContratoDoHonorario(entrada: unknown): Promise<ResultadoDaAcao> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { ok: false, erro: "Entre de novo no Connect." };
  if (!(await podeNoModulo(ctx, "controladoria_honorarios", "agir"))) return { ok: false, erro: SEM_PERMISSAO };
  const lido = contratoSchema.safeParse(entrada);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? "Contrato inválido." };
  const contrato = lido.data;
  const bruto = (entrada ?? {}) as { valorInicial?: { valor?: unknown; desde?: unknown } | null };
  const inicial = bruto.valorInicial
    ? vigenciaSchema.safeParse({
        companyId: contrato.companyId,
        valor: bruto.valorInicial.valor,
        desde: bruto.valorInicial.desde,
        motivo: "contrato",
        documento: null,
        observacao: null,
      })
    : null;
  if (inicial && !inicial.success) return { ok: false, erro: inicial.error.issues[0]?.message ?? "Valor inválido." };

  const r = await rodarAcao(ctx, async () => {
    const conta = await nomeDeQuemFez(ctx);
    const { criado } = await salvarContrato(conta, contrato);
    if (inicial?.success) await registrarVigencia(conta, inicial.data);
    const nome = await nomeDaEmpresa(ctx.tenantId, contrato.companyId);
    await logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: "honorario.contrato.salvar",
      entityType: "Company",
      entityId: contrato.companyId,
      metadata: { nome, criado },
    });
    if (!criado) return "Contrato atualizado.";
    return inicial?.success
      ? "Contrato do honorário cadastrado. O valor dele passa a valer na conferência com o Acessórias."
      : "Contrato cadastrado. Registre o valor para ele passar a valer.";
  });
  recarregar();
  return r;
}

/** Registra um valor do honorário a partir de uma data (contrato, aditivo ou correção). */
export async function registrarValorDoHonorario(entrada: unknown): Promise<ResultadoDaAcao> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { ok: false, erro: "Entre de novo no Connect." };
  if (!(await podeNoModulo(ctx, "controladoria_honorarios", "agir"))) return { ok: false, erro: SEM_PERMISSAO };
  const lido = vigenciaSchema.safeParse(entrada);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? "Valor inválido." };
  if (!MOTIVOS_A_MAO.includes(lido.data.motivo)) return { ok: false, erro: "O reajuste tem tela própria." };
  const d = lido.data;
  const r = await rodarAcao(ctx, async () => {
    const { corrigiu } = await registrarVigencia(await nomeDeQuemFez(ctx), d);
    const nome = await nomeDaEmpresa(ctx.tenantId, d.companyId);
    await logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: "honorario.contrato.valor",
      entityType: "Company",
      entityId: d.companyId,
      metadata: { nome, desde: d.desde, motivo: d.motivo },
    });
    return corrigiu ? `Valor de ${d.desde.split("-").reverse().join("/")} corrigido para ${moeda(d.valor)}.` : `Valor de ${moeda(d.valor)} registrado.`;
  });
  recarregar();
  return r;
}

/** Tira um valor registrado por engano (o contrato fica com ao menos um). */
export async function tirarValorDoHonorario(vigenciaId: unknown): Promise<ResultadoDaAcao> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { ok: false, erro: "Entre de novo no Connect." };
  if (!(await podeNoModulo(ctx, "controladoria_honorarios", "agir"))) return { ok: false, erro: SEM_PERMISSAO };
  if (typeof vigenciaId !== "string" || !/^[0-9a-f-]{36}$/i.test(vigenciaId)) return { ok: false, erro: "Pedido inválido." };
  const r = await rodarAcao(ctx, async () => {
    const { companyId } = await apagarVigencia(vigenciaId);
    const nome = await nomeDaEmpresa(ctx.tenantId, companyId);
    await logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: "honorario.contrato.valor_tirar",
      entityType: "Company",
      entityId: companyId,
      metadata: { nome },
    });
    return "Valor tirado do histórico.";
  });
  recarregar();
  return r;
}
