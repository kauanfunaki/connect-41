"use client";

import { ICONES_DO_SETOR, type IconeDoSetor } from "@/lib/setores/iconeDoSetor";
import { DESENHO_DO_ICONE } from "@/components/shared/SimboloDoSetor";

type Props = {
  /** Nome do campo no formulário. */
  name: string;
  valor: IconeDoSetor;
  onChange: (icone: IconeDoSetor) => void;
};

/**
 * A escolha do ícone do setor no Editar setor (04/12/2026, MEL-1061): os
 * ícones numa grade, um rádio por ícone — o leitor de tela lê o nome de cada
 * um, e as setas andam entre eles como em qualquer grupo de rádios. O marcado
 * fica com a borda e o fundo da marca, como a cor escolhida no `SeletorDeCor`.
 */
export function SeletorDeIconeDoSetor({ name, valor, onChange }: Props) {
  return (
    <div role="radiogroup" aria-label="Ícone do setor" className="flex flex-wrap gap-1.5">
      {ICONES_DO_SETOR.map(({ chave, rotulo }) => {
        const Desenho = DESENHO_DO_ICONE[chave];
        return (
          <label key={chave} data-dica={rotulo} className="relative cursor-pointer">
            <input
              type="radio"
              name={name}
              value={chave}
              checked={valor === chave}
              onChange={() => onChange(chave)}
              aria-label={rotulo}
              className="peer sr-only"
            />
            <span className="inline-flex size-9 items-center justify-center rounded-md border border-border bg-surface text-fg-secondary transition-colors hover:bg-surface-hover peer-checked:border-brand peer-checked:bg-brand-subtle peer-checked:text-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand">
              <Desenho size={17} aria-hidden />
            </span>
          </label>
        );
      })}
    </div>
  );
}
