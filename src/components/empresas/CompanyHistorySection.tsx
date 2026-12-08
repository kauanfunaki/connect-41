import { Columns3 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { ActivityTimeline, type ActivityEntry } from "@/components/shared/ActivityTimeline";
import { enderecoDaTarefa } from "@/lib/enderecoCurto";

type PipelineEntry = {
  id: string;
  number?: number;
  pipelineId: string;
  pipelineName: string;
  pipelineSectorCode: string;
  stageName: string;
};

type Props = {
  pipelineItems: PipelineEntry[];
  activities: ActivityEntry[];
  /** "empresa" (padrão) ou "pessoa" — usado só no texto do estado vazio. */
  entityLabel?: string;
};

// Agrega os PipelineItems (kanbans) e Activities ligados a esta entidade —
// Activity não tem FK direta pra Company/Person, só pra PipelineItem (relação
// polimórfica via entityType/entityId), então o histórico é montado aqui.
// Genérico o bastante pra ser reaproveitado no detalhe de pessoa também.
//
// Desde 07/12/2026 (Notion, ponto 28, opção A): o resumo no topo — onde a
// empresa está no Quadro, com a contagem no título do cartão — e, embaixo, a
// linha do tempo agrupada por mês, com o filtro por tipo.
export function CompanyHistorySection({ pipelineItems, activities, entityLabel = "empresa" }: Props) {
  return (
    <div className="space-y-4">
      {/* "No Quadro de tarefas" (16/11/2026, bug-708): foi "Pipelines", "Tarefas"
          e, desde 20/10/2026, "Atividades", o nome dos itens dos Quadros. */}
      <ListaComTitulo
        titulo="No Quadro de tarefas"
        contagem={pipelineItems.length}
        rotuloDaContagem={pipelineItems.length === 1 ? "1 atividade" : `${pipelineItems.length} atividades`}
      >
        {pipelineItems.length === 0 ? (
          <div className="px-4">
            <VazioDeSecao icone={<Columns3 />}>{`Esta ${entityLabel} ainda não está em nenhuma atividade do Quadro de tarefas.`}</VazioDeSecao>
          </div>
        ) : (
          // O `Button` com `href` (15/10/2026), e não pílulas-link montadas à mão.
          <div className="flex flex-wrap gap-2 p-3">
            {pipelineItems.map((p) => (
              <Button key={p.id} href={enderecoDaTarefa(p.pipelineId, p)} variant="secondary" size="sm">
                {p.pipelineName}
                <span className="font-normal text-fg-muted">· {p.stageName}</span>
              </Button>
            ))}
          </div>
        )}
      </ListaComTitulo>

      <ActivityTimeline activities={activities} emptyLabel={`Nada registrado ainda nas atividades desta ${entityLabel}.`} />
    </div>
  );
}
