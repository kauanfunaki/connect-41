"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { chamarComSessao } from "@/lib/auth/sessaoNaAcao";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FormFooter } from "@/components/ui/FormFooter";
import { Modal } from "@/components/ui/Modal";
import { useToastSeHouver } from "@/components/ui/Toast";
import type { AcaoDoDp2, EstadoDoDp2 } from "@/components/dp2/Formulario";

export type BotaoDaJanela = { rotulo: string; variante?: "primary" | "secondary" | "ghost"; tamanho?: "xs" | "sm" | "md"; icone?: React.ReactNode };

/**
 * Um lançamento do DP numa janela com o rodapé padrão (09/12/2026, MEL-1280,
 * escolhas X10 e X11 da página de opções do DP): "+ Lançar", "+ Registrar…",
 * as ações em lote da lista de colaboradores e as do "⋯" da linha. O
 * formulário que ficava sempre aberto embaixo da lista vira esta janela:
 * Cancelar · o botão que diz o que cria. Deu certo, fecha, avisa no canto e a
 * tela recarrega os dados; deu errado, o erro fica no rodapé e os campos ficam.
 *
 * - Com `botao`, a janela tem o próprio botão; sem ele, quem usa controla
 *   (`aberta` e `aoFechar`), como o "⋯" da linha e a barra do lote.
 * - `ocultos` vai no formulário como campos escondidos: os colaboradores
 *   marcados na lista, o colaborador da linha.
 * - `bloqueado` (só pelo "Também em…", BUG-1273): os campos e o botão ficam
 *   desabilitados, com o motivo no rodapé. A ação recusa do mesmo jeito.
 */
export function JanelaDeAcaoDoDp2({
  acao,
  titulo,
  apoio,
  rotulo,
  botao,
  aberta: abertaControlada,
  aoFechar,
  abertaDeInicio = false,
  bloqueado,
  ocultos,
  confirmar,
  maxWidth = "max-w-lg",
  children,
}: {
  acao: AcaoDoDp2;
  titulo: string;
  apoio?: React.ReactNode;
  /** O botão do rodapé, que diz o que cria ("Lançar", "Registrar a advertência"). */
  rotulo: string;
  botao?: BotaoDaJanela;
  aberta?: boolean;
  aoFechar?: () => void;
  abertaDeInicio?: boolean;
  bloqueado?: string | null;
  ocultos?: Record<string, string | readonly string[]>;
  /** Pede confirmação antes de enviar: para o que não se desfaz sozinho. */
  confirmar?: { titulo: string; texto: string; rotulo: string };
  maxWidth?: string;
  children: React.ReactNode;
}) {
  const [abertaInterna, setAbertaInterna] = useState(abertaDeInicio);
  const aberta = abertaControlada ?? abertaInterna;
  const fechar = () => {
    setAbertaInterna(false);
    aoFechar?.();
  };
  return (
    <>
      {botao && (
        <Button type="button" variant={botao.variante ?? "secondary"} size={botao.tamanho ?? "sm"} onClick={() => setAbertaInterna(true)}>
          {botao.icone}
          {botao.rotulo}
        </Button>
      )}
      <Modal open={aberta} onClose={fechar} title={titulo} maxWidth={maxWidth}>
        {aberta && (
          <FormularioDaJanela acao={acao} rotulo={rotulo} apoio={apoio} bloqueado={bloqueado} ocultos={ocultos} confirmar={confirmar} fechar={fechar}>
            {children}
          </FormularioDaJanela>
        )}
      </Modal>
    </>
  );
}

function FormularioDaJanela({
  acao,
  rotulo,
  apoio,
  bloqueado,
  ocultos,
  confirmar,
  fechar,
  children,
}: {
  acao: AcaoDoDp2;
  rotulo: string;
  apoio?: React.ReactNode;
  bloqueado?: string | null;
  ocultos?: Record<string, string | readonly string[]>;
  confirmar?: { titulo: string; texto: string; rotulo: string };
  fechar: () => void;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const avisos = useToastSeHouver();
  const formulario = useRef<HTMLFormElement>(null);
  const [perguntando, setPerguntando] = useState(false);
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>(
    (anterior, dados) =>
      chamarComSessao(() => acao(anterior, dados), {
        renovar: () => fetch("/api/auth/refresh", { method: "POST" }).then((r) => r.ok),
        falha: (texto) => ({ ok: false, texto }),
        repassar: unstable_rethrow,
      }),
    null
  );
  const visto = useRef<EstadoDoDp2>(null);
  useEffect(() => {
    if (!estado || visto.current === estado || !estado.ok) return;
    visto.current = estado;
    avisos?.success(estado.texto);
    fechar();
    router.refresh();
  }, [estado, avisos, fechar, router]);

  const mandar = () => {
    const f = formulario.current;
    if (!f) return;
    const dados = new FormData(f);
    startTransition(() => enviar(dados));
  };

  return (
    <form
      ref={formulario}
      // onSubmit, e não action: com action o React limpa os campos ao fim, e
      // quem errou um campo perdia o que tinha digitado (o mesmo do ModalDoDp2).
      onSubmit={(e) => {
        e.preventDefault();
        if (bloqueado) return;
        if (confirmar) setPerguntando(true);
        else mandar();
      }}
    >
      {apoio && <p className="-mt-1 mb-3 text-helper text-fg-muted">{apoio}</p>}
      {Object.entries(ocultos ?? {}).flatMap(([nome, valor]) =>
        (typeof valor === "string" ? [valor] : valor).map((v) => <input key={`${nome}:${v}`} type="hidden" name={nome} value={v} />)
      )}
      {bloqueado ? (
        <fieldset disabled className="contents">
          {children}
        </fieldset>
      ) : (
        children
      )}
      <FormFooter
        fixo="modal"
        pending={enviando}
        submitLabel={rotulo}
        onCancel={fechar}
        submitDisabled={!!bloqueado}
        nota={bloqueado ?? undefined}
        erro={estado && !estado.ok ? estado.texto : undefined}
      />
      {confirmar && (
        <ConfirmDialog
          open={perguntando}
          title={confirmar.titulo}
          description={confirmar.texto}
          confirmLabel={confirmar.rotulo}
          pending={enviando}
          onConfirm={() => {
            setPerguntando(false);
            mandar();
          }}
          onCancel={() => setPerguntando(false)}
        />
      )}
    </form>
  );
}
