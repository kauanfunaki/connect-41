"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { Stepper, type StepStatus } from "@/components/ui/Stepper";
import { useToastSeHouver } from "@/components/ui/Toast";
import type { AcaoDoDp2, EstadoDoDp2 } from "@/components/dp2/Formulario";

/**
 * A janela dos cadastros das convenções (15/12/2026, MEL-1349): a convenção e
 * o sindicato patronal.
 *
 * Com `etapas`, o cadastro em etapas numeradas como a janela do contrato do
 * colaborador (`JanelaDoContrato`): o `Stepper` no alto, "Próxima: …" no
 * rodapé e o gravar valendo em qualquer etapa. Todas as etapas ficam no
 * formulário (as outras só escondidas), para o gravar enviar tudo; o campo
 * obrigatório de outra etapa leva até ela. Era a fileira de abas da
 * `AbasDaJanela` (Geral · Hora extra · Contribuição e licenças).
 *
 * `largura`: a do sindicato é maior, para a grade da contribuição patronal
 * caber sem rolar de lado. Gravado, fecha e avisa no canto.
 */
export function JanelaDeConvencoes({
  titulo,
  acao,
  rotulo,
  fecharHref,
  largura = "max-w-3xl",
  etapas,
  children,
}: {
  titulo: string;
  acao: AcaoDoDp2;
  rotulo: string;
  fecharHref: string;
  largura?: string;
  etapas?: { rotulo: string; conteudo: React.ReactNode }[];
  /** O que vem antes das etapas (o id escondido) ou, sem etapas, os campos. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const fechar = () => router.push(fecharHref, { scroll: false });
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>(acao, null);
  const [etapa, setEtapa] = useState(0);
  const avisos = useToastSeHouver();
  const respondido = useRef<EstadoDoDp2>(null);

  useEffect(() => {
    if (!estado?.ok || respondido.current === estado) return;
    respondido.current = estado;
    avisos?.success(estado.texto);
    router.push(fecharHref, { scroll: false });
  }, [estado, avisos, fecharHref, router]);

  function salvar(e: React.FormEvent<HTMLFormElement>) {
    // onSubmit em vez de action={enviar}: com action, o React limpa o formulário
    // ao terminar, e quem errou um campo perdia o que tinha digitado.
    e.preventDefault();
    const f = e.currentTarget;
    const invalido = f.querySelector<HTMLInputElement>("input:invalid, select:invalid, textarea:invalid");
    if (invalido) {
      const i = Number(invalido.closest<HTMLElement>("[data-etapa]")?.dataset.etapa ?? etapa);
      setEtapa(i);
      requestAnimationFrame(() => invalido.reportValidity());
      return;
    }
    const dados = new FormData(f);
    startTransition(() => enviar(dados));
  }

  const ultima = !etapas || etapa === etapas.length - 1;
  return (
    <Modal open onClose={fechar} title={titulo} maxWidth={largura}>
      <form noValidate onSubmit={salvar}>
        {children}
        {etapas && (
          <>
            <div className="-mx-5 mb-2">
              <Stepper
                compacto
                steps={etapas.map((x, i) => ({ label: x.rotulo, status: (i === etapa ? "current" : i < etapa ? "done" : "upcoming") as StepStatus, disabled: false }))}
                onStepClick={setEtapa}
              />
            </div>
            {etapas.map((x, i) => (
              <section key={x.rotulo} data-etapa={i} hidden={etapa !== i} aria-label={`${i + 1}. ${x.rotulo}`} className="pt-3">
                {x.conteudo}
              </section>
            ))}
          </>
        )}
        <FormFooter
          fixo="modal"
          pending={enviando}
          submitLabel={rotulo}
          onCancel={fechar}
          secundaria={ultima ? undefined : { rotulo: `Próxima: ${etapas![etapa + 1].rotulo}`, onClick: () => setEtapa(etapa + 1) }}
          erro={estado && !estado.ok ? estado.texto : undefined}
        />
      </form>
    </Modal>
  );
}
