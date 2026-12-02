"use client";

import { useState, useTransition } from "react";
import { Columns3, LayoutPanelTop, List } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { FilterButtonSection } from "@/components/ui/FilterButton";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { useToast } from "@/components/ui/Toast";
import { ROTULO_DA_VISAO, type VisaoDoQuadro } from "@/lib/kanban/visaoDoQuadro";

type Props = {
  visao: VisaoDoQuadro;
  salvar: (visao: VisaoDoQuadro) => Promise<{ error: string } | void>;
};

/**
 * "Visão dos quadros" no Quadro de tarefas do setor (02/12/2026, melhoria-953):
 * quem coordena escolhe se os quadros abrem em Lista ou Kanban, para todos do
 * setor — o botão de troca saiu do quadro. O painel segue o modelo do Filtros
 * (rótulo em caixa alta e um seletor), e a escolha grava na hora.
 */
export function VisaoDosQuadros({ visao, salvar }: Props) {
  const [escolhida, setEscolhida] = useState<VisaoDoQuadro>(visao);
  // A página revalidou com outro valor: o seletor acompanha.
  const [visaoAntes, setVisaoAntes] = useState(visao);
  if (visao !== visaoAntes) {
    setVisaoAntes(visao);
    setEscolhida(visao);
  }
  const [gravando, startTransition] = useTransition();
  const toast = useToast();

  function escolher(nova: VisaoDoQuadro) {
    if (nova === escolhida) return;
    const antes = escolhida;
    setEscolhida(nova);
    startTransition(async () => {
      try {
        const r = await salvar(nova);
        if (r && "error" in r) {
          setEscolhida(antes);
          toast.error(r.error);
        } else {
          toast.success(`Os quadros do setor abrem em ${ROTULO_DA_VISAO[nova]}.`);
        }
      } catch {
        setEscolhida(antes);
        toast.error("Não deu para falar com o servidor. A visão não mudou.");
      }
    });
  }

  return (
    <Dropdown
      align="right"
      width={280}
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={`Visão dos quadros: ${ROTULO_DA_VISAO[escolhida]}`}
          className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-4 text-ui font-semibold transition-colors flex-shrink-0 ${
            open ? "border-brand/40 bg-brand-subtle text-fg" : "border-border-strong text-fg hover:bg-surface-hover"
          }`}
        >
          <LayoutPanelTop size={14} aria-hidden />
          Visão dos quadros
        </button>
      )}
    >
      <div className="space-y-3">
        <FilterButtonSection label="Abrir os quadros em">
          <SegmentedControl
            label="Visão dos quadros do setor"
            active={escolhida}
            onChange={escolher}
            items={[
              { key: "LIST", label: ROTULO_DA_VISAO.LIST, icon: <List size={14} aria-hidden /> },
              { key: "KANBAN", label: ROTULO_DA_VISAO.KANBAN, icon: <Columns3 size={14} aria-hidden /> },
            ]}
          />
        </FilterButtonSection>
        <p className="px-1 text-fs-2 text-fg-muted">
          Vale para todos do setor, em todos os quadros.{gravando ? " Salvando…" : ""}
        </p>
      </div>
    </Dropdown>
  );
}
