"use client";

import { useCallback, useRef } from "react";
import { lerCartaoDePerfilAction } from "@/app/(app)/configuracoes/perfil-actions";
import { ContextoDoCartaoDePerfil, type ResultadoDoCartaoNaTela } from "@/components/shared/CartaoDaPessoa";

/** Quanto tempo um cartão já aberto vale sem buscar de novo. */
const VALIDADE_MS = 2 * 60 * 1000;

/**
 * Liga o cartão de perfil (FUN-1193) no app interno: fica no layout do grupo
 * `(app)`, em volta do casco. Guarda os cartões abertos por dois minutos, para
 * abrir o mesmo colega de novo não buscar outra vez; erro não fica guardado.
 */
export function ProvedorDoCartaoDePerfil({ children }: { children: React.ReactNode }) {
  const guardados = useRef(new Map<string, { em: number; resultado: Promise<ResultadoDoCartaoNaTela> }>());
  const ler = useCallback((usuarioId: string) => {
    const agora = Date.now();
    const ja = guardados.current.get(usuarioId);
    if (ja && agora - ja.em < VALIDADE_MS) return ja.resultado;
    const resultado = lerCartaoDePerfilAction(usuarioId).then((r) => {
      if ("erro" in r) guardados.current.delete(usuarioId);
      return r;
    });
    guardados.current.set(usuarioId, { em: agora, resultado });
    resultado.catch(() => guardados.current.delete(usuarioId));
    return resultado;
  }, []);
  return <ContextoDoCartaoDePerfil.Provider value={ler}>{children}</ContextoDoCartaoDePerfil.Provider>;
}
