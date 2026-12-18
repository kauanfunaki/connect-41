import { Modal, Input, CampoForm, FormFooter } from 'connect-41';

// A janela do centro: título, conteúdo e o rodapé do formulário.
export function Cadastro() {
  return (
    <Modal open onClose={() => {}} title="Novo contato">
      <form className="space-y-4 p-5" onSubmit={(e) => e.preventDefault()}>
        <CampoForm label="Nome" htmlFor="nome" required>
          <Input id="nome" name="nome" placeholder="Nome completo" />
        </CampoForm>
        <CampoForm label="E-mail" htmlFor="email" helper="Para onde vão as guias e os avisos.">
          <Input id="email" name="email" type="email" />
        </CampoForm>
        <FormFooter pending={false} submitLabel="Criar contato" onCancel={() => {}} />
      </form>
    </Modal>
  );
}
