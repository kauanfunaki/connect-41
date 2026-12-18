"use server";

// A abertura automática do setor (27/11/2026, funcionalidade-872): grava a
// lista e o liga/desliga dos processos societários. As outras origens têm
// configuração própria; a tela só as mostra.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canManageSector } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { setorDoModulo } from "@/lib/modules";
import { ROTULO_DA_ORIGEM_RECEBIDA, ehOrigemRecebida, lerFormularioDaAbertura, lerFormularioDaOrigemRecebida, type OrigemRecebida } from "@/lib/kanban/aberturaAutomatica";
import { MODULO_DOS_PROCESSOS } from "@/lib/kanban/cartaoDoProcessoServidor";
import { eventoDoGatilho, lerNovoGatilho } from "@/lib/kanban/gatilhos";
import { EVENTO_POR_DATA, lerNovoGatilhoPorData, quandoDaRegra } from "@/lib/kanban/gatilhoPorData";
import { getSectorUsers } from "@/lib/sectorUsers";

export type EstadoDaAbertura = { ok: true } | { error: string } | null;

/**
 * Só a coordenação do setor que opera os Processos. A lista escolhida tem de
 * ser do setor, ativa e de empresas (o cartão do processo é da empresa). Os
 * cartões que já existem ficam onde estão: a escolha vale para os processos novos.
 */
export async function salvarAberturaDosProcessos(sectorCode: string, _prev: EstadoDaAbertura, form: FormData): Promise<EstadoDaAbertura> {
  const ctx = await getAuthContext();
  const { tenantId, userId } = ctx;
  if (!tenantId || !userId) return { error: "Sua sessão expirou. Entre de novo para salvar." };
  if (!canManageSector(ctx, sectorCode)) return { error: "Só a coordenação do setor muda a abertura automática." };
  if ((await setorDoModulo(tenantId, MODULO_DOS_PROCESSOS)) !== sectorCode) {
    return { error: "Os processos societários são de outro setor neste escritório." };
  }

  const lido = lerFormularioDaAbertura(form);
  if (!lido.ok) return { error: lido.erro };

  const prisma = getPrisma();
  if (lido.pipelineId) {
    const lista = await prisma.pipeline.findFirst({
      where: { id: lido.pipelineId, tenantId, sectorCode, active: true, entityType: "COMPANY" },
      select: { id: true },
    });
    if (!lista) return { error: "Essa lista não é deste setor ou não existe mais. Escolha outra." };
  }

  const chave = { tenantId_sectorCode_origem: { tenantId, sectorCode, origem: "PROCESSO_SOCIETARIO" as const } };
  const antes = await prisma.aberturaAutomatica.findUnique({ where: chave, select: { ativo: true, pipelineId: true } });
  try {
    await prisma.aberturaAutomatica.upsert({
      where: chave,
      create: { tenantId, sectorCode, origem: "PROCESSO_SOCIETARIO", ativo: lido.ativo, pipelineId: lido.pipelineId, criadoPorId: userId, atualizadoPorId: userId },
      update: { ativo: lido.ativo, pipelineId: lido.pipelineId, atualizadoPorId: userId },
    });
  } catch (err) {
    console.error("[salvarAberturaDosProcessos]", err);
    return { error: "Não deu para salvar. Tente de novo." };
  }

  await logAudit({
    tenantId,
    userId,
    action: "kanban.abertura_automatica",
    entityType: "AberturaAutomatica",
    entityId: `${sectorCode}:PROCESSO_SOCIETARIO`,
    metadata: {
      setor: sectorCode,
      origem: "processos societários",
      antes: antes ? { ligada: antes.ativo, lista: antes.pipelineId ?? "padrão" } : { ligada: true, lista: "padrão" },
      depois: { ligada: lido.ativo, lista: lido.pipelineId ?? "padrão" },
    },
  });

  revalidatePath(`/setor/${sectorCode}/abertura-automatica`);
  revalidatePath(`/setor/${sectorCode}`);
  return { ok: true };
}

// ─── Transferência e chamado recebidos (18/12/2026, FUN-1472) ────────────────

/**
 * Liga ou desliga a opção e escolhe a lista. Só a coordenação do setor. A lista
 * tem de ser do setor e ativa (de qualquer tipo: a transferência pode ser de
 * pessoa, e o chamado não tem empresa). Ligar vale para o que chegar daqui em
 * diante; desligar não apaga tarefa nenhuma.
 */
