// A seção "Importar planilha ou Pontomais" da competência (12/11/2026; arquivo,
// formato de linhas, prévia e modelo desde 01/12/2026, funcionalidade-860).

import { Secao } from "@/components/dp2/Secao";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { ImportarPorPlanilha } from "@/components/dp2/ImportarPorPlanilha";
import { importarLancamentosAction } from "@/app/(app)/dp2/acoes/importacaoPorPlanilha";

export function ImportarLancamentos({ competenciaId }: { competenciaId: string }) {
  return (
    <Secao
      titulo="Importar planilha ou Pontomais"
      apoio="Excel, CSV ou colado. Uma linha por colaborador e rubrica (CPF ou matrícula, código da rubrica, quantidade, valor), ou uma coluna por rubrica, como o Pontomais exporta. Importar de novo troca o lançamento anterior da mesma pessoa e rubrica: não duplica."
    >
      <ImportarPorPlanilha
        acao={importarLancamentosAction}
        modeloHref="/api/dp2/modelos?tipo=lancamentos"
        exemploColado={"CPF\tRubrica\tQuantidade\tValor\n123.456.789-09\t002\t10:30\t\n123.456.789-09\t009\t\t250,00"}
      >
        <input type="hidden" name="competenciaId" value={competenciaId} />
        <CampoForm label="De onde veio" htmlFor="origem-importacao">
          <Select id="origem-importacao" name="origem" defaultValue="PLANILHA" compact>
            <option value="PLANILHA">Planilha do cliente</option>
            <option value="PONTO">Relatório do Pontomais</option>
          </Select>
        </CampoForm>
      </ImportarPorPlanilha>
    </Secao>
  );
}
