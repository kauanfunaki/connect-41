"use server";

// Os modelos de transferência, administrados pela Controladoria (17/12/2026,
// FUN-1439). Excluir esconde o modelo e dá para restaurar, por isso não pede o
// administrador (ver `podeExcluir`).

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { getPrisma } from "@/lib/prisma";
import { getSectorMaps } from "@/lib/sectors";
import type { HandoffTemplate } from "@/lib/handoffTemplates";
import { setoresDoModelo } from "@/lib/handoffTemplates";
import { conferirModelo, type ModeloParaGravar } from "@/lib/transferencias/modelos";
import { modelosDoEscritorio, podeAdministrarModelos } from "@/lib/transferencias/modelosServidor";

export type ResultadoDoModelo = { ok: true } | { ok: false; erro: string };

const SEM_PERMISSAO = { ok: false, erro: "Só a Controladoria e o administrador mudam os modelos de transferência." } as const;
const NAO_ACHOU = { ok: false, erro: "Este modelo não existe mais. Atualize a página." } as const;

async function quemAdministra(): Promise<AuthContext | null> {
  const ctx = await getAuthContext();
  return ctx.userId && ctx.tenantId && (await podeAdministrarModelos(ctx)) ? ctx : null;
}

async function gravar(ctx: AuthContext, key: string, modelo: ModeloParaGravar, deletedAt: Date | null) {
  const dados = { ...modelo, deletedAt, updatedById: ctx.userId };
  await getPrisma().handoffTemplate.upsert({
    where: { tenantId_key: { tenantId: ctx.tenantId, key } },
    create: { tenantId: ctx.tenantId, key, ...dados },
    update: dados,
  });
  revalidatePath("/controladoria/modelos");
  revalidatePath("/transferencias/novo");
}

const registrar = (ctx: AuthContext, action: string, key: string, nome: string, exigeContrato: boolean) =>
  logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action, entityType: "HandoffTemplate", entityId: key, metadata: { nome, exigeContrato } });

/** Cria (sem chave) ou edita um modelo. Vale para as próximas transferências. */
export async function salvarModelo(chave: string | null, dados: unknown): Promise<ResultadoDoModelo> {
  const ctx = await quemAdministra();
  if (!ctx) return SEM_PERMISSAO;
  const [{ ativos }, { options }] = await Promise.all([modelosDoEscritorio(ctx.tenantId), getSectorMaps(ctx.tenantId)]);
  if (chave !== null && !ativos.some((m) => m.key === chave)) return NAO_ACHOU;
  const conferido = conferirModelo(dados, {
    setoresAtivos: options.map((o) => o.value),
    outros: ativos.filter((m) => m.key !== chave).map((m) => m.label),
  });
  if (!conferido.ok) return conferido;
  const key = chave ?? randomUUID();
  await gravar(ctx, key, conferido.modelo, null);
  await registrar(ctx, chave === null ? "handoff.template.create" : "handoff.template.update", key, conferido.modelo.label, conferido.modelo.requiresContract);
  return { ok: true };
}

/** O modelo como está, para gravar a linha do de fábrica que ainda não tem uma. */
function comoLinha(m: HandoffTemplate, opcoes: { value: string; label: string }[]): ModeloParaGravar {
  return {
    label: m.label,
    fields: m.campos,
    sectors: setoresDoModelo(m, opcoes),
    deadlineLabel: m.prazo?.rotulo ?? null,
    descriptionHint: m.dicaDaDescricao ?? null,
    registrationNote: m.notaDoCadastro ?? null,
    requiresContract: Boolean(m.exigeContrato),
  };
}

/** Tira o modelo da nova transferência. As já enviadas não mudam. */
export async function excluirModelo(chave: string): Promise<ResultadoDoModelo> {
  const ctx = await quemAdministra();
  if (!ctx) return SEM_PERMISSAO;
  const [{ ativos }, { options }] = await Promise.all([modelosDoEscritorio(ctx.tenantId), getSectorMaps(ctx.tenantId)]);
  const modelo = ativos.find((m) => m.key === chave);
  if (!modelo) return NAO_ACHOU;
  await gravar(ctx, modelo.key, comoLinha(modelo, options), new Date());
  await registrar(ctx, "handoff.template.delete", modelo.key, modelo.label, Boolean(modelo.exigeContrato));
  return { ok: true };
}

/** Devolve um modelo excluído à nova transferência, como estava. */
export async function restaurarModelo(chave: string): Promise<ResultadoDoModelo> {
  const ctx = await quemAdministra();
  if (!ctx) return SEM_PERMISSAO;
  const [{ ativos, excluidos }, { options }] = await Promise.all([modelosDoEscritorio(ctx.tenantId), getSectorMaps(ctx.tenantId)]);
  const modelo = excluidos.find((m) => m.key === chave);
  if (!modelo) return NAO_ACHOU;
  if (ativos.some((m) => m.label.toLowerCase() === modelo.label.toLowerCase())) return { ok: false, erro: `Já existe um modelo chamado “${modelo.label}”. Mude o nome do que está na lista antes.` };
  await gravar(ctx, modelo.key, comoLinha(modelo, options), null);
  await registrar(ctx, "handoff.template.restore", modelo.key, modelo.label, Boolean(modelo.exigeContrato));
  return { ok: true };
}
