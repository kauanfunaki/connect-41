"use server";
import { isPrismaUniqueError } from "@/lib/prismaErrors";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { ehHostReservado } from "@/lib/auth/activeSector";
import { setoresDoFoco } from "@/lib/empresas/foco";
import { ehIconeDoSetor } from "@/lib/setores/iconeDoSetor";

export type SetorState = { error: string } | null;

function slugify(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 40);
}

export async function criarSetor(
  _prev: SetorState,
  form: FormData
): Promise<SetorState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!isFullWrite(ctx.role)) return { error: "Sem permissão para gerenciar setores." };

  const label = (form.get("label") as string)?.trim();
  const color = (form.get("color") as string)?.trim() || "#586577";
  // O ícone do símbolo (04/12/2026, MEL-1061): só uma chave da lista; o resto vira nulo (o padrão).
  const icone = form.get("icon");
  const icon = ehIconeDoSetor(icone) ? icone : null;

  if (!label) return { error: "Nome do setor é obrigatório" };

  const code = slugify(label);
  if (!code) return { error: "Não foi possível gerar um código a partir desse nome." };
  // O código vira endereço (`<código>.useconnect.com.br`): nomes do sistema,
  // como app e portal, não podem ser setor (05/10/2026).
  if (ehHostReservado(code)) return { error: `"${label}" é um nome reservado para endereços do sistema. Escolha outro nome.` };

  const prisma = getPrisma();

  try {
    const maxOrder = await prisma.sector.aggregate({
      where: { tenantId: ctx.tenantId },
      _max: { order: true },
    });
    await prisma.sector.create({
      data: {
        tenantId: ctx.tenantId,
        code,
        label,
        color,
        icon,
        order: (maxOrder._max.order ?? -1) + 1,
      },
    });
  } catch (err) {
    if (isPrismaUniqueError(err)) {
      return { error: `Já existe um setor com o código "${code}". Escolha um nome diferente.` };
    }
    console.error("[criarSetor]", err);
    return { error: "Erro ao criar setor. Tente novamente." };
  }

  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "sector.create", entityType: "Sector", metadata: { code, label } });

  revalidatePath("/admin/setores");
  // Abre o setor novo na tela de setores e módulos (4A, 20/10/2026).
  redirect(`/admin/setores?setor=${encodeURIComponent(code)}`);
}

export async function atualizarSetor(
  _prev: SetorState,
  form: FormData
): Promise<SetorState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!isFullWrite(ctx.role)) return { error: "Sem permissão para gerenciar setores." };

  const id = form.get("id") as string;
  const label = (form.get("label") as string)?.trim();
  const color = (form.get("color") as string)?.trim() || "#586577";
  // O ícone do símbolo (04/12/2026, MEL-1061): só uma chave da lista; o resto vira nulo (o padrão).
  const icone = form.get("icon");
  const icon = ehIconeDoSetor(icone) ? icone : null;
  const active = form.get("active") === "on";
  const orderRaw = (form.get("order") as string)?.trim();

  if (!label) return { error: "Nome do setor é obrigatório" };

  const prisma = getPrisma();

  const existing = await prisma.sector.findFirst({ where: { id, tenantId: ctx.tenantId } });
  if (!existing) return { error: "Setor não encontrado." };

  try {
    await prisma.sector.update({
      where: { id },
      data: {
        label,
        color,
        icon,
        active,
        order: orderRaw ? parseInt(orderRaw) : existing.order,
        // A chave só vale onde as telas seguem o foco; nos outros setores o
        // campo vem desabilitado e o valor guardado não muda.
        ...(setoresDoFoco().has(existing.code) ? { companyFocus: form.get("companyFocus") === "on" } : {}),
      },
    });
  } catch (err) {
    console.error("[atualizarSetor]", err);
    return { error: "Erro ao atualizar setor." };
  }

  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "sector.update", entityType: "Sector", entityId: id, metadata: { label } });

  revalidatePath("/admin/setores");
  redirect(`/admin/setores?setor=${encodeURIComponent(existing.code)}`);
}
