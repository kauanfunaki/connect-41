import Link from "next/link";
import { ChevronRight, Gift } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { ROTULO_CURTO_DO_TESTE, TESTES, nomeDoMes } from "@/lib/academia/regras";
import { numeroEmTexto } from "@/lib/academia/ranking";
import type { ResumoDaAcademia } from "@/lib/academia/tipos";
import { IconeDoTeste } from "./IconeDoTeste";

/**
 * As posições do mês no Início (Ajustes Gerais 7B, MEL-971): uma linha por
 * teste com a colocação no ranking geral e o melhor número — o resumo da
 * coluna "Eu" do Ranking (7A), sem repetir a tabela. Cada linha abre o
 * ranking daquele teste; o prêmio do mês fica no pé.
 */
export function PosicoesDoMes({ resumo, className = "" }: { resumo: ResumoDaAcademia; className?: string }) {
  const mes = nomeDoMes(resumo.mes);
  return (
    <Card as="section" aria-labelledby="posicoes-titulo" className={`flex flex-col gap-2 p-4 sm:p-5 ${className}`.trim()}>
      <div className="flex items-center justify-between gap-2">
        <h2 id="posicoes-titulo" className="text-body font-semibold text-fg">
          Suas posições em {mes}
        </h2>
        <Link href="/academia/ranking" className="inline-flex items-center text-ui font-medium text-grupo-fg hover:underline">
          Ranking <ChevronRight size={14} aria-hidden />
        </Link>
      </div>
      <ul className="flex flex-col">
        {TESTES.map((t) => {
          const r = resumo.testes[t];
          return (
            <li key={t}>
              <Link
                href={`/academia/ranking?teste=${t}`}
                className="-mx-2 flex min-h-11 items-center gap-2 rounded-md px-2 text-ui hover:bg-surface-hover sm:min-h-9"
              >
                <span className="text-fg-muted">
                  <IconeDoTeste teste={t} size={15} />
                </span>
                <span className="min-w-0 flex-1 truncate text-fg">{ROTULO_CURTO_DO_TESTE[t]}</span>
                {r.melhor ? (
                  <>
                    <span className="text-helper text-fg-muted tabular-nums">{numeroEmTexto(t, r.melhor)}</span>
                    <span className="w-20 text-center font-semibold text-fg tabular-nums">
                      {r.posicao ? (
                        <>
                          {r.posicao}º <span className="font-normal text-fg-muted">de {r.participantes}</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </span>
                  </>
                ) : (
                  <span className="text-helper text-fg-muted">sem resultado</span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {!resumo.aparece && <p className="text-helper text-fg-muted">Fora do ranking: só os seus números.</p>}
      {(resumo.premio || resumo.premioDaEvolucao) && (
        <p className="mt-auto flex items-start gap-1.5 rounded-md bg-surface-2 px-3 py-2 text-ui text-fg-secondary">
          <Gift size={15} aria-hidden className="mt-0.5 flex-shrink-0 text-grupo" />
          <span className="min-w-0">
            {resumo.premio && (
              <span className="block">
                <span className="font-medium text-fg">Prêmio do mês:</span> {resumo.premio}
              </span>
            )}
            {resumo.premioDaEvolucao && (
              <span className="block">
                <span className="font-medium text-fg">Maior evolução:</span> {resumo.premioDaEvolucao}
              </span>
            )}
          </span>
        </p>
      )}
    </Card>
  );
}
