"use client";

// A gaveta do produto no Estoque do cliente (06/12/2026, MEL-1145), como a aba
// Estoque do cadastro de produto no Omie: o produto vem no endereço
// (`produto=`), então a gaveta abre por link, volta com o "voltar" do
// navegador e fecha tirando o parâmetro — o mesmo jeito do painel da célula
// do Previsto. O conteúdo vem do servidor.

import { useRouter } from "next/navigation";
import { SlideOver } from "@/components/ui/SlideOver";

export function GavetaDoProduto({ titulo, fecharHref, children }: { titulo: string; fecharHref: string; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <SlideOver open title={titulo} width="max-w-lg" fundo="leve" onClose={() => router.replace(fecharHref, { scroll: false })}>
      {children}
    </SlideOver>
  );
}
