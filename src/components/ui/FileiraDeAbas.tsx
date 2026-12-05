"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

// No servidor o `useLayoutEffect` só avisa; lá não há o que medir.
const useMedidaAntesDePintar = typeof window === "undefined" ? useEffect : useLayoutEffect;

type Props = {
  /** `nav` nas `AbasDeLink`, `div` com `role="tablist"` nas `Tabs`. */
  como: "nav" | "div";
  /** A chave da aba ativa: mudou, a fileira rola até ela. */
  ativa: string;
  className: string;
  children: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "className" | "children">;

/**
 * A fileira das abas (`Tabs` e `AbasDeLink`) que rola de lado quando as abas
 * não cabem (04/12/2026, BUG-1075, pente fino de responsividade). No celular
 * elas encolhiam e os rótulos ficavam uns por cima dos outros, ou a última
 * sumia na borda sem sinal de que havia mais.
 *
 * - A borda do lado em que ainda há aba esmaece (`.c41-fileira-rolavel` no
 *   globals.css): é o sinal de que a fileira rola.
 * - A aba ativa entra à vista ao montar e quando muda (a ficha aberta na
 *   aba Histórico, a última, mostrava a primeira).
 */
export function FileiraDeAbas({ como: Tag, ativa, className, children, ...resto }: Props) {
  const ref = useRef<HTMLElement>(null);
  const [mais, setMais] = useState({ antes: false, depois: false });

  // A aba ativa à vista, só na horizontal: o `scrollIntoView` rolaria a página também.
  useMedidaAntesDePintar(() => {
    const fileira = ref.current;
    const aba = fileira?.querySelector<HTMLElement>('[aria-current="page"], [aria-selected="true"]');
    if (!fileira || !aba || fileira.scrollWidth <= fileira.clientWidth) return;
    const inicio = aba.offsetLeft;
    const fim = inicio + aba.offsetWidth;
    if (inicio >= fileira.scrollLeft && fim <= fileira.scrollLeft + fileira.clientWidth) return;
    fileira.scrollLeft = Math.max(0, inicio - (fileira.clientWidth - aba.offsetWidth) / 2);
  }, [ativa]);

  useEffect(() => {
    const fileira = ref.current;
    if (!fileira) return;
    const medir = () => {
      const antes = fileira.scrollLeft > 1;
      const depois = fileira.scrollLeft + fileira.clientWidth < fileira.scrollWidth - 1;
      setMais((m) => (m.antes === antes && m.depois === depois ? m : { antes, depois }));
    };
    medir();
    fileira.addEventListener("scroll", medir, { passive: true });
    const observador = new ResizeObserver(medir);
    observador.observe(fileira);
    return () => {
      fileira.removeEventListener("scroll", medir);
      observador.disconnect();
    };
  }, []);

  return (
    <Tag
      {...resto}
      ref={ref as React.Ref<HTMLDivElement>}
      className={`c41-fileira-rolavel relative ${className}`.trim()}
      data-mais-antes={mais.antes || undefined}
      data-mais-depois={mais.depois || undefined}
    >
      {children}
    </Tag>
  );
}
