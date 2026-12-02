import { notFound, redirect } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canManageSector, isFullWrite } from "@/lib/auth/context";
import { getSectorMaps } from "@/lib/sectors";

/**
 * As tags saíram de Configurações em 02/12/2026 (melhoria-945): moram no
 * Quadro de tarefas de cada setor (/setor/[code]/tags), onde são usadas. Este
 * endereço fica para os links antigos (auditoria, favoritos): a tag aberta vai
 * para o setor dela; o resto, para o primeiro setor que a pessoa coordena.
 */
export default async function TagsAntigaPage({ searchParams }: { searchParams: Promise<{ novo?: string; editar?: string }> }) {
  const ctx = await getAuthContext();
  const { novo, editar } = await searchParams;

  if (editar) {
    const tag = await getPrisma().tag.findFirst({ where: { id: editar, tenantId: ctx.tenantId }, select: { sectorCode: true } });
    if (tag && canManageSector(ctx, tag.sectorCode)) {
      redirect(`/setor/${tag.sectorCode}/tags?editar=${encodeURIComponent(editar)}`);
    }
  }

  // O administrador pode não ter setor marcado: vale o primeiro do escritório.
  const candidatos = isFullWrite(ctx.role) ? (await getSectorMaps(ctx.tenantId)).options.map((s) => s.value) : ctx.sectors;
  const setor = (ctx.activeSector && canManageSector(ctx, ctx.activeSector) ? ctx.activeSector : null) ?? candidatos.find((s) => canManageSector(ctx, s));
  if (!setor) notFound();
  redirect(`/setor/${setor}/tags${novo === "1" ? "?novo=1" : ""}`);
}
