"use client";

import { useRef } from "react";
import { useLigacoesSemPontaSolta } from "@/components/ui/ligacaoDasEtapas";

export type StepStatus = "done" | "current" | "error" | "upcoming";

export type StepDef = {
  label: string;
  status: StepStatus;
  /** Disponibilidade independente da conclusão, para fluxos de consulta. */
  disabled?: boolean;
  /**
   * Por que a etapa desabilitada não abre (09/12/2026, MEL-1287): vai na dica
   * do app (mouse, foco e toque) e no nome da etapa para o leitor de tela. Com
   * ela, a etapa fica `aria-disabled` em vez de `disabled`, para o foco e a
   * dica chegarem nela — como a aba desabilitada com dica.
   */
  dica?: string;
};

type Props = {
  steps: StepDef[];
  onStepClick?: (index: number) => void;
  /**
   * A ligação entre as etapas mais curta, do `sm` para cima (02/12/2026,
   * melhoria-959): os quatro passos da nova transferência cabem numa fileira
   * nos 900 px do cartão sem descer para uma segunda linha.
   */
  compacto?: boolean;
};

const STATUS_LABEL: Record<StepStatus, string> = {
  done: "concluída",
  current: "etapa atual",
  error: "com erro",
  upcoming: "pendente",
};

// Indicador de progresso multi-step. `onStepClick` só deve ser chamado pra
// etapas concluídas (o caller decide — aqui só repassamos o índice).
//
// `flex-wrap` em vez do antigo `overflow-x-auto`: um wizard com várias etapas
// (ex: Empresa, 6 passos) não cabia numa linha só dentro de um formulário de
// largura contida, forçando scroll horizontal dentro do próprio card — na
// prática, a última etapa ficava fora da área visível sem indicação clara de
// que dava pra rolar. Com wrap, etapas extras descem pra uma segunda linha em
// vez de vazar/cortar.
//
// No celular (04/12/2026, BUG-1075) as etapas viram a fileira compacta: só
// os números, ligados, e embaixo o nome da etapa atual com "etapa 2 de 7".
// Desde 26/10/2026 elas empilhavam em lista vertical, que ocupava a primeira
// dobra inteira (as 7 da Nova empresa) e empurrava o formulário para baixo.
// Do `sm` para cima, a fileira com os nomes; quando quebra, a ligação do fim
// de cada linha some (`useLigacoesSemPontaSolta`) em vez de ficar solta.
//
// Lista ordenada com `aria-current="step"`, e não `tablist`/`tab` (07/10/2026):
// não há `tabpanel` do outro lado, e o leitor de tela anunciava "aba 1 de 6"
// num assistente — o mesmo erro que o `SegmentedControl` descreve.
export function Stepper({ steps, onStepClick, compacto = false }: Props) {
  const fileira = useRef<HTMLOListElement>(null);
  useLigacoesSemPontaSolta(fileira, steps.map((s) => s.label).join("|"));
  const indiceAtual = Math.max(0, steps.findIndex((s) => s.status === "current"));
  const atual = steps[indiceAtual];

  function botao(step: StepDef, i: number, comRotulo: boolean) {
    const desabilitada = step.disabled ?? step.status === "upcoming";
    // Desabilitada com o motivo: `aria-disabled`, para o foco e a dica chegarem.
    const comMotivo = desabilitada && Boolean(step.dica);
    return (
      <button
        type="button"
        disabled={desabilitada && !comMotivo}
        aria-disabled={comMotivo || undefined}
        data-dica={comMotivo ? step.dica : undefined}
        aria-current={step.status === "current" ? "step" : undefined}
        aria-invalid={step.status === "error" ? true : undefined}
        aria-label={`${i + 1}. ${step.label} — ${step.status === "upcoming" && step.disabled === false ? "disponível" : STATUS_LABEL[step.status]}${comMotivo ? `. ${step.dica}` : ""}`}
        onClick={() => {
          if (!desabilitada) onStepClick?.(i);
        }}
        className={`flex items-center gap-2.5 ${desabilitada ? "cursor-not-allowed" : "cursor-pointer"}`}
      >
        <span
          // Concluída e atual em tom fixo nos dois temas (07/10/2026): o
          // verde e o azul do escuro com branco davam 2,05 e 3,28:1.
          className={`w-[30px] h-[30px] rounded-full flex items-center justify-center text-ui font-semibold flex-shrink-0 border-[1.5px] ${
            step.status === "done"
              ? "bg-success-solid border-success-solid text-white"
              : step.status === "current"
                ? "bg-brand-solid border-brand-solid text-on-brand"
                : step.status === "error"
                  ? "bg-danger-bg border-danger text-danger-fg"
                  : step.disabled === false ? "bg-surface-hover border-border-strong text-fg-secondary" : "bg-surface-hover border-border-strong text-fg-muted opacity-50"
          }`}
        >
          {i + 1}
        </span>
        {comRotulo && (
          <span
            className={`text-ui font-semibold whitespace-nowrap ${
              step.status === "current" || step.status === "done"
                ? "text-fg"
                : step.status === "error"
                  ? "text-danger"
                  : "text-fg-muted"
            }`}
          >
            {step.label}
          </span>
        )}
      </button>
    );
  }

  // A ligação depois da etapa: na fileira compacta ela estica até a próxima;
  // na de nomes tem largura fixa da escala.
  function ligacao(step: StepDef, naCompacta: boolean) {
    return (
      <span
        aria-hidden
        data-ligacao={naCompacta ? undefined : ""}
        className={`h-[1.5px] ${naCompacta ? "mx-0.5 min-w-1 flex-1" : `mx-2.5 ${compacto ? "w-6" : "w-14"} flex-shrink-0`} ${
          step.status === "done" ? "bg-success" : "bg-border-strong"
        }`}
      />
    );
  }

  return (
    <div className="px-6 py-5 border-b border-border">
      <div className="sm:hidden">
        <ol className="flex items-center">
          {steps.map((step, i) => (
            <li key={step.label} className={`flex items-center ${i < steps.length - 1 ? "flex-1" : ""}`}>
              {botao(step, i, false)}
              {i < steps.length - 1 && ligacao(step, true)}
            </li>
          ))}
        </ol>
        {atual && (
          <p className="mt-2.5 text-ui">
            <span className="font-semibold text-fg">{atual.label}</span>
            <span className="text-fg-muted">
              {" "}
              · etapa {indiceAtual + 1} de {steps.length}
            </span>
          </p>
        )}
      </div>
      <ol ref={fileira} className="hidden sm:flex sm:flex-wrap sm:items-center sm:justify-center sm:gap-y-3">
        {steps.map((step, i) => (
          <li key={step.label} className="flex items-center">
            {botao(step, i, true)}
            {i < steps.length - 1 && ligacao(step, false)}
          </li>
        ))}
      </ol>
    </div>
  );
}
