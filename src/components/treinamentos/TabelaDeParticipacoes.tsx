import Link from "next/link";
import { GraduationCap } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { PrazoDaLinha } from "@/components/shared/PrazoDaLinha";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, TextoDaCelula, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { SITUACAO_DO_PARTICIPANTE } from "@/components/pessoas/rotulosDoDP";
import { formatCalendarDate } from "@/lib/format";
import { prazoDaParticipacao, semDataDaParticipacao } from "@/lib/desenvolvimento/participacoes";
import type { TreinamentoRow } from "@/lib/relatoriosRH";
import type { TrainingParticipantStatus } from "@/generated/prisma/enums";

const ROTULOS = (l: TreinamentoRow) => ({ vencido: "Vencido", longe: "Em dia", semData: semDataDaParticipacao(l) });

/**
 * As participações em treinamento, uma por linha (09/12/2026, MEL-1280): o
 * relatório de vencimento que morava só na Gestão e agora é a aba
 * Participações de Treinamentos (D-TRE-1). Os Relatórios de pessoas leem a
 * mesma tabela (X2: uma fonte só).
 *
 * Situação em texto, com o nome da turma (Planejado, Realizado…); selo só no
 * prazo que pede ação (X20, `PrazoDaLinha`). Com `abreATurma`, a linha
 * inteira abre a turma, onde a situação se marca.
 */
export function TabelaDeParticipacoes({
  linhas,
  abreATurma,
  vazio,
}: {
  linhas: readonly TreinamentoRow[];
  abreATurma: boolean;
  vazio: { titulo: string; descricao: string };
}) {
  if (linhas.length === 0) return <EmptyState icon={<GraduationCap />} title={vazio.titulo} description={vazio.descricao} />;
  const turma = (l: TreinamentoRow) => `/treinamentos/${l.trainingId}/turmas/${l.classId}`;
  const situacao = (l: TreinamentoRow) => SITUACAO_DO_PARTICIPANTE[l.status as TrainingParticipantStatus] ?? l.status;
  return (
    <>
      <CartoesNoCelular>
        {linhas.map((l) => (
          <Cartao key={l.id} className={abreATurma ? "relative" : ""}>
            <TopoDoCartao
              nome={
                abreATurma ? (
                  <Link href={turma(l)} aria-label={`Abrir a turma de ${l.trainingName} de ${l.personName}`} className="text-fg after:absolute after:inset-0 after:content-['']">
                    {l.personName}
                  </Link>
                ) : (
                  l.personName
                )
              }
            />
            <InfoDoCartao>{[l.trainingName, l.companyName].filter(Boolean).join(" · ")}</InfoDoCartao>
            <PeDoCartao>
              <span className="text-ui text-fg-muted">{situacao(l)}</span>
              <span className="ml-auto">
                <PrazoDaLinha situacao={prazoDaParticipacao(l)} rotulos={ROTULOS(l)} />
              </span>
            </PeDoCartao>
          </Cartao>
        ))}
      </CartoesNoCelular>
      <TabelaNoDesktop padrao>
        <table className="w-full">
          <thead>
            <tr>
              <th>Colaborador</th>
              <th>Empresa</th>
              <th>Treinamento</th>
              <th className={COLUNA_PELO_CONTEUDO}>Turma em</th>
              <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
              <th className={COLUNA_PELO_CONTEUDO}>Válido até</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id} className={abreATurma ? "relative" : ""}>
                <td>
                  {abreATurma ? (
                    <Link
                      href={turma(l)}
                      aria-label={`Abrir a turma de ${l.trainingName} de ${l.personName}`}
                      className="font-semibold text-fg hover:text-brand transition-colors after:absolute after:inset-0 after:content-['']"
                    >
                      <TextoDaCelula>{l.personName}</TextoDaCelula>
                    </Link>
                  ) : (
                    <TextoDaCelula className="font-semibold text-fg">{l.personName}</TextoDaCelula>
                  )}
                </td>
                <td>
                  <TextoDaCelula className="text-fg-secondary">{l.companyName ?? "—"}</TextoDaCelula>
                </td>
                <td>
                  <TextoDaCelula className="text-fg-secondary">{l.trainingName}</TextoDaCelula>
                </td>
                <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{formatCalendarDate(l.classDate)}</td>
                <td className={`${COLUNA_PELO_CONTEUDO} text-fg-muted`}>{situacao(l)}</td>
                <td className={COLUNA_PELO_CONTEUDO}>
                  <span className="inline-flex items-center gap-2">
                    {l.validadeAte && <span className="text-fg-secondary">{formatCalendarDate(l.validadeAte)}</span>}
                    <PrazoDaLinha situacao={prazoDaParticipacao(l)} rotulos={ROTULOS(l)} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>
    </>
  );
}
