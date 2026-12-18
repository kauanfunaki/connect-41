import { FormFooter } from 'connect-41';

// O rodapé de todo formulário (docs/DESIGN-SYSTEM-FORMULARIOS.md): Cancelar à
// esquerda do principal, o erro ao lado dos botões. Nada de div justify-end à mão.
export function Padrao() {
  return (
    <div className="max-w-xl p-6">
      <FormFooter pending={false} submitLabel="Salvar" onCancel={() => {}} />
    </div>
  );
}

export function ComErro() {
  return (
    <div className="max-w-xl p-6">
      <FormFooter pending={false} submitLabel="Criar empresa" onCancel={() => {}} erro="Informe o CNPJ." />
    </div>
  );
}

export function Enviando() {
  return (
    <div className="max-w-xl p-6">
      <FormFooter pending submitLabel="Salvar" pendingLabel="Salvando…" onCancel={() => {}} />
    </div>
  );
}
