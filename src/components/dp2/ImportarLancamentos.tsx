// A importação de planilha ou Pontomais da competência (12/11/2026; arquivo,
// formato de linhas, prévia e modelo desde 01/12/2026, funcionalidade-860).
// Desde 09/12/2026 (MEL-1280, escolha EV1) abre numa janela, pelo "Mais
// ações" da etapa Lançar: deixou de ser um cartão sempre aberto na etapa.

import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { ImportarPorPlanilha } from "@/components/dp2/ImportarPorPlanilha";
import { importarLancamentosAction } from "@/app/(app)/dp2/acoes/importacaoPorPlanilha";

export function ImportarLancamentos({ competenciaId }: { competenciaId: string }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-helper text-fg-muted">
        Excel, CSV ou colado. Uma linha por colaborador e rubrica (CPF ou matrícula, código da rubrica, quantidade, valor), ou uma coluna por rubrica, como o Pontomais exporta. Importar
        de novo troca o lançamento anterior da mesma pessoa e rubrica: não duplica.
      </p>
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
    </div>
  );
}
