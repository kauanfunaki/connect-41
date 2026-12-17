"use client";

import { ArrowRight, Download, Eye, RotateCcw } from "lucide-react";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Button } from "@/components/ui/Button";
import { FormSection } from "@/components/ui/FormSection";
import { Selo } from "@/components/ui/Selo";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { formatInstantDateTime } from "@/lib/format";
import { ROTULO_DA_ORIGEM, ROTULO_DA_SITUACAO, podeTentarDeNovo, type OrigemDaExecucao, type SituacaoDaExecucao } from "@/lib/drive/regrasDaPasta/regras";
import type { LinhaDaPrevia, LoteNoPainel } from "@/lib/drive/regrasDaPasta/servidor";
import { DEFINICAO_DO_TIPO, type TipoDeRegra } from "@/lib/drive/regrasDaPasta/tipos";

const QUANDO: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };

/** O selo da situação de um arquivo na regra. */
export function SeloDaSituacao({ situacao, motivo }: { situacao: string; motivo?: string | null }) {
  const s = ROTULO_DA_SITUACAO[situacao as SituacaoDaExecucao] ?? { rotulo: situacao, tom: "neutro" as const };
  return (
    <Selo tom={s.tom} dica={motivo ?? undefined} className="shrink-0">
      {s.rotulo}
    </Selo>
  );
}

/** "nota.pdf → NF 1234 - EMPRESA.pdf", com a situação à direita. */
function LinhaDoArquivo({ antes, depois, verbo, children }: { antes: string; depois: string | null; verbo: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="min-w-0 truncate text-fs-3 text-fg-muted" data-dica={antes}>
        {antes}
      </span>
      {depois && depois !== antes && (
        <>
          <ArrowRight size={12} className="shrink-0 text-fg-muted" aria-label={verbo} />
          <span className="min-w-0 truncate text-fs-3 font-medium text-fg" data-dica={depois}>
            {depois}
          </span>
        </>
      )}
      <span className="ml-auto flex items-center gap-2">{children}</span>
    </div>
  );
}

/** A prévia da regra antes de ligar: os arquivos mais novos da pasta e como cada um ficaria. */
export function PreviaDaRegra({ tipo, linhas, lendo, aoPedir }: { tipo: TipoDeRegra; linhas: LinhaDaPrevia[] | null; lendo: boolean; aoPedir: () => void }) {
  const d = DEFINICAO_DO_TIPO[tipo];
  const descricao = d.usaIa
    ? `Lê os 2 ${d.arquivos} mais novos desta pasta e mostra como ficariam. Não muda nada, mas usa a IA e conta no teto.`
    : `Lê os 5 ${d.arquivos} mais novos desta pasta e mostra ${d.gera ? "o que seria criado" : "como ficariam"}. Não muda nada.`;
  return (
    <FormSection title="Prévia" descricao={descricao}>
      <div className="flex flex-col gap-3">
        <Button type="button" variant="secondary" size="sm" className="self-start" onClick={aoPedir} loading={lendo} loadingLabel="Lendo…">
          <Eye size={14} aria-hidden /> Ver prévia
        </Button>
        {linhas && linhas.length === 0 && <VazioDeSecao>Não há {d.formato} nesta pasta para a prévia.</VazioDeSecao>}
        {linhas && linhas.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border" aria-label="Prévia da regra">
            {linhas.map((l) => (
              <li key={l.arquivoId} className="flex flex-col gap-1 px-3 py-2">
                <LinhaDoArquivo antes={l.nomeAntes} depois={l.nomeDepois} verbo={d.gera ? "cria" : "vira"}>
                  <SeloDaSituacao situacao={l.situacao} />
                </LinhaDoArquivo>
                {l.motivo && <p className="text-helper text-fg-muted">{l.motivo}</p>}
                {l.destino && l.situacao === "FEITO" && <p className="text-helper text-fg-muted">Vai para a pasta “{l.destino}”.</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </FormSection>
  );
}

/** O que a regra fez, por envio, e a planilha com os dados que ela leu. */
export function HistoricoDaRegra({
  tipo,
  planilha,
  lotes,
  lendo,
  aoTentar,
}: {
  tipo: TipoDeRegra;
  /** Onde baixar o que a regra leu; `null` no tipo que não tem planilha. */
  planilha: string | null;
  lotes: LoteNoPainel[];
  lendo: boolean;
  aoTentar: (execucaoId: string) => void;
}) {
  const temPronto = lotes.some((l) => l.execucoes.some((e) => e.situacao === "FEITO"));
  return (
    <div className="flex flex-col gap-3">
      {planilha && temPronto && (
        <Button href={planilha} download variant="secondary" size="sm" className="self-start">
          <Download size={14} aria-hidden /> Baixar planilha do que a regra leu
        </Button>
      )}
      <BlocoRecolhivel titulo="Histórico" resumo={lotes.length === 0 ? "Nenhum envio ainda" : lotes.length === 1 ? "1 envio" : `${lotes.length} envios`}>
        {lotes.length === 0 ? (
          <VazioDeSecao>Nada chegou nesta pasta desde que a regra foi criada.</VazioDeSecao>
        ) : (
          <ul className="flex flex-col gap-3" aria-label="Histórico da regra">
            {lotes.map((lote) => (
              <li key={lote.loteId} className="flex flex-col gap-1">
                <p className="text-helper text-fg-muted">
                  {formatInstantDateTime(new Date(lote.quando), QUANDO)} · {lote.resumo}
                </p>
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {lote.execucoes.map((e) => (
                    <li key={e.id} className="flex flex-col gap-1 px-3 py-2">
                      <LinhaDoArquivo antes={e.nomeAntes} depois={e.situacao === "FEITO" ? e.nomeDepois : null} verbo={DEFINICAO_DO_TIPO[tipo].gera ? "criou" : "virou"}>
                        <SeloDaSituacao situacao={e.situacao} />
                        {podeTentarDeNovo(e.situacao) && (
                          <Button type="button" variant="ghost" size="xs" onClick={() => aoTentar(e.id)} disabled={lendo}>
                            <RotateCcw size={12} aria-hidden /> Tentar de novo
                          </Button>
                        )}
                      </LinhaDoArquivo>
                      <p className="text-helper text-fg-muted">
                        {ROTULO_DA_ORIGEM[e.origem as OrigemDaExecucao] ?? e.origem}
                        {e.motivo ? ` · ${e.motivo}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </BlocoRecolhivel>
    </div>
  );
}
