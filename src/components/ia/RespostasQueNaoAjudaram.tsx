"use client";

import { useState } from "react";
import { ThumbsUp } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SectorChip } from "@/components/ui/SectorChip";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Selo } from "@/components/ui/Selo";
import { Ceci } from "@/components/ia/Ceci";
import { MOTIVOS_DO_NAO, type MotivoDoNao } from "@/lib/ia/chat/regras";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

export type RespostaParaRevisar = {
  id: string;
  /** "Fiscal", "BPO"… */
  nome: string;
  cor?: string;
  motivo: MotivoDoNao | null;
  /** A data e a hora da avaliação, já escritas. */
  quando: string;
  pergunta: string | null;
  resposta: string;
};

type Filtro = MotivoDoNao | "todas";

/**
 * As respostas marcadas com 👎, desenhadas como a pessoa viu no chat: a
 * pergunta num balão azul à direita e a resposta da Ceci à esquerda, com o
 * rostinho dela (04/12/2026, MEL-1064). Em cima, o filtro pelo motivo.
 */
export function RespostasQueNaoAjudaram({
  respostas,
  motivos,
  maisRecentes,
}: {
  respostas: RespostaParaRevisar[];
  /** Os motivos que aparecem nas respostas, na ordem da lista do 👎. */
  motivos: { key: MotivoDoNao; label: string }[];
  /** Quando a lista chegou ao teto do painel: quantas são (as mais recentes, não todas). */
  maisRecentes: number | null;
}) {
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const visiveis = filtro === "todas" ? respostas : respostas.filter((r) => r.motivo === filtro);

  return (
    <Card as="section" aria-labelledby="ia-respostas-ruins" className="min-w-0 flex-1 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3.5">
        <div className="min-w-0">
          <h2 id="ia-respostas-ruins" className="text-label font-semibold text-fg">
            Respostas que não ajudaram
          </h2>
          {maisRecentes !== null && <p className="text-fs-2 text-fg-muted">As {maisRecentes} mais recentes</p>}
        </div>
        {motivos.length > 0 && (
          // Quatro opções não cabem nos 375 px: o grupo rola de lado em vez de quebrar o texto.
          <div className="max-w-full overflow-x-auto whitespace-nowrap">
            <SegmentedControl<Filtro>
              label="Motivo"
              items={[{ key: "todas", label: "Todas" }, ...motivos]}
              active={filtro}
              onChange={setFiltro}
            />
          </div>
        )}
      </div>

      {respostas.length === 0 ? (
        <div className="border-t border-border-soft">
          <EmptyState icon={<ThumbsUp />} title="Nenhuma resposta marcada como não útil" description="Nos últimos 30 dias, no chat da Ceci." />
        </div>
      ) : visiveis.length === 0 ? (
        <VazioDeSecao centro className="border-t border-border-soft px-4">Nenhuma resposta com este motivo.</VazioDeSecao>
      ) : (
        <ul>
          {visiveis.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 border-t border-border-soft px-4 py-3.5">
              <p className="flex flex-wrap items-center gap-2 text-fs-2 text-fg-muted">
                <SectorChip label={r.nome} color={r.cor ?? "var(--c41-brand)"} />
                {r.motivo && <Selo tom="perigo">{MOTIVOS_DO_NAO[r.motivo]}</Selo>}
                <span className="ml-auto tabular-nums">{r.quando}</span>
              </p>
              {r.pergunta && (
                <p className="max-w-4/5 self-end whitespace-pre-wrap break-words rounded-lg rounded-br-sm bg-brand-solid px-3 py-2 text-ui text-on-brand">
                  <span className="sr-only">Pergunta: </span>
                  {r.pergunta}
                </p>
              )}
              <div className="flex max-w-11/12 items-end gap-2">
                <Ceci tamanho={24} />
                <p className="min-w-0 whitespace-pre-wrap break-words rounded-lg rounded-bl-sm border border-border bg-surface-hover px-3 py-2 text-ui text-fg">
                  <span className="sr-only">Resposta da Ceci: </span>
                  {r.resposta}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
