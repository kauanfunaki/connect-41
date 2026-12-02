// A seção "Importar colaboradores por planilha" da tela de colaboradores
// (01/12/2026, funcionalidade-860): para a implantação de cliente novo.

import { Secao } from "@/components/dp2/Secao";
import { ImportarPorPlanilha } from "@/components/dp2/ImportarPorPlanilha";
import { importarCadastrosAction } from "@/app/(app)/dp2/acoes/importacaoPorPlanilha";

export function ImportarColaboradores({ companyId }: { companyId: string }) {
  return (
    <Secao
      titulo="Importar colaboradores por planilha"
      apoio="Para a implantação de um cliente: a pessoa e o contrato do DP 2 de cada linha, pelas mesmas regras do cadastro um a um. Baixe o modelo, preencha e confira a prévia antes de gravar. CPF que já existe no escritório fica de fora."
    >
      <ImportarPorPlanilha
        acao={importarCadastrosAction}
        modeloHref="/api/dp2/modelos?tipo=cadastros"
        exemploColado={"Nome\tCPF\tNascimento\tAdmissão\tCargo\tSalário\nMaria da Silva\t529.982.247-25\t10/05/1990\t01/03/2027\tAuxiliar administrativo\t2.300,00"}
      >
        <input type="hidden" name="companyId" value={companyId} />
      </ImportarPorPlanilha>
    </Secao>
  );
}
