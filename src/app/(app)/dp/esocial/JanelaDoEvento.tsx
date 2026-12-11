"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { useToastSeHouver } from "@/components/ui/Toast";
import type { AcaoDoDp2, EstadoDoDp2 } from "@/components/dp2/Formulario";

/**
 * A janela de um evento do eSocial (09/12/2026, MEL-1280, escolhas E2 e X10):
 * os ~15 formulários que ficavam abertos na tela viraram uma janela cada, com
 * o rodapé padrão, aberta pelo menu "Gerar evento ▾" (`?gerar=S-2230`). O que
 * está aberto mora na URL, então a ficha da pessoa e o Painel do DP abrem a
 * janela certa com a pessoa escolhida (`&pessoa=`).
 *
 * É o `ModalDoDp2` com o resultado no aviso rápido (X11): gerado o evento, a
 * janela fecha e o "S-2230 de Ana pronto na fila" aparece no canto. A recusa
 * fica no rodapé, com o que foi digitado.
 */
export function JanelaDoEvento({
  titulo,
  apoio,
  acao,
  rotulo = "Gerar o evento",
  fecharHref,
  largura = "max-w-3xl",
  children,
}: {
  titulo: string;
  apoio?: React.ReactNode;
  acao: AcaoDoDp2;
  rotulo?: string;
  fecharHref: string;
  largura?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const fechar = () => router.push(fecharHref, { scroll: false });
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>(acao, null);
  const avisos = useToastSeHouver();
  const visto = useRef<EstadoDoDp2>(null);

  useEffect(() => {
    if (!estado?.ok || visto.current === estado) return;
    visto.current = estado;
    avisos?.success(estado.texto);
    router.push(fecharHref, { scroll: false });
  }, [estado, avisos, fecharHref, router]);

  return (
    <Modal open onClose={fechar} title={titulo} maxWidth={largura}>
      {apoio && <p className="text-helper text-fg-muted -mt-1 mb-3">{apoio}</p>}
      <form
        // onSubmit: com action={enviar} o React limpa o formulário ao terminar,
        // e quem errou um campo perdia o que tinha digitado (como no ModalDoDp2).
        onSubmit={(e) => {
          e.preventDefault();
          const dados = new FormData(e.currentTarget);
          startTransition(() => enviar(dados));
        }}
      >
        {children}
        <FormFooter fixo="modal" pending={enviando} submitLabel={rotulo} pendingLabel="Gerando…" onCancel={fechar} erro={estado && !estado.ok ? estado.texto : undefined} />
      </form>
    </Modal>
  );
}
