"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import { unstable_rethrow } from "next/navigation";
import { FormFooter } from "@/components/ui/FormFooter";
import { useToastSeHouver } from "@/components/ui/Toast";
import { chamarComSessao } from "@/lib/auth/sessaoNaAcao";
import type { AcaoDoDp2, EstadoDoDp2 } from "@/components/dp2/Formulario";

/**
 * Uma seção de configuração do DP com o rodapé padrão (09/12/2026, MEL-1280,
 * escolhas X11 e X19 da página de opções do DP): as contas da folha. Era o
 * formulário do DP, com o botão à esquerda e o resultado escrito ao lado; o
 * resultado agora vai no aviso rápido, e a recusa também no rodapé.
 */
export function FormularioDeConfiguracao({ acao, rotulo, children }: { acao: AcaoDoDp2; rotulo: string; children: React.ReactNode }) {
  const avisos = useToastSeHouver();
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>(
    (anterior, dados) =>
      chamarComSessao(() => acao(anterior, dados), {
        renovar: () => fetch("/api/auth/refresh", { method: "POST" }).then((r) => r.ok),
        falha: (texto) => ({ ok: false, texto }),
        repassar: unstable_rethrow,
      }),
    null,
  );
  const avisado = useRef<EstadoDoDp2>(null);
  useEffect(() => {
    if (!estado || avisado.current === estado) return;
    avisado.current = estado;
    if (estado.ok) avisos?.success(estado.texto);
    else avisos?.error(estado.texto);
  }, [estado, avisos]);
  return (
    <form
      // onSubmit: o React não limpa os campos ao terminar (como no `ModalDoDp2`).
      onSubmit={(e) => {
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        startTransition(() => enviar(dados));
      }}
    >
      {children}
      <FormFooter pending={enviando} submitLabel={rotulo} erro={estado && !estado.ok ? estado.texto : undefined} />
    </form>
  );
}
