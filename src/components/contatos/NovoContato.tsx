"use client";

import { JanelaDeCadastro } from "@/components/shared/JanelaDeCadastro";
import { ContatoForm, type EmpresaDaEscolha } from "@/components/contatos/ContatoForm";
import type { ActionState } from "@/lib/actionState";

/**
 * O "+ Novo contato" do cabeçalho de Contatos (06/12/2026, MEL-1141), na janela de cadastro.
 * Desde 07/12/2026 (Notion, ponto 27) também na aba Contatos da ficha da empresa,
 * com a empresa já escolhida e o botão no peso da lista (`botao`).
 */
export function NovoContato({
  action,
  empresas,
  empresaInicial,
  abertaDeInicio = false,
  botao,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  empresas: EmpresaDaEscolha[];
  empresaInicial: string | null;
  abertaDeInicio?: boolean;
  botao?: React.ComponentProps<typeof JanelaDeCadastro>["botao"];
}) {
  return (
    <JanelaDeCadastro rotulo="Novo contato" maxWidth="max-w-2xl" abertaDeInicio={abertaDeInicio} botao={botao}>
      {(fechar) => (
        <ContatoForm action={action} empresas={empresas} empresaInicial={empresaInicial} submitLabel="Cadastrar contato" onSucesso={fechar} onCancelar={fechar} />
      )}
    </JanelaDeCadastro>
  );
}
