import { Check } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { NIVEIS, ROTULO_DO_NIVEL, ROTULO_DO_TESTE, TEMPO_DA_DIGITACAO_S, TEMPO_DA_LOGICA_S, TEMPO_DOS_ATALHOS_S, type Nivel, type Teste } from "@/lib/academia/regras";
import { resultadoEmTexto } from "@/lib/academia/ranking";
import type { ResumoDoTeste } from "@/lib/academia/tipos";
import { DESCRICAO_DO_TESTE } from "./descricoes";
import { IconeDoTeste } from "./IconeDoTeste";

const SEGUNDOS: Record<Teste, number> = { digitacao: TEMPO_DA_DIGITACAO_S, numeros: TEMPO_DA_DIGITACAO_S, logica: TEMPO_DA_LOGICA_S, atalhos: TEMPO_DOS_ATALHOS_S };

/** "60 s", "3 min". */
const duracaoEmTexto = (s: number) => (s >= 120 && s % 60 === 0 ? `${s / 60} min` : `${s} s`);

/**
 * O cartão de um teste no catálogo da aba Testes (10/11/2026; desde os Ajustes
 * Gerais 7B, MEL-971, alternativa A "Painel pessoal + catálogo"): o que é o
 * teste, a tentativa valendo de hoje em cada nível (livre, usada ou sem
 * conteúdo cadastrado), o melhor do mês e os dois caminhos — valendo e treino
 * livre. O progresso da pessoa mora no Início.
 */
export function CartaoDoTeste({ resumo, disponivel, podeFazer }: { resumo: ResumoDoTeste; disponivel: Record<Nivel, boolean>; podeFazer: boolean }) {
  const { teste, melhor, usadosHoje } = resumo;
  const tituloId = `teste-${teste}-titulo`;
  return (
    <Card as="section" aria-labelledby={tituloId} className="flex flex-col overflow-hidden">
      <div className="flex flex-col gap-2 bg-gradient-to-b from-grupo/10 to-transparent p-4 sm:p-5">
        <span aria-hidden className="flex size-11 items-center justify-center rounded-lg bg-grupo/10 text-grupo">
          <IconeDoTeste teste={teste} size={22} />
        </span>
        <h3 id={tituloId} className="text-card-title font-semibold text-fg">{ROTULO_DO_TESTE[teste]}</h3>
        <div className="flex flex-wrap gap-1">
          <Selo tom="neutro">{duracaoEmTexto(SEGUNDOS[teste])}</Selo>
          <Selo tom="neutro">3 níveis</Selo>
        </div>
        <p className="text-helper text-fg-muted">{DESCRICAO_DO_TESTE[teste]}</p>
      </div>

      <div className="flex flex-1 flex-col gap-2 px-4 pb-4 sm:px-5 sm:pb-5">
        <h4 className="text-ui font-semibold text-fg">Valendo hoje</h4>
        <ul className="flex flex-col gap-1" aria-label={`Tentativa valendo de hoje em ${ROTULO_DO_TESTE[teste]}`}>
          {NIVEIS.map((n) => {
            const usada = usadosHoje.includes(n);
            const semConteudo = !usada && !disponivel[n];
            return (
              <li
                key={n}
                className={`flex items-center justify-between rounded-md border border-border px-2.5 py-1.5 text-ui ${usada || semConteudo ? "text-fg-muted" : "text-fg"}`}
              >
                <span className="font-medium">{ROTULO_DO_NIVEL[n]}</span>
                {usada ? (
                  <span className="inline-flex items-center gap-1">
                    <Check size={13} aria-hidden /> usada
                  </span>
                ) : semConteudo ? (
                  <span>sem conteúdo</span>
                ) : (
                  <span className="font-medium text-success-fg">livre</span>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-ui text-fg-secondary">
          Seu melhor do mês:{" "}
          {melhor ? (
            <span className="font-semibold text-fg tabular-nums">
              {resultadoEmTexto(teste, melhor)} <span className="font-normal text-fg-muted">({ROTULO_DO_NIVEL[melhor.nivel]})</span>
            </span>
          ) : (
            <span className="text-fg-muted">ainda nenhum</span>
          )}
        </p>
        {podeFazer && (
          <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
            <Button href={`/academia/testes/${teste}?modo=valendo`} size="sm" className="min-h-11 sm:min-h-0" aria-label={`Fazer ${ROTULO_DO_TESTE[teste]} valendo`}>
              Valendo
            </Button>
            <Button href={`/academia/testes/${teste}?modo=treino`} size="sm" variant="secondary" className="min-h-11 sm:min-h-0" aria-label={`Treino livre de ${ROTULO_DO_TESTE[teste]}`}>
              Treino livre
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
