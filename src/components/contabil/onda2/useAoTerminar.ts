"use client";

import { useEffect, useRef } from "react";
import type { ActionState } from "@/lib/actionState";

/** Fecha o painel e avisa quando a ação termina sem erro (o padrão das telas de cadastro, como no Estoque). */
export function useAoTerminar(isPending: boolean, state: ActionState, aoTerminar: () => void) {
  const estavaEnviando = useRef(false);
  useEffect(() => {
    if (estavaEnviando.current && !isPending && !state?.error) aoTerminar();
    estavaEnviando.current = isPending;
  }, [isPending, state, aoTerminar]);
}
