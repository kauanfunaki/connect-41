import { Secao, TD, TH, TR } from "@/components/dp2/Secao";
import { FormularioDoDp2 } from "@/components/dp2/Formulario";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { formatCalendarDate, formatCpf } from "@/lib/format";
import { PARENTESCOS } from "@/lib/dp2/dependentes";
import { cadastrarDependenteAction, excluirDependenteAction } from "@/app/(app)/dp2/acoes/dependentes";

export type DependenteDaLista = {
  id: string;
  personId: string;
  name: string;
  cpf: string | null;
  birthDate: Date | null;
  relationship: string;
  isIRDependent: boolean;
  isSalarioFamilia: boolean;
};

/**
 * Os dependentes dos colaboradores pelo nome (07/12/2026, achados da validação
 * das funcionalidades 762 e 776): quem entra no plano de saúde, na ficha de
 * registro e no S-1210. O contrato segue contando os do IRRF e do
 * salário-família; "Atualizar os contratos" (Dependentes: vencimentos) refaz a
 * conta pelos cadastrados em dia.
 */
export function DependentesDoDp2({
  empresaId,
  podeAgir,
  colaboradores,
  dependentes,
  nomeDaPessoa,
}: {
  empresaId: string;
  podeAgir: boolean;
  colaboradores: readonly { id: string; name: string }[];
  dependentes: readonly DependenteDaLista[];
  nomeDaPessoa: ReadonlyMap<string, string>;
}) {
  const marcas = (d: DependenteDaLista) => [d.isIRDependent ? "IRRF" : null, d.isSalarioFamilia ? "Salário-família" : null].filter(Boolean).join(" · ") || "—";
  return (
    <Secao
      titulo="Dependentes"
      contagem={dependentes.length}
      apoio="Os dependentes de cada colaborador pelo nome: são eles que entram no plano de saúde, na ficha de registro e no S-1210. Para o IRRF e o salário-família, o eSocial pede o CPF; o contrato conta esses dependentes quando você usa Atualizar os contratos, em Dependentes: vencimentos."
    >
      {dependentes.length > 0 && (
        <TabelaPadrao className="mb-4">
          <table className="w-full min-w-[720px]">
            <thead>
              <tr>
                <th className={TH}>Colaborador</th>
                <th className={TH}>Dependente</th>
                <th className={TH}>Parentesco</th>
                <th className={TH}>CPF</th>
                <th className={TH}>Nascimento</th>
                <th className={TH}>Conta para</th>
                <th className={TH}>
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {dependentes.map((d) => (
                <tr key={d.id} className={TR}>
                  <td className={`${TD} align-middle`}>{nomeDaPessoa.get(d.personId) ?? "—"}</td>
                  <td className={`${TD} align-middle font-medium`}>{d.name}</td>
                  <td className={`${TD} align-middle`}>{PARENTESCOS[d.relationship as keyof typeof PARENTESCOS] ?? d.relationship}</td>
                  <td className={`${TD} align-middle tabular-nums whitespace-nowrap`}>{d.cpf ? formatCpf(d.cpf) : "—"}</td>
                  <td className={`${TD} align-middle tabular-nums`}>{d.birthDate ? formatCalendarDate(d.birthDate) : "—"}</td>
                  <td className={`${TD} align-middle whitespace-nowrap`}>{marcas(d)}</td>
                  <td className={TD}>
                    {podeAgir && (
                      <FormularioDoDp2
                        acao={excluirDependenteAction}
                        rotulo="Excluir"
                        rotuloEnviando="Excluindo…"
                        variante="secondary"
                        tamanho="sm"
                        confirmar={{ titulo: "Excluir o dependente?", texto: `${d.name} sai dos dependentes. Quem está num plano de saúde precisa sair da adesão antes.`, rotulo: "Excluir" }}
                      >
                        <input type="hidden" name="companyId" value={empresaId} />
                        <input type="hidden" name="dependenteId" value={d.id} />
                      </FormularioDoDp2>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
      {podeAgir && colaboradores.length > 0 && (
        <FormularioDoDp2 acao={cadastrarDependenteAction} rotulo="Cadastrar dependente" rotuloEnviando="Cadastrando…" variante="secondary" manterAposEnviar={["personId"]}>
          <input type="hidden" name="companyId" value={empresaId} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <CampoForm label="Colaborador" htmlFor="dep-personId">
              <Select id="dep-personId" name="personId" defaultValue="" required>
                <option value="" disabled>
                  Escolha…
                </option>
                {colaboradores.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="Nome do dependente" htmlFor="dep-nome">
              <Input id="dep-nome" name="nome" maxLength={180} required />
            </CampoForm>
            <CampoForm label="Parentesco" htmlFor="dep-parentesco">
              <Select id="dep-parentesco" name="parentesco" defaultValue="FILHO">
                {Object.entries(PARENTESCOS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <CampoForm label="CPF" htmlFor="dep-cpf" dica="Obrigatório para o IRRF e o salário-família.">
              <Input id="dep-cpf" name="cpf" inputMode="numeric" maxLength={14} placeholder="000.000.000-00" />
            </CampoForm>
            <CampoForm label="Nascimento" htmlFor="dep-nascimento">
              <CampoData id="dep-nascimento" name="nascimento" />
            </CampoForm>
          </div>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
            <Checkbox id="dep-irrf" name="irrf" label="Dependente no IRRF" />
            <Checkbox id="dep-salarioFamilia" name="salarioFamilia" label="Salário-família (filho até 14 anos)" />
          </div>
        </FormularioDoDp2>
      )}
    </Secao>
  );
}
