import { Loader2 } from "lucide-react";
import { SkeletonLine } from "@/components/shared/SkeletonParts";

/**
 * O carregamento da tabela do Estoque (06/12/2026, BUG-1146): a posição é
 * lida no Omie na hora, página por página, e numa empresa com muitos produtos
 * leva bem mais que uma consulta ao banco. O cabeçalho e o seletor aparecem
 * logo; aqui, a frase do que está acontecendo e quanto pode levar, e as linhas
 * no formato da tabela, para ela não pular quando chegar.
 *
 * Também no `loading.tsx` da rota, abaixo do esqueleto do cabeçalho, sem a
 * frase (`semFrase`): ali a empresa ainda não foi escolhida, e nada foi pedido
 * ao Omie.
 */
export function EsqueletoDoEstoque({ semFrase = false }: { semFrase?: boolean }) {
  return (
    <div>
      {!semFrase && (
        <p role="status" aria-live="polite" className="flex items-center gap-2 mb-3 text-ui text-fg-secondary">
          <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
          <span>Lendo a posição de estoque no Omie. Com muitos produtos, pode levar até um minuto e meio.</span>
        </p>
      )}
      <div aria-hidden className="bg-surface border border-border rounded-lg shadow-xs overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border">
          <SkeletonLine w="w-24" h="h-3.5" />
          <SkeletonLine w="w-72 max-w-full" h="h-8" />
        </div>
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-6 px-4 py-4 border-b border-border last:border-0">
            <SkeletonLine w="w-20" h="h-3.5" />
            <div className="flex-1 min-w-0">
              <SkeletonLine w={i % 2 === 0 ? "w-64 max-w-full" : "w-48 max-w-full"} h="h-3.5" />
            </div>
            <SkeletonLine w="w-16" h="h-3.5" />
            <SkeletonLine w="w-16" h="h-3.5" />
            <SkeletonLine w="w-20" h="h-3.5" />
          </div>
        ))}
      </div>
    </div>
  );
}
