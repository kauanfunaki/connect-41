"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Info, KeyRound, Lock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoDeSenha } from "@/components/ui/CampoDeSenha";
import { FormFooter } from "@/components/ui/FormFooter";
import type { TrocaSenhaState } from "@/app/(app)/configuracoes/actions";
import { Aviso } from "@/components/ui/Aviso";

type Acao = (prev: TrocaSenhaState, form: FormData) => Promise<TrocaSenhaState>;

type Props = {
  action: Acao;
};

/**
 * Sua conta › Segurança (04/12/2026, MEL-1059, escolha B do ponto 19): fechado,
 * o cartão é a linha "Senha" com "Alterar senha"; o botão abre a janela com a
 * senha atual, a nova e a confirmação, um campo embaixo do outro. Antes os três
 * campos ficavam sempre abertos na tela de quem só veio ver o perfil.
 */
export function AlterarSenhaForm({ action }: Props) {
  const [aberta, setAberta] = useState(false);
  // Cada abertura monta o formulário de novo: o erro e o que foi digitado na
  // vez anterior não voltam.
  const [vez, setVez] = useState(0);

  function abrir() {
    setVez((v) => v + 1);
    setAberta(true);
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex size-10 flex-shrink-0 items-center justify-center rounded-lg bg-surface-hover text-fg-secondary" aria-hidden>
          <Lock size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-ui font-medium text-fg">Senha</p>
          <p className="text-helper text-fg-muted">Trocar encerra todas as sessões, inclusive esta.</p>
        </div>
        <Button variant="secondary" onClick={abrir}>
          <KeyRound size={14} aria-hidden /> Alterar senha
        </Button>
      </div>

      <Modal open={aberta} onClose={() => setAberta(false)} title="Alterar senha">
        <FormularioDaSenha key={vez} action={action} fechar={() => setAberta(false)} />
      </Modal>
    </>
  );
}

function FormularioDaSenha({ action, fechar }: { action: Acao; fechar: () => void }) {
  const [state, formAction, isPending] = useActionState(action, null);
  const router = useRouter();

  const loggedOut = !!state && "loggedOut" in state;

  // Trocar a senha revoga todos os refresh tokens, inclusive o deste
  // navegador. Em vez de deixar a sessão morrer sozinha no próximo refresh
  // (até 15min depois, com um erro sem explicação), limpa os cookies e manda
  // pro login na hora.
  useEffect(() => {
    if (!loggedOut) return;
    let cancelled = false;
    (async () => {
      try {
        await fetch("/api/auth/logout", { method: "POST" });
      } finally {
        if (!cancelled) router.push("/login");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loggedOut, router]);

  if (loggedOut) {
    return (
      <Aviso tom="sucesso">
        Senha alterada. Todas as sessões foram encerradas — redirecionando para o login…
      </Aviso>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <CampoForm label="Senha atual" htmlFor="currentPassword" required>
        <CampoDeSenha id="currentPassword" name="currentPassword" autoComplete="current-password" required autoFocus />
      </CampoForm>
      <CampoForm label="Nova senha" htmlFor="newPassword" required dica="Mínimo de 8 caracteres.">
        <CampoDeSenha id="newPassword" name="newPassword" autoComplete="new-password" minLength={8} required />
      </CampoForm>
      <CampoForm label="Confirmar nova senha" htmlFor="confirmPassword" required>
        <CampoDeSenha id="confirmPassword" name="confirmPassword" autoComplete="new-password" minLength={8} required />
      </CampoForm>

      <Aviso tom="marca" icone={<Info aria-hidden />}>Ao salvar, todas as sessões se encerram e você entra de novo com a senha nova.</Aviso>

      <FormFooter
        pending={isPending}
        submitLabel="Alterar senha"
        onCancel={fechar}
        erro={state && "error" in state ? state.error : null}
      />
    </form>
  );
}
