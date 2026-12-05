import { Card } from "@/components/ui/Card";
import { Selo } from "@/components/ui/Selo";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { ExecutarAnalise, Tolerancia } from "@/components/revisao-contabil/AcoesDaRevisao";
import { tomDoEstado } from "@/components/revisao-contabil/tons";
import { positionNote } from "@/lib/revisao-contabil/motor/relatorio";
import type { Execucao } from "@/lib/revisao-contabil/motor/execucao";
import { formatarReaisDeCentavos, formatInstantDateTime } from "@/lib/format";

type Historico = { id: string; executadaEm: Date; achados: number; versao: string; executadaPorId: string | null };

const POSICAO = [
  ["Ativo", "assets"],
  ["Patrimônio líquido", "equity"],
  ["Receita bruta", "grossRevenue"],
  ["Resultado", "result"],
] as const;

/** A diferença do teste: o R04 conta linhas; o resto é dinheiro em centavos. */
function diferenca(t: Execucao["tests"][number]): string {
  if (t.difference == null) return "Não quantificada";
  return t.id === "R04" ? `${t.difference} linha(s)` : formatarReaisDeCentavos(t.difference);
}

/**
 * Executar a análise e ler o que ela conferiu: a posição identificada e cada
 * teste com estado, diferença, fórmula e fonte. "Confere no escopo" não é
 * aprovação, e teste não executado não equivale a aprovação.
 */
export function AbaAnalise({
  fechamentoId,
  tolerancia,
  documentosAtivos,
  execucao,
  valida,
  historico,
  autores,
  podeAgir,
}: {
  fechamentoId: string;
  tolerancia: number;
  documentosAtivos: number;
  execucao: { id: string; resultado: Execucao } | null;
  valida: boolean;
  historico: Historico[];
  autores: Map<string, string>;
  podeAgir: boolean;
}) {
  const r = execucao?.resultado;
  const resumo = (r?.summary ?? {}) as Record<string, number | undefined>;
  return (
    <div className="flex flex-col gap-4">
      <Card as="section" className="flex flex-wrap items-end justify-between gap-4 p-4">
        <Tolerancia fechamentoId={fechamentoId} centavos={tolerancia} podeAgir={podeAgir} />
        {podeAgir && (
          <div className="flex flex-col items-end gap-1">
            <ExecutarAnalise fechamentoId={fechamentoId} documentos={documentosAtivos} valida={valida} />
            <span className="text-micro text-fg-muted">
              {documentosAtivos === 1 ? "1 documento na análise" : `${documentosAtivos} documentos na análise`}
            </span>
          </div>
        )}
      </Card>

      {!r ? (
        <EmptyState title="Ainda não analisado" description="Confira a leitura dos documentos e execute a análise." />
      ) : (
        <>
          <section>
            <h2 className="mb-2 text-label font-semibold text-fg">Posição identificada</h2>
            <FaixaDeTotais
              destaque={false}
              itens={POSICAO.map(([rotulo, chave]) => ({
                rotulo,
                valor: resumo[chave] == null ? "Não identificado" : formatarReaisDeCentavos(resumo[chave] as number),
                detalhe: positionNote(r.summary, chave).replace(/^ \((.*)\)$/, "$1") || undefined,
              }))}
            />
          </section>

          {/* No casco das tabelas (05/12/2026, MEL-1067): título da seção em
              cima, tabela padrão embaixo, e o texto longo numa linha com a dica. */}
          <section>
            <h2 className="mb-2 text-label font-semibold text-fg">Testes e diferenças</h2>
            <TabelaPadrao>
              <table className="w-full min-w-[900px]">
                <thead>
                  <tr>
                    <th className="px-3">Teste</th>
                    <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Estado</th>
                    <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Diferença</th>
                    <th className="px-3">Fórmula</th>
                    <th className="px-3">Fonte e motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {r.tests.map((t, i) => (
                    <tr key={`${t.id}-${i}`} className="border-b border-border">
                      <td className="px-3">
                        <TextoDaCelula title={`${t.id} ${t.title}`}>
                          <span className="font-medium text-fg">{t.id}</span> {t.title}
                        </TextoDaCelula>
                      </td>
                      <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>
                        <Selo tom={tomDoEstado(t.status)}>{t.status}</Selo>
                      </td>
                      <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>{diferenca(t)}</td>
                      <td className="px-3 text-helper">
                        <TextoDaCelula>{t.formula || "Não aplicável"}</TextoDaCelula>
                      </td>
                      <td className="px-3 text-helper">
                        <TextoDaCelula>{t.source}</TextoDaCelula>
                        {t.reason && <TextoDaCelula className="text-fg-muted">{t.reason}</TextoDaCelula>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaPadrao>
          </section>
        </>
      )}

      {historico.length > 0 && (
        <Card as="section" className="p-4">
          <h2 className="mb-2 text-label font-semibold text-fg">Execuções</h2>
          <ul className="flex flex-col divide-y divide-border">
            {historico.map((h, i) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-ui">
                <span>
                  {formatInstantDateTime(h.executadaEm)}
                  {h.executadaPorId && autores.get(h.executadaPorId) ? ` · ${autores.get(h.executadaPorId)}` : ""} · {h.versao} ·{" "}
                  {h.achados === 1 ? "1 achado" : `${h.achados} achados`}
                  {i === 0 && <span className="ml-2 text-micro text-fg-muted">(a mostrada)</span>}
                </span>
                <a href={`/api/revisao-contabil/execucoes/${h.id}?formato=md`} className="text-button-sm text-brand hover:underline">
                  Relatório .md
                </a>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
