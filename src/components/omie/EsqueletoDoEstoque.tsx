import { Loader2 } from "lucide-react";
import { SkeletonLine } from "@/components/shared/SkeletonParts";

/**
 * O carregamento da tabela do Estoque (06/12/2026, BUG-1146). Desde o espelho
 * (06/12/2026, MEL-1145) a tabela lê do banco e só fica no esqueleto na
 * primeira leitura da empresa, que roda em segundo plano: a frase diz o que
 * está acontecendo, e as linhas no formato da tabela não deixam a tela pular.
 *
 * Também no `loading.tsx` da rota, abaixo do esqueleto do cabeçalho, sem a
 * frase (`semFrase`): ali a empresa ainda não foi escolhida.
 *
 * A Produção (08/12/2026, FUN-1227) usa o mesmo, com a frase dela (`frase`).
 */
export function EsqueletoDoEstoque({ semFrase = false, frase }: { semFrase?: boolean; frase?: string }) {
  return (
    <div>
      {!semFrase && (
        <p role="status" aria-live="polite" className="flex items-center gap-2 mb-3 text-ui text-fg-secondary">
          <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
          <span>{frase ?? "Primeira leitura do estoque desta empresa no Omie. Com muitos produtos, pode levar alguns minutos; a tela se atualiza sozinha."}</span>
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
