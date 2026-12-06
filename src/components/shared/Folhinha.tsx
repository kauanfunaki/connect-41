// A folhinha (04/12/2026, FUN-1066): a data de hoje como uma folha de
// calendário — a faixa de cima na cor da marca com o mês abreviado, e o dia
// grande embaixo, na fonte de display. Nasceu no cartão do dia do Início.
//
// O corpo é papel branco com número escuro nos dois temas, como uma folhinha
// de verdade (pedido do Kauan): os tokens `--c41-folhinha-papel` e
// `--c41-folhinha-tinta` não mudam no escuro. Regra em
// docs/DESIGN-SYSTEM-ENTRADA-DO-DIA.md.

type Props = {
  /** "dez" — vai em caixa alta. */
  mes: string;
  dia: number;
  /** A data por extenso, para o leitor de tela ("4 de dezembro"). */
  porExtenso: string;
  /** "AAAA-MM-DD", no `dateTime`. */
  data: string;
  className?: string;
};

export function Folhinha({ mes, dia, porExtenso, data, className = "" }: Props) {
  return (
    <time
      dateTime={data}
      className={`block w-14 flex-none overflow-hidden rounded-md border border-border bg-folhinha-papel text-center shadow-xs ${className}`.trim()}
    >
      {/* A data por extenso em texto para o leitor de tela (05/12/2026,
          MEL-1083): o aria-label no <time>, que não tem papel, é proibido
          (axe, aria-prohibited-attr, no Início). */}
      <span className="sr-only">{porExtenso}</span>
      <span aria-hidden className="block bg-brand-solid py-0.5 text-micro font-semibold uppercase tracking-wide text-on-brand">
        {mes}
      </span>
      <span aria-hidden className="block pb-1.5 pt-1 font-display text-title font-bold leading-none text-folhinha-tinta tnum">
        {dia}
      </span>
    </time>
  );
}
