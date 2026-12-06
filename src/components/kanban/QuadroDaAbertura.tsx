"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SearchableSelect, type Opcao } from "@/components/shared/SearchableSelect";
import { EditPipelineStagesModal } from "@/components/kanban/EditPipelineStagesModal";
import type { StageDotType } from "@/components/kanban/StageDot";
import type { EditStagesState, StageInput } from "@/app/(app)/kanban/actions";

/**
 * O quadro da Abertura automática num seletor com busca, no alto (06/12/2026,
 * MEL-1137, alternativa A): era a lista de quadros à esquerda, que com muitos
 * quadros empurrava os gatilhos para baixo. Escolher troca o `?quadro=` da
 * página.
 */
export function SeletorDoQuadroDaAbertura({ code, opcoes, atual }: { code: string; opcoes: Opcao[]; atual: string }) {
  const router = useRouter();
  return (
    <SearchableSelect
      // A `key` remonta o campo quando a página troca de quadro por outro caminho.
      key={atual}
      name="quadro"
      aria-label="Quadro"
      options={opcoes}
      defaultValue={atual}
      placeholder="Buscar quadro…"
      className="w-full sm:w-80"
      onChange={(valor) => {
        if (valor && valor !== atual) router.push(`/setor/${code}/abertura-automatica?quadro=${encodeURIComponent(valor)}`, { scroll: false });
      }}
    />
  );
}

type Coluna = { id: string; name: string; color: string; type: StageDotType };

/**
 * As colunas do quadro numa faixa, com "Editar colunas" (06/12/2026, MEL-1137):
 * o nome e a quantidade de colunas se escolhem aqui mesmo, pela janela
 * "Editar estágios" do quadro. Depois de salvar, a página relê as colunas
 * (a ação revalida só o quadro).
 */
export function ColunasDoQuadroDaAbertura({
  colunas,
  salvar,
  podeEditar,
  podeExcluirColuna,
}: {
  colunas: Coluna[];
  salvar: (stages: StageInput[]) => Promise<EditStagesState>;
  podeEditar: boolean;
  podeExcluirColuna: boolean;
}) {
  const router = useRouter();
  const [editando, setEditando] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="c41-rotulo mr-1">Colunas</span>
      {colunas.map((c) => (
        <span key={c.id} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 text-fs-2 text-fg-secondary">
          <span aria-hidden className="size-2 rounded-full" style={{ background: c.color }} />
          {c.name}
        </span>
      ))}
      {podeEditar && (
        <Button type="button" variant="ghost" size="xs" onClick={() => setEditando(true)}>
          <Pencil size={12} aria-hidden /> Editar colunas
        </Button>
      )}
      {editando && (
        <EditPipelineStagesModal
          initialStages={colunas}
          podeExcluirColuna={podeExcluirColuna}
          aberto
          aoFechar={() => setEditando(false)}
          action={async (stages) => {
            const r = await salvar(stages);
            if (!r?.error) router.refresh();
            return r;
          }}
        />
      )}
    </div>
  );
}
