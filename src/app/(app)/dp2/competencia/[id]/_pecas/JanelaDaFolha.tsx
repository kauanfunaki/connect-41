"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { useToastSeHouver } from "@/components/ui/Toast";
import type { AcaoDoDp2, EstadoDoDp2 } from "@/components/dp2/Formulario";

/**
 * Uma janela da folha de uma competência (09/12/2026, MEL-1280, escolhas
 * X10/X11 da página de opções do DP): o que antes era formulário sempre aberto
 * na etapa (outras bases de INSS, retenções, acertar a data, reabrir, anexar a
 * GFD) abre por cima da folha, com o rodapé padrão. O que está aberto vai na
 * URL (`?janela=`), então o item do "Mais ações" é um link e o voltar do
 * navegador fecha. Deu certo: o resultado vai no aviso rápido e a janela
 * fecha; deu errado, a recusa fica no rodapé e nada do que se digitou se perde.
 *
 * Sem `acao`, é só a janela (o link do cliente, a importação, o lançamento
 * por rubrica, que têm os próprios botões).
 */
export function JanelaDaFolha({
  titulo,
  apoio,
  acao,
  rotulo,
  rotuloEnviando,
  variante,
  fecharHref,
  largura = "max-w-2xl",
  children,
}: {
  titulo: string;
  apoio?: React.ReactNode;
  acao?: AcaoDoDp2;
  rotulo?: string;
  rotuloEnviando?: string;
  variante?: "primary" | "danger";
  fecharHref: string;
  largura?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const fechar = () => router.push(fecharHref, { scroll: false });
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>(acao ?? (async () => null), null);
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
      {acao ? (
        <form
          // onSubmit, e não action: com action o React limpa o formulário ao
          // terminar, e quem errou um campo perderia o que digitou.
          onSubmit={(e) => {
            e.preventDefault();
            const dados = new FormData(e.currentTarget);
            startTransition(() => enviar(dados));
          }}
        >
          {children}
          <FormFooter
            fixo="modal"
            pending={enviando}
            submitLabel={rotulo}
            pendingLabel={rotuloEnviando}
            submitVariant={variante}
            onCancel={fechar}
            erro={estado && !estado.ok ? estado.texto : undefined}
          />
        </form>
      ) : (
        children
      )}
    </Modal>
  );
}
