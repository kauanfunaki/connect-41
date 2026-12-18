import { CampoForm, Input, Select } from 'connect-41';

// O rótulo, a ajuda e o erro em volta de um campo (docs/DESIGN-SYSTEM-CAMPOS.md).
export function Padrao() {
  return (
    <div className="flex max-w-md flex-col gap-4 p-6">
      <CampoForm label="Nome da empresa" htmlFor="nome" required>
        <Input id="nome" name="nome" />
      </CampoForm>
      <CampoForm label="Regime tributário" htmlFor="regime" helper="Muda as obrigações do mês.">
        <Select id="regime" name="regime" defaultValue="presumido">
          <option value="simples">Simples Nacional</option>
          <option value="presumido">Lucro presumido</option>
          <option value="real">Lucro real</option>
        </Select>
      </CampoForm>
      <CampoForm label="CNPJ" htmlFor="cnpj" error="CNPJ inválido.">
        <Input id="cnpj" name="cnpj" error />
      </CampoForm>
    </div>
  );
}
