import { Download } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { formatInstantDateTime } from "@/lib/format";
import { encerradasSemArquivo, type MesDoAno } from "@/lib/fiscal/sped/contribuicoes";
import { ROTULO_DO_STATUS, type StatusDaTarefa } from "@/lib/robo/tarefas";
import { hrefDoGerado, rotuloDoTipo } from "./AcompanhamentoDaGeracao";
import { Tabela } from "./TabelaDoSped";

const TOM: Record<StatusDaTarefa, TomDoSelo> = { PENDENTE: "neutro", EM_EXECUCAO: "marca", CONCLUIDA: "sucesso", PRECISA_DE_GENTE: "perigo", CANCELADA: "neutro" };
const competenciaCurta = (c: string) => `${c.slice(5)}/${c.slice(0, 4)}`;

/**
 * A aba Gerar arquivo, antes SPED Contribuições (04/12/2026, MIG-1056, fase 3, desenho B): as 12
 * competências do ano, cada uma com a última geração e o arquivo, e o aviso
 * das competências encerradas sem arquivo. A competência leva ao Gerar dela.
 */
export function CompetenciasDoAno({ ano, meses, atual, hrefDaCompetencia }: { ano: string; meses: MesDoAno[]; atual: string; hrefDaCompetencia: (competencia: string) => string }) {
  const faltam = encerradasSemArquivo(meses);
  return <section aria-labelledby="competencias-do-ano" className="space-y-3">
    <h2 id="competencias-do-ano" className="text-card-title font-semibold">Competências de {ano}</h2>
    {faltam > 0 && <Aviso tom="atencao">{faltam === 1 ? `1 competência encerrada de ${ano} está sem arquivo.` : `${faltam} competências encerradas de ${ano} estão sem arquivo.`}</Aviso>}
    <Tabela colunas={["Competência", "Última geração", "Pedida em", "Arquivo", ""]} linhas={meses.map(m => [
      m.competencia === atual ? <span key="c" className="font-semibold text-fg">{competenciaCurta(m.competencia)}</span> : <Button key="c" variant="link" href={hrefDaCompetencia(m.competencia)}>{competenciaCurta(m.competencia)}</Button>,
      m.ultima ? <Selo key="s" tom={TOM[m.ultima.estado]}>{`${ROTULO_DO_STATUS[m.ultima.estado]} · ${rotuloDoTipo(m.ultima.tipoSped)}`}</Selo> : <span key="s" className="text-fg-muted">Não gerado</span>,
      m.ultima ? formatInstantDateTime(new Date(m.ultima.pedidaEm)) : "—",
      m.comArquivo ? m.comArquivo.arquivo : <span key="a" className={m.encerrada ? "text-warning-fg" : "text-fg-muted"}>Sem arquivo</span>,
      m.comArquivo ? <Button key="b" variant="ghost" size="xs" href={hrefDoGerado(m.comArquivo.id)} download aria-label={`Baixar ${m.comArquivo.arquivo}`}><Download size={12} /> Baixar</Button> : "",
    ])} />
  </section>;
}
