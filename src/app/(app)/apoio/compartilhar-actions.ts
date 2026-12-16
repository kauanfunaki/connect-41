"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { isModuleEnabled } from "@/lib/modules";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { podeCompartilharDoSetor, setoresDasLinhas, setoresValidos, type TipoDoApoio } from "@/lib/apoio/compartilhamento";
import { daLinhaDoBanco, podeCompartilharCredencial } from "@/lib/apoio/regrasDasSenhas";

// Compartilhar uma senha, uma pasta de fluxos ou um manual com outros setores
// (16/12/2026, FUN-1369). A lista mandada é a lista inteira: setor que saiu
// deixa de ver na hora. O item é relido do banco, e quem decide é a regra de
// `src/lib/apoio/compartilhamento.ts`, pelo setor dono.

const MODULO: Record<TipoDoApoio, string> = { senha: "bpo_senhas", fluxos: "bpo_fluxos", manual: "bpo_manual" };
const CAMINHO: Record<TipoDoApoio, string> = { senha: "/apoio/senhas", fluxos: "/apoio/fluxos", manual: "/apoio/manuais" };
const ENTIDADE: Record<TipoDoApoio, string> = { senha: "BpoCredential", fluxos: "FlowFolder", manual: "ManualDocument" };
const COLUNA = { senha: "credentialId", fluxos: "flowFolderId", manual: "manualDocumentId" } as const;

type Achado = { titulo: string; setor: string; antes: string[]; pode: boolean };

async function acharItem(ctx: Awaited<ReturnType<typeof getAuthContext>>, tipo: TipoDoApoio, id: string): Promise<Achado | null> {
  const prisma = getPrisma();
  const where = { id, tenantId: ctx.tenantId };
  const compartilhamentos = { select: { sectorCode: true } } as const;
  if (tipo === "senha") {
    const c = await prisma.bpoCredential.findFirst({
      where,
      select: { title: true, sectorCode: true, visibility: true, createdById: true, restrictions: { select: { userId: true } }, compartilhamentos },
    });
    return c && { titulo: c.title, setor: c.sectorCode, antes: setoresDasLinhas(c.compartilhamentos), pode: podeCompartilharCredencial(ctx, daLinhaDoBanco(c)) };
  }
  const item =
    tipo === "fluxos"
      ? await prisma.flowFolder.findFirst({ where, select: { title: true, sectorCode: true, compartilhamentos } })
      : await prisma.manualDocument.findFirst({ where, select: { title: true, sectorCode: true, compartilhamentos } });
  return item && { titulo: item.title, setor: item.sectorCode, antes: setoresDasLinhas(item.compartilhamentos), pode: podeCompartilharDoSetor(ctx, item.sectorCode) };
}

export async function compartilharNoApoio(tipo: TipoDoApoio, id: string, setores: string[]): Promise<{ error: string } | { ok: true }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return { error: "Não autenticado" };
  if (!Object.hasOwn(MODULO, tipo) || typeof id !== "string" || !id || !Array.isArray(setores)) return { error: "Item não encontrado." };
  if (!(await isModuleEnabled(ctx.tenantId, MODULO[tipo]))) return { error: "Esta tela do Apoio está desligada." };

  const item = await acharItem(ctx, tipo, id);
  // Quem não alcança o item não fica sabendo que ele existe.
  if (!item) return { error: "Item não encontrado." };
  if (!item.pode) return { error: "Só a coordenação do setor dono compartilha." };

  const { labels, options } = await getSectorMaps(ctx.tenantId);
  const ativos = options.map((o) => o.value);
  const novos = setoresValidos(setores, ativos, item.setor);
  const entram = novos.filter((s) => !item.antes.includes(s));
  const saem = item.antes.filter((s) => !novos.includes(s));
  if (entram.length === 0 && saem.length === 0) return { ok: true };

  const prisma = getPrisma();
  const doItem = { [COLUNA[tipo]]: id };
  try {
    await prisma.$transaction([
      prisma.apoioCompartilhamento.deleteMany({ where: { tenantId: ctx.tenantId, ...doItem, sectorCode: { in: saem } } }),
      prisma.apoioCompartilhamento.createMany({ data: entram.map((sectorCode) => ({ tenantId: ctx.tenantId, sectorCode, ...doItem })), skipDuplicates: true }),
    ]);
  } catch (err) {
    console.error("[compartilharNoApoio]", err);
    return { error: "Não foi possível compartilhar agora. Tente de novo em instantes." };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "apoio.compartilhar",
    entityType: ENTIDADE[tipo],
    entityId: id,
    metadata: {
      title: item.titulo,
      setor: sectorLabel(labels, item.setor),
      compartilhadoCom: novos.map((s) => sectorLabel(labels, s)),
      ...(saem.length > 0 ? { deixouDeCompartilharCom: saem.map((s) => sectorLabel(labels, s)) } : {}),
    },
  });
  revalidatePath(CAMINHO[tipo]);
  return { ok: true };
}
