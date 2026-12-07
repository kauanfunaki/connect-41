"use client";

import { JanelaDeCadastro } from "@/components/shared/JanelaDeCadastro";
import { ContatoForm, type EmpresaDaEscolha } from "@/components/contatos/ContatoForm";
import type { ActionState } from "@/lib/actionState";

/** O "+ Novo contato" do cabeçalho de Contatos (06/12/2026, MEL-1141), na janela de cadastro. */
export function NovoContato({
  action,
  empresas,
  empresaInicial,
  abertaDeInicio,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  empresas: EmpresaDaEscolha[];
  empresaInicial: string | null;
  abertaDeInicio: boolean;
}) {
  return (
    <JanelaDeCadastro rotulo="Novo contato" maxWidth="max-w-2xl" abertaDeInicio={abertaDeInicio}>
      {(fechar) => (
        <ContatoForm action={action} empresas={empresas} empresaInicial={empresaInicial} submitLabel="Cadastrar contato" onSucesso={fechar} onCancelar={fechar} />
      )}
    </JanelaDeCadastro>
  );
}
