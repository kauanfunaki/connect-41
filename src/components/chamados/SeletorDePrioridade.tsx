"use client";

import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { BandeiraDaPrioridade } from "@/components/ui/Prioridade";
import { PRIORIDADES, ROTULOS_PRIORIDADE, type Prioridade } from "@/lib/chamados/regras";
import { NIVEL_DOS_CHAMADOS } from "@/lib/prioridade";

// Da esquerda para a direita, mais urgente. Desde 05/12/2026 (MEL-1083,
// regra da prioridade do MEL-1067) cada botão leva a bandeira do nível, a
// mesma da lista, do cartão e da ficha — no lugar das bolinhas de cor fixa
// (Baixa verde, Média amarela), que eram outra escala.

/**
 * Prioridade em quatro botões lado a lado, cada um com a bolinha da cor e o
 * nome (26/11/2026, melhoria-809). Era uma régua de quatro faixas com uma seta
 * embaixo da escolhida, e o nome só ao lado: a cor sozinha não dizia o nível.
 * O mesmo controle serve no Novo chamado, no "Editar dados" e na Classificação
 * do chamado. O rótulo segue o dos outros campos (14px, médio, na cor do texto).
 */
export function SeletorDePrioridade({ value, onChange, disabled = false }: { value: Prioridade; onChange: (p: Prioridade) => void; disabled?: boolean }) {
  return <div className="flex min-w-0 flex-col gap-1.5">
    <span aria-hidden className="text-label font-medium leading-5 text-fg">Prioridade</span>
    {/* Quebra de linha só onde não cabe (a coluna estreita do detalhe, entre md e xl). */}
    <SegmentedControl label="Prioridade" tone="brand" tocavel active={value} onChange={onChange} className="max-w-full flex-wrap self-start"
      items={PRIORIDADES.map(p => ({ key: p, label: ROTULOS_PRIORIDADE[p], disabled, icon: <BandeiraDaPrioridade nivel={NIVEL_DOS_CHAMADOS[p]} /> }))} />
  </div>;
}
