"use client";

import { startTransition, useActionState, useEffect, useId, useRef, useState } from "react";
import { unstable_rethrow } from "next/navigation";
import { chamarComSessao } from "@/lib/auth/sessaoNaAcao";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToastSeHouver } from "@/components/ui/Toast";

/** O que as ações do DP 2 devolvem: a frase de sucesso ou o erro, para a mesma linha do botão. */
export type EstadoDoDp2 = { ok: boolean; texto: string } | null;

export type AcaoDoDp2 = (anterior: EstadoDoDp2, dados: FormData) => Promise<EstadoDoDp2>;

/** Avisa os outros formulários do DP 2 da tela que uma ação terminou. */
const OUTRA_ACAO = "connect:dp2-acao";

/**
 * Formulário do DP: a ação de um botão (Calcular, Gerar o evento, Lançar o
 * adiantamento). As ações devolvem `EstadoDoDp2` e revalidam a tela; quem cria
 * e precisa ir para outra tela redireciona no servidor.
 *
 * Desde 09/12/2026 (MEL-1280, escolha X11 da página de opções do DP) o
 * resultado aparece num aviso rápido no canto ("Calculado: 12 pessoas"), e
 * não mais escrito ao lado do botão. A recusa ("Informe a vigência") vai no
 * aviso e continua ao lado do botão, como a recusa do `FormularioDeDownload`,
 * para quem precisa corrigir um campo. Cadastro e lançamento com campos vão
 * para janela com o rodapé padrão (`ModalDoDp2`, `JanelaDeCadastro`).
 */
