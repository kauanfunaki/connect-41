import type { ReactNode } from "react";

export type PassoNumerado = {
  chave: string;
  /** O que fazer neste passo: a frase, e o que mais ele pedir (o comando para copiar). */
  conteudo: ReactNode;
};

/**
 * Um roteiro para a pessoa seguir fora da tela, passo a passo (10/12/2026,
 * BUG-1321, o "Como baixar ou restaurar" do backup): o número num círculo,
 * como as etapas do `EtapasNumeradas` e do `Stepper`, e o passo ao lado — a
 * frase em `text-ui` e, quando o passo é rodar um comando, o
 * `CodigoParaCopiar` logo embaixo dela.
 *
 * Não é o `EtapasNumeradas`: aquele é navegação (cada etapa é um link e uma
 * delas é a atual). Aqui nada é clicável, só se lê na ordem. O número vem do
 * `<ol>` para o leitor de tela; o círculo é decorativo. Regra em
 * docs/DESIGN-SYSTEM-PASSO-A-PASSO.md.
 */
export function PassosNumerados({ passos, "aria-label": rotulo, className = "" }: { passos: readonly PassoNumerado[]; "aria-label"?: string; className?: string }) {
  return (
    <ol aria-label={rotulo} className={`flex flex-col gap-3 ${className}`.trim()}>
      {passos.map((p, i) => (
        <li key={p.chave} className="flex items-start gap-3">
          <span
            aria-hidden
            className="flex size-6 shrink-0 items-center justify-center rounded-full border border-border-strong text-helper font-semibold text-fg-secondary tabular-nums"
          >
            {i + 1}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5 text-ui text-fg">{p.conteudo}</div>
        </li>
      ))}
    </ol>
  );
}