export async function salvarAberturaDaOrigemRecebida(sectorCode: string, origem: OrigemRecebida, _prev: EstadoDaAbertura, form: FormData): Promise<EstadoDaAbertura> {
  const ctx = await getAuthContext();
  const { tenantId, userId } = ctx;
  if (!tenantId || !userId) return { error: "Sua sessão expirou. Entre de novo para salvar." };
  if (!ehOrigemRecebida(origem)) return { error: "Opção inválida." };
  if (!canManageSector(ctx, sectorCode)) return { error: "Só a coordenação do setor muda a abertura automática." };

  const lido = lerFormularioDaOrigemRecebida(form);
  if (!lido.ok) return { error: lido.erro };

  const prisma = getPrisma();
  if (lido.pipelineId) {
    const lista = await prisma.pipeline.findFirst({ where: { id: lido.pipelineId, tenantId, sectorCode, active: true }, select: { id: true } });
    if (!lista) return { error: "Essa lista não é deste setor ou não existe mais. Escolha outra." };
  }

  const chave = { tenantId_sectorCode_origem: { tenantId, sectorCode, origem } };
  const antes = await prisma.aberturaAutomatica.findUnique({ where: chave, select: { ativo: true, pipelineId: true } });
  try {
    await prisma.aberturaAutomatica.upsert({
      where: chave,
      create: { tenantId, sectorCode, origem, ativo: lido.ativo, pipelineId: lido.pipelineId, criadoPorId: userId, atualizadoPorId: userId },
      update: { ativo: lido.ativo, pipelineId: lido.pipelineId, atualizadoPorId: userId },
    });
  } catch (err) {
    console.error("[salvarAberturaDaOrigemRecebida]", err);
    return { error: "Não deu para salvar. Tente de novo." };
  }

  await logAudit({
    tenantId,
    userId,
    action: "kanban.abertura_automatica",
    entityType: "AberturaAutomatica",
    entityId: `${sectorCode}:${origem}`,
    metadata: {
      setor: sectorCode,
      origem: ROTULO_DA_ORIGEM_RECEBIDA[origem].toLowerCase(),
      antes: antes ? { ligada: antes.ativo, lista: antes.pipelineId ?? "nenhuma" } : { ligada: false, lista: "nenhuma" },
      depois: { ligada: lido.ativo, lista: lido.pipelineId ?? "nenhuma" },
    },
  });

  revalidatePath(`/setor/${sectorCode}/abertura-automatica`);
  revalidatePath(`/setor/${sectorCode}`);
  return { ok: true };
}

// ─── Gatilhos dos quadros (02/12/2026, funcionalidade-955) ───────────────────

export type EstadoDoGatilho = { ok: true } | { error: string };

async function coordenacao(sectorCode: string) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return { erro: "Sua sessão expirou. Entre de novo para salvar." } as const;
  if (!canManageSector(ctx, sectorCode)) return { erro: "Só a coordenação do setor mexe nos gatilhos." } as const;
  return { ctx } as const;
}

/**
 * Um gatilho novo no quadro: o evento, a coluna (da lista) e o responsável (do
 * setor). Desde 06/12/2026 (MEL-1137), também "Numa data" (`tipo: "DATA"`), com
 * a regra da data, o título e o modelo de tarefa.
 */
export async function criarGatilho(sectorCode: string, pipelineId: string, entrada: unknown): Promise<EstadoDoGatilho> {
  if (typeof entrada === "object" && entrada !== null && (entrada as { tipo?: unknown }).tipo === "DATA") {
    return criarGatilhoPorData(sectorCode, pipelineId, entrada);
  }
  const c = await coordenacao(sectorCode);
  if ("erro" in c) return { error: c.erro! };
  const { tenantId, userId } = c.ctx;
  const lido = lerNovoGatilho(entrada);
  if (!lido.ok) return { error: lido.erro };

  const prisma = getPrisma();
  const lista = await prisma.pipeline.findFirst({
    where: { id: pipelineId, tenantId, sectorCode, active: true },
    select: { id: true, stages: { select: { id: true } } },
  });
  if (!lista) return { error: "Esse quadro não é deste setor ou não existe mais." };
  if (lido.dados.stageId && !lista.stages.some((s) => s.id === lido.dados.stageId)) return { error: "Essa coluna não é deste quadro." };
  if (lido.dados.responsavelId && !(await getSectorUsers(tenantId, sectorCode)).some((u) => u.id === lido.dados.responsavelId)) {
    return { error: "Essa pessoa não é do setor." };
  }

  const criado = await prisma.gatilhoDoQuadro.create({
    data: { tenantId, sectorCode, pipelineId: lista.id, evento: lido.dados.evento, stageId: lido.dados.stageId, responsavelId: lido.dados.responsavelId, criadoPorId: userId },
    select: { id: true },
  });
  await logAudit({
    tenantId,
    userId,
    action: "kanban.gatilho.criar",
    entityType: "GatilhoDoQuadro",
    entityId: criado.id,
    metadata: { setor: sectorCode, quadro: lista.id, evento: eventoDoGatilho(lido.dados.evento)?.rotulo ?? lido.dados.evento },
  });
  revalidatePath(`/setor/${sectorCode}/abertura-automatica`);
  return { ok: true };
}

