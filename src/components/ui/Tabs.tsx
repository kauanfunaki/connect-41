"use client";

import type { ReactNode } from "react";
import { Contador } from "@/components/ui/Contador";
import { classeDaAba, classeDaFileira, ConteudoDaAba, MarcaDaAbaAtiva } from "@/components/ui/desenhoDaAba";
import { FileiraDeAbas } from "@/components/ui/FileiraDeAbas";

export type TabItem = {
  key: string;
  label: string;
  /** Obrigatório desde 29/10/2026: toda aba tem o seu, em cima do rótulo. */
  icon: ReactNode;
  /** Vira um contador no canto do ícone — em vez de "Pessoas (12)" no texto. */
  count?: number;
  panelId?: string; // id do painel controlado, para aria-controls
  /** A aba que existe mas não abre agora (02/12/2026, melhoria-994): apagada, fora das setas. Diga o motivo na `dica`. */
  disabled?: boolean;
  /** Uma frase sobre a aba, na dica do app (mouse, foco e toque) — o que ela mostra, ou por que está desabilitada. */
  dica?: string;
};

type Props = {
  tabs: TabItem[];
  active: string;
  onChange: (key: string) => void;
  className?: string;
  /**
   * O nome da fileira para o leitor de tela (03/12/2026, melhoria-995): "Tipo de
   * mensagem", "Seções do cadastro". Use quando a tela não tem um título logo
   * acima que já diga o que as abas escolhem. Igual ao da `AbasDeLink`.
   */
  "aria-label"?: string;
};

// Navegação por abas — indicador de barra inferior (mesma linguagem visual da
// barra lateral de página ativa na sidebar), sem underline fraco nem cor em excesso.
// O desenho é o de `desenhoDaAba`, o mesmo das `AbasDeLink`.
//
// Teclado no padrão de abas do ARIA (auditoria de UX, 30/10/2026): só a aba
// ativa entra no Tab; ←/→ (e Home/End) andam entre as abas e já trocam o
// painel. Antes cada aba era uma parada do Tab, e o `role="tab"` prometia ao
// leitor de tela as setas que não funcionavam.
export function Tabs({ tabs, active, onChange, className = "", "aria-label": rotuloDaFileira }: Props) {
  // As setas e Home/End pulam a aba desabilitada (melhoria-994).
  function noTeclado(e: React.KeyboardEvent<HTMLElement>) {
    const atual = tabs.findIndex((t) => t.key === active);
    const n = tabs.length;
    const andar = (de: number, passo: number) => {
      for (let i = 1; i <= n; i++) {
        const j = (((de + passo * i) % n) + n) % n;
        if (!tabs[j]!.disabled) return j;
      }
      return -1;
    };
    let proxima = -1;
    if (e.key === "ArrowRight") proxima = andar(atual, 1);
    else if (e.key === "ArrowLeft") proxima = andar(atual, -1);
    else if (e.key === "Home") proxima = andar(-1, 1);
    else if (e.key === "End") proxima = andar(n, -1);
    if (proxima < 0) return;
    e.preventDefault();
    onChange(tabs[proxima].key);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[proxima]?.focus();
  }

  return (
    <FileiraDeAbas como="div" ativa={active} role="tablist" aria-label={rotuloDaFileira} onKeyDown={noTeclado} className={`${classeDaFileira} ${className}`.trim()}>
      {tabs.map((t) => {
        const isActive = t.key === active;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-controls={t.panelId}
            aria-disabled={t.disabled || undefined}
            data-dica={t.dica}
            tabIndex={isActive ? 0 : -1}
            onClick={() => {
              if (!t.disabled) onChange(t.key);
            }}
            className={classeDaAba(isActive, t.disabled)}
          >
            <ConteudoDaAba
              icone={t.icon}
              rotulo={t.label}
              contador={t.count !== undefined && <Contador valor={t.count} tom={isActive ? "marca" : "neutro"} pequeno teto={999} />}
            />
            {isActive && <MarcaDaAbaAtiva />}
          </button>
        );
      })}
    </FileiraDeAbas>
  );
}
