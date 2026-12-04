"use server";

// Os registros da Agenda (04/12/2026, FUN-1039): criar, mudar e apagar. Regras
// em src/lib/agendaRegistros.ts. Só quem criou muda ou apaga — é o compromisso
// dele, como uma anotação; por isso a exclusão aqui não é a do administrador
// (`podeExcluir`). Só o público entra na auditoria: o privado ninguém mais vê.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { getActiveSectors } from "@/lib/sectors";
import { logAudit } from "@/lib/audit";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";
import { lerRegistro, podeRegistrar, setoresParaRegistrar, type CamposDoRegistro, type DadosDoRegistro } from "@/lib/agendaRegistros";

export type RegistroState = { error: string } | null;

const SEM_TABELA = "Os registros da Agenda ainda não estão disponíveis neste ambiente.";

function campos(form: FormData): CamposDoRegistro {
  const ler = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : null;
  };
  return {
    titulo: ler("titulo"),
    diaInteiro: ler("diaInteiro"),
    dia: ler("dia"),
    inicio: ler("inicio"),
    fim: ler("fim"),
    visibilidade: ler("visibilidade"),
    setor: ler("setor"),
    anotacao: ler("anotacao"),
    companyId: ler("companyId"),
  };
}

/** Lê o formulário e confere a empresa no escritório. */
async function dadosDoFormulario(form: FormData): Promise<{ dados: DadosDoRegistro; tenantId: string; userId: string } | { error: string }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return { error: "Não autenticado." };
  if (!podeRegistrar(ctx)) return { error: "Sem permissão para registrar na Agenda." };
  const ativos = (await getActiveSectors(ctx.tenantId)).map((s) => s.code);
  const lido = lerRegistro(campos(form), setoresParaRegistrar(ctx, ativos));
  if ("erro" in lido) return { error: lido.erro };
  const { dados } = lido;
  if (dados.companyId) {
    const empresa = await getPrisma().company.findFirst({ where: { id: dados.companyId, tenantId: ctx.tenantId }, select: { id: true } });
    if (!empresa) dados.companyId = null;
  }
  return { dados, tenantId: ctx.tenantId, userId: ctx.userId };
}

function revalidar() {
  revalidatePath("/agenda");
  // O Meu dia mostra os registros em "Prazos da semana".
  revalidatePath("/tarefas");
}

export async function criarRegistroDaAgenda(_prev: RegistroState, form: FormData): Promise<RegistroState> {
  const r = await dadosDoFormulario(form);
  if ("error" in r) return r;
  const { dados, tenantId, userId } = r;
  try {
    const criado = await getPrisma().agendaRegistro.create({ data: { ...dados, tenantId, createdByUserId: userId }, select: { id: true } });
    if (dados.visibilidade === "setor") {
      await logAudit({
        tenantId,
        userId,
        action: "agenda.registro.create",
        entityType: "AgendaRegistro",
        entityId: criado.id,
        metadata: { titulo: dados.titulo, setor: dados.sectorCode },
      });
    }
  } catch (err) {
    if (isPrismaMissingTableError(err)) return { error: SEM_TABELA };
    throw err;
  }
  revalidar();
  return null;
}

export async function editarRegistroDaAgenda(_prev: RegistroState, form: FormData): Promise<RegistroState> {
  const id = form.get("registroId");
  if (typeof id !== "string" || !id) return { error: "Registro não encontrado." };
  const r = await dadosDoFormulario(form);
  if ("error" in r) return r;
  const { dados, tenantId, userId } = r;
  const prisma = getPrisma();
  try {
    const antes = await prisma.agendaRegistro.findFirst({ where: { id, tenantId }, select: { createdByUserId: true, visibilidade: true } });
    if (!antes) return { error: "Registro não encontrado." };
    if (antes.createdByUserId !== userId) return { error: "Só quem criou o registro pode mudá-lo." };
    await prisma.agendaRegistro.update({ where: { id }, data: dados });
    // Público antes ou depois: o setor viu, entra na auditoria.
    if (antes.visibilidade === "setor" || dados.visibilidade === "setor") {
      await logAudit({
        tenantId,
        userId,
        action: "agenda.registro.update",
        entityType: "AgendaRegistro",
        entityId: id,
        metadata: { titulo: dados.titulo, setor: dados.sectorCode, visibilidade: dados.visibilidade },
      });
    }
  } catch (err) {
    if (isPrismaMissingTableError(err)) return { error: SEM_TABELA };
    throw err;
  }
  revalidar();
  return null;
}

export async function excluirRegistroDaAgenda(id: string): Promise<RegistroState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return { error: "Não autenticado." };
  if (ctx.subscriptionReadOnly) return { error: "A assinatura está em somente leitura." };
  const prisma = getPrisma();
  try {
    const antes = await prisma.agendaRegistro.findFirst({
      where: { id, tenantId: ctx.tenantId },
      select: { createdByUserId: true, visibilidade: true, titulo: true, sectorCode: true },
    });
    if (!antes) return { error: "Registro não encontrado." };
    if (antes.createdByUserId !== ctx.userId) return { error: "Só quem criou o registro pode apagá-lo." };
    await prisma.agendaRegistro.delete({ where: { id } });
    if (antes.visibilidade === "setor") {
      await logAudit({
        tenantId: ctx.tenantId,
        userId: ctx.userId,
        action: "agenda.registro.delete",
        entityType: "AgendaRegistro",
        entityId: id,
        metadata: { titulo: antes.titulo, setor: antes.sectorCode },
      });
    }
  } catch (err) {
    if (isPrismaMissingTableError(err)) return { error: SEM_TABELA };
    throw err;
  }
  revalidar();
  return null;
}
