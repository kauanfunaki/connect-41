"use client";

import { useState, useTransition } from "react";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { FormFooter } from "@/components/ui/FormFooter";
import { JanelaDeCadastro } from "@/components/shared/JanelaDeCadastro";

type Acao = (title: string) => Promise<{ error: string } | { id: string }>;

/**
 * O "+ Nova pasta" do Repositório de manuais, com o título numa janela.
 *
 * Esteve no cabeçalho de 15/10/2026 (P19) — antes, no pé da árvore, criava ali
 * mesmo, num campo solto que sumia ao perder o foco. Volta ao pé da coluna de
 * pastas no lote C dos ajustes de 03/11/2026, a pedido do Kauan, mas com a
 * janela: é onde se procura criar a pasta, logo abaixo das que existem. A
 * pasta nova chega aberta na árvore. Desde 02/12/2026 (melhoria-951) é o
 * "+ Pasta", lado a lado com o "+ Página".
 */
export function NovoDocumento({ action }: { action: Acao }) {
  return (
    <JanelaDeCadastro rotulo="Pasta" titulo="Nova pasta" botao={{ variant: "ghost", size: "sm", className: "flex-1 justify-center max-md:h-11" }}>
      {(fechar) => <FormDoDocumento action={action} onSucesso={fechar} onCancelar={fechar} />}
    </JanelaDeCadastro>
  );
}

function FormDoDocumento({ action, onSucesso, onCancelar }: { action: Acao; onSucesso: () => void; onCancelar: () => void }) {
  const [titulo, setTitulo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setErro(null);
        startTransition(async () => {
          const r = await action(titulo);
          if ("error" in r) setErro(r.error);
          else onSucesso();
        });
      }}
    >
      <CampoForm label="Nome da pasta" htmlFor="manual-documento-titulo" required dica="As páginas entram depois, pelo “Página”, no pé da coluna.">
        <Input id="manual-documento-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} required />
      </CampoForm>
      <FormFooter pending={pendente} pendingLabel="Criando…" submitLabel="Criar pasta" onCancel={onCancelar} erro={erro} />
    </form>
  );
}
