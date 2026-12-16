import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { setorDaTelaDoApoio } from "@/lib/apoio/servidor";
import { setoresDasLinhas } from "@/lib/apoio/compartilhamento";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { SCRIPT_DO_ESCURO } from "@/lib/apresentacao";
import { ApresentacaoDoManual } from "@/components/bpoManual/ApresentacaoDoManual";

export const metadata: Metadata = { title: "Expandido · Connect" };

// O manual no Modo Apresentação (03/12/2026, funcionalidade-1016): as páginas
// da pasta da página pedida, a partir dela, fora do grupo (app). O acesso é o
// da aba Manuais do Apoio (`setorDaTelaDoApoio`, régua de ver), e a pasta
// precisa ser do setor da tela.
export default async function ApresentarManualPage({ searchParams }: { searchParams: Promise<{ pagina?: string; setor?: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) notFound();
  const pedido = await searchParams;
  if (!pedido.pagina || !(await isModuleEnabled(ctx.tenantId, "bpo_manual"))) notFound();

  const pagina = await getPrisma().manualPage.findFirst({
    where: { id: pedido.pagina, tenantId: ctx.tenantId },
    select: {
      document: {
        select: {
          title: true,
          sectorCode: true,
          compartilhamentos: { select: { sectorCode: true } },
          pages: { orderBy: { order: "asc" }, select: { id: true, title: true, content: true, coverImageUrl: true, icon: true } },
        },
      },
    },
  });
  if (!pagina) notFound();
  const { document: documento } = pagina;
  const apoio = await setorDaTelaDoApoio(ctx, pedido.setor ?? documento.sectorCode, "ver");
  // O setor da tela é o dono, ou um com que o manual foi compartilhado (16/12/2026, FUN-1369).
  if (!apoio || ![documento.sectorCode, ...setoresDasLinhas(documento.compartilhamentos)].includes(apoio.setor)) notFound();
  const setorRotulo = apoio.setor === documento.sectorCode ? apoio.rotulo : sectorLabel((await getSectorMaps(ctx.tenantId)).labels, documento.sectorCode);
  const setorNoEndereco = !apoio.noSetor && apoio.setores.length > 1 ? apoio.setor : null;

  return (
    <>
      {/* Com o nonce da CSP desta requisição (04/12/2026): script inline sem ele é barrado. */}
      <script nonce={(await headers()).get("x-nonce") ?? undefined} dangerouslySetInnerHTML={{ __html: SCRIPT_DO_ESCURO }} />
      <ApresentacaoDoManual documento={documento.title} setorRotulo={setorRotulo} paginas={documento.pages} paginaInicial={pedido.pagina} setorNoEndereco={setorNoEndereco} />
    </>
  );
}
