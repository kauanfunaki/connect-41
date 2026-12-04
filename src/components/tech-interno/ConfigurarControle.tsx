"use client";

import { Bot, Columns3, List, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Popover, ItemDoMenu } from "@/components/ui/Popover";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { ConectarIA } from "@/components/tech-interno/ConectarIA";

/** A visão dos Itens, com o endereço de cada uma (os mesmos filtros). */
export type VisaoDosItens = { ativa: "lista" | "kanban"; lista: string; kanban: string };

/**
 * O "Configurar" do topo do Controle interno (04/12/2026, MEL-1050, Ajustes
 * Gerais 2). Junta o que configura a tela e não filtra a lista:
 *
 * - **Visualização** (só nos Itens): Lista ou Kanban, que até aqui ficava na
 *   barra da lista, disputando lugar com a busca, os filtros e o Exportar;
 * - **Inteligência artificial**: o "Conectar IA" (os tokens de acesso), que era
 *   um botão próprio no topo e abre o mesmo painel de antes.
 *
 * O desenho é o do Configurar do Meu dia (`ConfigurarTarefasButton`): botão
 * secundário com o ícone de ajustes e, no painel, rótulo em caixa alta por
 * seção, como no painel do Filtros. O Configurar do Kanban das tarefas segue o
 * mesmo desenho (regra em docs/DESIGN-SYSTEM-ABAS-E-FILTROS.md).
 */
export function ConfigurarControle({ visao }: { visao?: VisaoDosItens }) {
  return (
    <ConectarIA>
      {abrirIA => (
        <Popover
          align="right"
          width={300}
          folhaNoCelular
          aria-label="Configurar o Controle interno"
          trigger={({ open, toggle }) => (
            <Button variant="secondary" onClick={toggle} aria-expanded={open} aria-haspopup="dialog" className="aria-expanded:bg-surface-hover">
              <SlidersHorizontal size={14} aria-hidden />
              Configurar
            </Button>
          )}
        >
          {({ close }) => (
            <div className="-m-1 flex flex-col gap-3">
              {visao && (
                <section className="flex flex-col gap-1.5" aria-labelledby="configurar-ci-visao">
                  <p id="configurar-ci-visao" className="c41-rotulo px-1">Visualização</p>
                  <SegmentedControl
                    label="Visualização dos itens"
                    className="self-start"
                    active={visao.ativa}
                    onNavigate={close}
                    items={[
                      { key: "lista", label: "Lista", icon: <List size={14} aria-hidden />, href: visao.lista },
                      { key: "kanban", label: "Kanban", icon: <Columns3 size={14} aria-hidden />, href: visao.kanban },
                    ]}
                  />
                </section>
              )}
              <section className={`flex flex-col gap-1.5 ${visao ? "border-t border-border pt-3" : ""}`} aria-labelledby="configurar-ci-ia">
                <p id="configurar-ci-ia" className="c41-rotulo px-1">Inteligência artificial</p>
                <ItemDoMenu
                  icone={<Bot />}
                  descricao="Os tokens para a sua IA (Claude Code, Codex, Cursor) usar o Controle interno."
                  onClick={() => { close(); abrirIA(); }}
                >
                  Conectar IA
                </ItemDoMenu>
              </section>
            </div>
          )}
        </Popover>
      )}
    </ConectarIA>
  );
}