/** O gatilho "Numa data" (06/12/2026, MEL-1137): a regra, o título, o modelo (do setor), a coluna e o responsável. */
async function criarGatilhoPorData(sectorCode: string, pipelineId: string, entrada: unknown): Promise<EstadoDoGatilho> {
  const c = await coordenacao(sectorCode);
  if ("erro" in c) return { error: c.erro! };
  const { tenantId, userId } = c.ctx;
  const lido = lerNovoGatilhoPorData(entrada);
  if (!lido.ok) return { error: lido.erro };
  const d = lido.dados;

  const prisma = getPrisma();
  const lista = await prisma.pipeline.findFirst({
    where: { id: pipelineId, tenantId, sectorCode, active: true },
    select: { id: true, stages: { select: { id: true } } },
  });
  if (!lista) return { error: "Esse quadro não é deste setor ou não existe mais." };
  if (d.stageId && !lista.stages.some((s) => s.id === d.stageId)) return { error: "Essa coluna não é deste quadro." };
  if (d.responsavelId && !(await getSectorUsers(tenantId, sectorCode)).some((u) => u.id === d.responsavelId)) {
    return { error: "Essa pessoa não é do setor." };
  }
  if (d.modeloId && !(await prisma.modeloDeTarefa.findFirst({ where: { id: d.modeloId, tenantId, sectorCode }, select: { id: true } }))) {
    return { error: "Esse modelo de tarefa não é do setor ou foi excluído." };
  }

  const criado = await prisma.gatilhoDoQuadro.create({
    data: {
      tenantId,
      sectorCode,
      pipelineId: lista.id,
      evento: EVENTO_POR_DATA,
      stageId: d.stageId,
      responsavelId: d.responsavelId,
      regraDaData: d.regra,
      tituloDaTarefa: d.titulo,
      modeloId: d.modeloId,
      criadoPorId: userId,
    },
    select: { id: true },
  });
  await logAudit({
    tenantId,
    userId,
    action: "kanban.gatilho.criar",
    entityType: "GatilhoDoQuadro",
    entityId: criado.id,
    metadata: { setor: sectorCode, quadro: lista.id, evento: `${quandoDaRegra(d.regra)} · ${d.titulo}` },
  });
  revalidatePath(`/setor/${sectorCode}/abertura-automatica`);
  return { ok: true };
}

/** O nome do gatilho para a auditoria: o evento, ou a regra da data. */
function nomeDoGatilho(evento: string): string {
  if (evento === EVENTO_POR_DATA) return "Numa data";
  return eventoDoGatilho(evento)?.rotulo ?? evento;
}

async function gatilhoDoSetor(id: string) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return { erro: "Sua sessão expirou. Entre de novo para salvar." } as const;
  const g = await getPrisma().gatilhoDoQuadro.findFirst({ where: { id, tenantId: ctx.tenantId }, select: { id: true, sectorCode: true, evento: true, ativo: true, pipelineId: true } });
  if (!g) return { erro: "Esse gatilho já foi excluído." } as const;
  if (!canManageSector(ctx, g.sectorCode)) return { erro: "Só a coordenação do setor mexe nos gatilhos." } as const;
  return { ctx, g } as const;
}

/** Liga ou desliga: desligado para de abrir; as tarefas já abertas ficam. */
export async function alternarGatilho(id: string, ativo: boolean): Promise<EstadoDoGatilho> {
  const c = await gatilhoDoSetor(id);
  if ("erro" in c) return { error: c.erro! };
  if (c.g.ativo === ativo) return { ok: true };
  // Religar conta de agora: o que aconteceu com ele desligado não vira tarefa.
  await getPrisma().gatilhoDoQuadro.update({ where: { id }, data: { ativo, ...(ativo ? { createdAt: new Date() } : {}) } });
  await logAudit({
    tenantId: c.ctx.tenantId,
    userId: c.ctx.userId,
    action: "kanban.gatilho.alterar",
    entityType: "GatilhoDoQuadro",
    entityId: id,
    metadata: { setor: c.g.sectorCode, evento: nomeDoGatilho(c.g.evento), antes: c.g.ativo ? "ligado" : "desligado", depois: ativo ? "ligado" : "desligado" },
  });
  revalidatePath(`/setor/${c.g.sectorCode}/abertura-automatica`);
  return { ok: true };
}

/** Exclui o gatilho e o registro do que ele abriu; as tarefas ficam no quadro. */
export async function excluirGatilho(id: string): Promise<EstadoDoGatilho> {
  const c = await gatilhoDoSetor(id);
  if ("erro" in c) return { error: c.erro! };
  await getPrisma().gatilhoDoQuadro.delete({ where: { id } });
  await logAudit({
    tenantId: c.ctx.tenantId,
    userId: c.ctx.userId,
    action: "kanban.gatilho.excluir",
    entityType: "GatilhoDoQuadro",
    entityId: id,
    metadata: { setor: c.g.sectorCode, evento: nomeDoGatilho(c.g.evento) },
  });
  revalidatePath(`/setor/${c.g.sectorCode}/abertura-automatica`);
  return { ok: true };
}
