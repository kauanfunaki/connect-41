"use client";

import { useEffect } from "react";

/**
 * Põe o foco no campo que o endereço pediu (`?campo=cpf`), 15/12/2026,
 * MEL-1349: o "Corrigir" do eSocial abre a tela de destino já no campo que
 * falta, em vez de deixar a pessoa procurar.
 *
 * Roda depois da abertura da janela (que põe o foco no primeiro campo) e,
 * quando o campo está numa etapa escondida do `Stepper` (`[data-step]`), clica
 * na etapa dele antes, pelo rótulo do botão da etapa ("2. Endereço — …").
 * Campo que não existe na tela: nada acontece.
 */
export function FocoNoCampo({ id }: { id: string | null | undefined }) {
  useEffect(() => {
    if (!id) return;
    let quadro = 0;
    const levar = (tentativas: number) => {
      if (tentativas <= 0) return;
      const campo = document.getElementById(id);
      if (!campo) {
        quadro = requestAnimationFrame(() => levar(tentativas - 1));
        return;
      }
      const etapa = campo.closest<HTMLElement>("[data-step]");
      if (etapa && etapa.offsetParent === null) {
        const n = Number(etapa.dataset.step);
        document.querySelector<HTMLButtonElement>(`button[aria-label^="${n + 1}. "]`)?.click();
        quadro = requestAnimationFrame(() => levar(tentativas - 1));
        return;
      }
      campo.focus({ preventScroll: true });
      campo.scrollIntoView({ block: "center" });
    };
    quadro = requestAnimationFrame(() => levar(10));
    return () => cancelAnimationFrame(quadro);
  }, [id]);
  return null;
}
