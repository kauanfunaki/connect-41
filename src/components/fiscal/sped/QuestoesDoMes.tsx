import { Aviso } from "@/components/ui/Aviso";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { BlocoFiscal } from "@/components/fiscal/previa/Compartilhados";
import type { QuestaoFiscal } from "@/lib/fiscal/sped/questoes";
import { ListaDeQuestoes, NovaQuestao } from "./QuestoesFiscais";

const NUMERO = new Intl.NumberFormat("pt-BR");

/**
 * As Questões fiscais no Progresso do mês (06/12/2026, MEL-1132, seção 7 A):
 * as dúvidas para o fiscal sobre a empresa e a competência escolhidas, com o
 * "Nova questão" e o Responder/Reabrir de cada uma (as ações e as permissões
 * de sempre, em `questoes-actions.ts`). As abertas vêm primeiro, as que travam a
 * entrega no topo; as respondidas ficam num bloco recolhido. "Ver todas as
 * questões" abre a lista da raiz inteira, a antiga tela das questões.
 */
export function QuestoesDoMes({ questoes, semTabela, pode, raiz, competencia, empresa, hrefTodas }: {
  questoes: QuestaoFiscal[];
  semTabela: boolean;
  /** `agir` no módulo das questões: registra, responde e reabre. */
  pode: boolean;
  raiz: string;
  competencia: string;
  empresa: { id: string; nome: string };
  hrefTodas: string;
}) {
  const abertas = questoes.filter((q) => q.situacao === "aberta");
  const respondidas = questoes.filter((q) => q.situacao === "respondida");
  const acao = <div className="flex flex-wrap items-center gap-2">
    {!semTabela && <Selo tom={abertas.length ? "atencao" : "neutro"}>{abertas.length ? `${NUMERO.format(abertas.length)} ${abertas.length === 1 ? "aberta" : "abertas"}` : "Nenhuma aberta"}</Selo>}
    <Button variant="link" size="sm" href={hrefTodas}>Ver todas as questões</Button>
    {!semTabela && <NovaQuestao discreto raiz={raiz} competencia={competencia} estabelecimentos={[{ companyId: empresa.id, rotulo: empresa.nome }]} companyIdDoFiltro={empresa.id} pode={pode} />}
  </div>;

  return <BlocoFiscal titulo="Questões do mês" descricao="Dúvidas para o fiscal sobre esta empresa e este mês" acao={acao}>
    {semTabela ? <Aviso tom="atencao">As questões fiscais ainda não estão disponíveis neste banco: falta aplicar a migration.</Aviso>
      : <div className="space-y-4">
        {abertas.length ? <ListaDeQuestoes questoes={abertas} total={questoes.length} pode={pode} />
          : <p className="text-ui text-fg-secondary">{respondidas.length ? "Nenhuma questão aberta: as deste mês já foram respondidas." : pode ? "Nenhuma questão neste mês. Use “Nova questão” para registrar uma dúvida para o fiscal." : "Nenhuma questão neste mês."}</p>}
        {respondidas.length > 0 && <BlocoRecolhivel titulo="Respondidas" resumo={NUMERO.format(respondidas.length)} className="bg-surface-2" classeDoConteudo="px-4 pb-4">
          <ListaDeQuestoes questoes={respondidas} total={questoes.length} pode={pode} />
        </BlocoRecolhivel>}
      </div>}
  </BlocoFiscal>;
}
