import { SkeletonFilterBar, SkeletonLine, SkeletonPageHeader, SkeletonTabs } from "@/components/shared/SkeletonParts";

/**
 * O esqueleto das telas fiscais (26/10/2026), que esperam o motor ou o banco
 * local antes de desenhar: título, abas, recorte e a lista, na ordem da tela.
 * Desde 05/12/2026 (Ajustes Connect, ponto 20) as abas vêm abaixo do título,
 * como nas telas, e o esqueleto fica na moldura da página (`PageContainer`)
 * em vez de ocupar a área inteira.
 */
export function EsqueletoFiscal() {
  return <>
    <SkeletonPageHeader />
    <SkeletonTabs abas={3} />
    <SkeletonFilterBar />
    <div className="bg-surface border border-border rounded-lg shadow-xs overflow-hidden">
      {Array.from({ length: 5 }).map((_, i) => <div key={i} className="flex items-center gap-6 px-4 py-4 border-b border-border last:border-0"><SkeletonLine w="w-44" /><SkeletonLine w="w-28" /><SkeletonLine w="w-40 flex-1" /><SkeletonLine w="w-20" /></div>)}
    </div>
  </>;
}
