"use client";

import { useEffect, useLayoutEffect, type RefObject } from "react";

// No servidor o `useLayoutEffect` só avisa; lá não há o que medir.
const useAntesDePintar = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Esconde a ligação que ficaria solta no fim de uma linha quando as etapas
 * quebram (04/12/2026, BUG-1075): "Contato ——" no fim da primeira linha da
 * Nova empresa, sem ligar a nada. Cada `<li>` da lista leva a ligação **depois**
 * da etapa, marcada com `data-ligacao`; a do último item de cada linha ganha
 * `data-solta` (o globals.css a esconde com `visibility`, que não muda a
 * largura — sumir de vez poderia trazer a etapa seguinte de volta à linha e
 * fazer a marca piscar).
 *
 * `chave` muda quando as etapas mudam (os rótulos), para medir de novo.
 */
export function useLigacoesSemPontaSolta(lista: RefObject<HTMLOListElement | null>, chave: string) {
  useAntesDePintar(() => {
    const ol = lista.current;
    if (!ol) return;
    const marcar = () => {
      const itens = Array.from(ol.children) as HTMLElement[];
      itens.forEach((li, i) => {
        const ligacao = li.querySelector<HTMLElement>("[data-ligacao]");
        if (!ligacao) return;
        const proximo = itens[i + 1];
        // Na linha de baixo: o topo do próximo passa do meio deste.
        const solta = !proximo || proximo.offsetTop > li.offsetTop + li.offsetHeight / 2;
        ligacao.toggleAttribute("data-solta", solta);
      });
    };
    marcar();
    // A marca não muda o tamanho da lista (é `visibility`), então medir de novo
    // a cada mudança de tamanho não entra em laço. A altura conta: a fonte que
    // chega depois muda a quebra sem mudar a largura.
    const observador = new ResizeObserver(marcar);
    observador.observe(ol);
    return () => observador.disconnect();
  }, [lista, chave]);
}