export function FormularioDoDp2({
  acao,
  rotulo,
  rotuloEnviando = "Salvando…",
  variante = "primary",
  tamanho = "md",
  className = "",
  icone,
  confirmar,
  manterAposEnviar,
  aoConcluir,
  bloqueado,
  children,
}: {
  /**
   * O motivo de a pessoa ver a ação sem poder usá-la (08/12/2026, BUG-1273):
   * os campos e o botão ficam desabilitados, e o motivo aparece ao lado do
   * botão. A ação recusa com o mesmo texto, se chamada assim mesmo.
   */
  bloqueado?: string;
  /**
   * Chamado com o resultado de cada envio (25/11/2026, funcionalidade-767): para
   * quem guarda os campos em estado próprio limpar só depois do sucesso, como
   * o lançamento por rubrica.
   */
  aoConcluir?: (estado: NonNullable<EstadoDoDp2>) => void;
  /**
   * Campos que voltam com o valor enviado depois de um envio que deu certo
   * (19/11/2026, bug-795). O React limpa o formulário inteiro depois da ação;
   * no lançamento de eventos o colaborador fica, para lançar outra rubrica para
   * a mesma pessoa, e o resto (rubrica, horas, valor) volta limpo.
   */
  manterAposEnviar?: string[];
  /**
   * Pede confirmação antes de enviar (17/11/2026, bug-724): para o que a pessoa
   * não consegue desfazer sozinha, como fechar a competência.
   */
  confirmar?: { titulo: string; texto: string; rotulo: string };
  /** Ícone antes do rótulo: o "+" dos botões que criam ou adicionam. */
  icone?: React.ReactNode;
  acao: AcaoDoDp2;
  rotulo: string;
  rotuloEnviando?: string;
  variante?: "primary" | "secondary" | "danger" | "ghost";
  tamanho?: "xs" | "sm" | "md";
  className?: string;
  children?: React.ReactNode;
}) {
  // A ação que falha no caminho (sessão vencida, servidor reiniciando) vira o
  // texto ao lado do botão em vez de derrubar a página (bug-1055); com a
  // sessão vencida, renova e repete uma vez.
  const eu = useId();
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>(
    (anterior, dados) => {
      // Avisa no envio: o formulário que apaga uma linha some com ela antes de ver o resultado.
      window.dispatchEvent(new CustomEvent(OUTRA_ACAO, { detail: eu }));
      return chamarComSessao(() => acao(anterior, dados), {
        renovar: () => fetch("/api/auth/refresh", { method: "POST" }).then((r) => r.ok),
        falha: (texto) => ({ ok: false, texto }),
        repassar: unstable_rethrow,
      });
    },
    null
  );
  const formulario = useRef<HTMLFormElement>(null), [perguntando, setPerguntando] = useState(false);
  // Com campos a manter (bug-795), o envio é por onSubmit: com `action`, o
  // React limpa o formulário inteiro ao fim da ação, e a volta dos campos
  // brigava com essa limpeza. Aqui a limpeza é nossa, depois do sucesso.
  const limparDepois = useRef(false);
  useEffect(() => {
    const f = formulario.current;
    if (!f || !estado?.ok || !limparDepois.current || !manterAposEnviar) return;
    limparDepois.current = false;
    limparMenos(f, manterAposEnviar);
  }, [estado, manterAposEnviar]);
  // O resultado de outra ação na mesma tela torna este velho (achado da
  // validação das funcionalidades 752 e 747: depois de excluir o horário, o
  // "Horário criado" seguia ao lado do botão de criar). Quando outro formulário
  // do DP 2 é enviado, este esconde o seu texto até o próximo resultado dele.
  const [ultimoVisto, setUltimoVisto] = useState<EstadoDoDp2>(null);
  const [escondido, setEscondido] = useState(false);
  if (estado !== ultimoVisto) {
    setUltimoVisto(estado);
    setEscondido(false);
  }
  useEffect(() => {
    const ouvir = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== eu) setEscondido(true);
    };
    window.addEventListener(OUTRA_ACAO, ouvir);
    return () => window.removeEventListener(OUTRA_ACAO, ouvir);
  }, [eu]);
  // O resultado no aviso rápido (X11): uma vez por resultado novo.
  const avisos = useToastSeHouver();
  const avisado = useRef<EstadoDoDp2>(null);
  useEffect(() => {
    if (!estado || !avisos || avisado.current === estado) return;
    avisado.current = estado;
    if (estado.ok) avisos.success(estado.texto);
    else avisos.error(estado.texto);
  }, [estado, avisos]);
  const concluir = useRef(aoConcluir);
  useEffect(() => {
    concluir.current = aoConcluir;
  });
  useEffect(() => {
    if (estado) concluir.current?.(estado);
  }, [estado]);
  const aoEnviar = manterAposEnviar
    ? (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        limparDepois.current = true;
        startTransition(() => enviar(dados));
      }
    : undefined;
  return (
    <form ref={formulario} action={manterAposEnviar ? undefined : enviar} onSubmit={aoEnviar} className={className}>
      {bloqueado ? (
        <fieldset disabled className="contents">
          {children}
        </fieldset>
      ) : (
        children
      )}
      <div className={`flex flex-wrap items-center gap-3 ${children ? "mt-4" : ""}`}>
        <Button type={confirmar ? "button" : "submit"} onClick={confirmar ? () => { if (formulario.current?.reportValidity()) setPerguntando(true); } : undefined} variant={variante} size={tamanho} loading={enviando} loadingLabel={rotuloEnviando} disabled={!!bloqueado} title={bloqueado}>
          {icone}
          {rotulo}
        </Button>
        {bloqueado && <span className="text-helper text-fg-muted">{bloqueado}</span>}
        {confirmar && (
          <ConfirmDialog open={perguntando} title={confirmar.titulo} description={confirmar.texto} confirmLabel={confirmar.rotulo}
            onConfirm={() => { setPerguntando(false); formulario.current?.requestSubmit(); }} onCancel={() => setPerguntando(false)} />
        )}
        {/* Sem provedor de avisos (teste, página fora do app), o resultado fica ao lado do botão. */}
        {estado && !escondido && (!estado.ok || !avisos) && (
          <span role={avisos ? undefined : "status"} className={`text-helper ${estado.ok ? "text-success-fg" : "text-danger"}`}>
            {estado.texto}
          </span>
        )}
      </div>
    </form>
  );
}

/**
 * Limpa os campos do formulário, menos os de `manter` e os escondidos (que
 * levam o contexto, como a competência). O `select.value = ""` passa pelo
 * aviso do Select do Connect, que atualiza o que mostra.
 */
function limparMenos(f: HTMLFormElement, manter: readonly string[]): void {
  for (const el of Array.from(f.elements)) {
    if (el instanceof HTMLSelectElement) {
      if (!el.name || manter.includes(el.name) || el.value === "") continue;
      el.value = "";
      el.dispatchEvent(new Event("change", { bubbles: true }));
    } else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      if (!el.name || manter.includes(el.name) || el.type === "hidden" || el.type === "checkbox" || el.type === "radio" || el.value === "") continue;
      el.value = "";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
}
