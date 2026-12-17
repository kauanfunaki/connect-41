"use client";

import { useCallback, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * A ação de uma aba no alto da tela (17/12/2026, decisão "Sempre no alto, à
 * direita" da página dos topos, MEL-1416).
 *
 * O "+ Novo" fica no mesmo lugar em todas as telas: à direita do título. Numa
 * tela com abas, o botão é o da aba aberta, e quem sabe montá-lo é o conteúdo
 * da aba, que lê as próprias opções. O cabeçalho reserva o lugar
 * (`LugarDaAcao`) e a aba põe o botão nele (`AcaoNoAlto`).
 *
 * Quando a página já tem os dados do botão, passe-o direto no `action` do
 * `PageHeader`: isto é só para o botão que nasce dentro da aba.
 */
const ID = "acao-no-alto";

/** O lugar no `action` do `PageHeader`. Um por tela; vazio, não ocupa espaço. */
export function LugarDaAcao() {
  return <div id={ID} className="flex flex-wrap items-center gap-2 empty:hidden" />;
}

const semAssinatura = () => () => {};

/** Põe os filhos no `LugarDaAcao` da tela. Sem o lugar, ficam onde estão. */
export function AcaoNoAlto({ children }: { children: ReactNode }) {
  // No servidor não há DOM: o botão entra ao hidratar, e o lugar dele é na
  // linha do título, que não muda de altura.
  const lugar = useSyncExternalStore(
    semAssinatura,
    useCallback(() => document.getElementById(ID) ?? "aqui", []),
    () => null
  );
  if (lugar === null || !children) return null;
  if (lugar === "aqui") return <>{children}</>;
  return createPortal(children, lugar);
}
