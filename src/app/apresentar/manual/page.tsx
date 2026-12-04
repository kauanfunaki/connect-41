import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { setorDaTelaDoApoio } from "@/lib/apoio/servidor";
import { SCRIPT_DO_ESCURO } from "@/lib/apresentacao";
import { ApresentacaoDoManual } from "@/components/bpoManual/ApresentacaoDoManual";

export const metadata: Metadata = { title: "Apresentação · Connect" };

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
          pages: { orderBy: { order: "asc" }, select: { id: true, title: true, content: true, coverImageUrl: true, icon: true } },
        },
      },
    },
  });
  if (!pagina) notFound();
  const { document: documento } = pagina;
  const apoio = await setorDaTelaDoApoio(ctx, pedido.setor ?? documento.sectorCode, "ver");
  if (!apoio || apoio.setor !== documento.sectorCode) notFound();
  const setorNoEndereco = !apoio.noSetor && apoio.setores.length > 1 ? apoio.setor : null;

  return (
    <>
      {/* Com o nonce da CSP desta requisição (04/12/2026): script inline sem ele é barrado. */}
      <script nonce={(await headers()).get("x-nonce") ?? undefined} dangerouslySetInnerHTML={{ __html: SCRIPT_DO_ESCURO }} />
      <ApresentacaoDoManual documento={documento.title} setorRotulo={apoio.rotulo} paginas={documento.pages} paginaInicial={pedido.pagina} setorNoEndereco={setorNoEndereco} />
    </>
  );
}
