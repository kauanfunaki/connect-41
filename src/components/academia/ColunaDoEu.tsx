import Link from "next/link";
import { ChartNoAxesColumn } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { Sparkline } from "@/components/shared/Graficos";
import {
  diaCurto, faltaEmTexto, pontosNormalizados, valorDoDiaEmTexto, variacaoEmTexto, type FaltaParaOProximo, type RecorteDaColuna,
} from "@/lib/academia/colocacao";
import { mediaEmTexto } from "@/lib/academia/ranking";
import { ROTULO_CURTO_DO_TESTE, TESTES, type Nivel, type Teste } from "@/lib/academia/regras";
import type { ColocacaoNoMes, GraficoDoMes } from "@/lib/academia/tipos";
import { IconeDoTeste } from "./IconeDoTeste";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

const CARTAO = "rounded-lg border border-border bg-surface p-4 shadow-xs";

type Props = {
  /** O teste da aba, ou a média de todos os testes. */
  recorte: RecorteDaColuna;
  nivel: Nivel | null;
  /** "Digitação", "Média geral" — com o nível, quando filtrado. */
  rotulo: string;
  /** Onde quem olha está no recorte da tabela, e quanto falta para o de cima. */
  proximo: FaltaParaOProximo | null;
  foraDoRanking: boolean;
  /** O número de quem olha no recorte ("54 PPM · 95%"), ou nulo sem resultado. */
  meuNumero: string | null;
  /** "Fazer valendo", no mês corrente. */
  fazerValendo: string | null;
  colocacao: ColocacaoNoMes;
  /** O link de cada aba ("media" é a Média geral). */
  links: Record<RecorteDaColuna, string>;
  /** A evolução dos 30 dias (só num teste). */
  grafico: GraficoDoMes | null;
  /** O mês da tela é o de hoje (o eixo termina em "hoje"). */
  mesCorrente: boolean;
};

/**
 * A coluna "Eu" do ranking (Ajustes Gerais 7A, MEL-970, 02/12/2026 —
 * alternativa C "Eu × todos"): a posição de quem olha e quanto falta para o
 * de cima, a colocação em cada teste e a evolução nos últimos 30 dias. Responde
 * primeiro onde a pessoa está e quanto falta, que é o que faz voltar ao teste.
 */
export function ColunaDoEu({ recorte, nivel, rotulo, proximo, foraDoRanking, meuNumero, fazerValendo, colocacao, links, grafico, mesCorrente }: Props) {
  return (
    <aside aria-label="Você no ranking" className="grid content-start gap-4 sm:grid-cols-2 xl:grid-cols-1">
      <section aria-labelledby="eu-posicao" className={`${CARTAO} flex flex-col gap-3`}>
        <h2 id="eu-posicao" className="text-ui font-semibold text-fg">
          Sua posição · {rotulo}
        </h2>
        {foraDoRanking ? (
          <p className="text-ui text-fg-secondary">Fora do ranking</p>
        ) : proximo ? (
          <>
            <p className="flex items-baseline gap-2">
              <span className="font-display text-metric font-bold leading-none text-fg tabular-nums">{proximo.posicao}º</span>
              <span className="text-ui text-fg-muted tabular-nums">de {proximo.participantes}</span>
            </p>
            <div className="flex flex-col gap-1.5">
              <p className="text-ui text-fg-secondary">{faltaEmTexto(recorte, nivel, proximo)}</p>
              {proximo.acimaPosicao !== null && (
                <div
                  role="meter"
                  aria-label={`Seus pontos perto dos do ${proximo.acimaPosicao}º`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(proximo.progresso * 100)}
                  className="h-2 overflow-hidden rounded-full bg-surface-2"
                >
                  <div className="h-full rounded-full bg-grupo-solid" style={{ width: `${Math.round(proximo.progresso * 100)}%` }} />
                </div>
              )}
            </div>
          </>
        ) : (
          <VazioDeSecao>Sem resultado valendo neste recorte.</VazioDeSecao>
        )}
        {meuNumero && (
          <p className="text-ui text-fg-secondary">
            Seu número: <span className="font-semibold text-fg tabular-nums">{meuNumero}</span>
          </p>
        )}
        {fazerValendo && (
          <Button href={fazerValendo} className="min-h-11 self-start sm:min-h-0">
            Fazer valendo
          </Button>
        )}
      </section>

      <section aria-labelledby="eu-testes" className={`${CARTAO} flex flex-col gap-1`}>
        <h2 id="eu-testes" className="mb-1 text-ui font-semibold text-fg">
          Em cada teste
        </h2>
        <ul className="flex flex-col gap-0.5">
          {TESTES.map((t) => {
            const c = colocacao.testes[t];
            return (
              <LinhaDoTeste
                key={t}
                href={links[t]}
                ativa={recorte === t}
                icone={<IconeDoTeste teste={t} size={16} />}
                rotulo={ROTULO_CURTO_DO_TESTE[t]}
                numero={c.numero}
                posicao={c.posicao}
                participantes={c.participantes}
              />
            );
          })}
          <LinhaDoTeste
            href={links.media}
            ativa={recorte === "media"}
            icone={<ChartNoAxesColumn size={16} aria-hidden />}
            rotulo="Média geral"
            numero={colocacao.media ? mediaEmTexto(colocacao.media.media) : null}
            posicao={colocacao.media?.posicao ?? null}
            participantes={null}
          />
        </ul>
      </section>

      {grafico && recorte !== "media" && <EvolucaoDosTrintaDias teste={recorte} grafico={grafico} mesCorrente={mesCorrente} />}
    </aside>
  );
}

function LinhaDoTeste({
  href, ativa, icone, rotulo, numero, posicao, participantes,
}: {
  href: string;
  ativa: boolean;
  icone: React.ReactNode;
  rotulo: string;
  numero: string | null;
  posicao: number | null;
  participantes: number | null;
}) {
  return (
    <li>
      <Link
        href={href}
        aria-current={ativa ? "page" : undefined}
        className={`flex min-h-11 items-center gap-2.5 rounded-md px-2 py-1.5 text-ui transition-colors sm:min-h-9 ${
          ativa ? "bg-grupo/10 font-semibold text-fg" : "text-fg hover:bg-surface-hover"
        }`}
      >
        <span className={`flex-shrink-0 ${ativa ? "text-grupo" : "text-fg-muted"}`}>{icone}</span>
        <span className="min-w-0 flex-1 truncate">{rotulo}</span>
        <span className="text-fg-muted tabular-nums font-normal">{numero ?? "—"}</span>
        <span className="w-12 flex-shrink-0 text-center" title={posicao && participantes ? `${posicao}º de ${participantes}` : undefined}>
          {posicao ? <Selo tom={posicao <= 3 ? "marca" : "neutro"}>{posicao}º</Selo> : <span className="text-fg-muted">—</span>}
        </span>
      </Link>
    </li>
  );
}

function EvolucaoDosTrintaDias({ teste, grafico, mesCorrente }: { teste: Teste; grafico: GraficoDoMes; mesCorrente: boolean }) {
  const { pontos, variacao } = grafico;
  return (
    <section aria-labelledby="eu-grafico" className={`${CARTAO} flex flex-col gap-2`}>
      <div className="flex items-center justify-between gap-2">
        <h2 id="eu-grafico" className="text-ui font-semibold text-fg">
          {mesCorrente ? "Últimos 30 dias" : `30 dias até ${diaCurto(grafico.fim)}`}
        </h2>
        {variacao !== null && (
          <Selo tom={variacao > 0 ? "sucesso" : variacao < 0 ? "perigo" : "neutro"}>{variacaoEmTexto(teste, variacao)}</Selo>
        )}
      </div>
      {pontos.length === 0 ? (
        <VazioDeSecao>Sem resultado valendo.</VazioDeSecao>
      ) : pontos.length === 1 ? (
        <p className="text-ui text-fg-secondary">
          {diaCurto(pontos[0].dia)}: <span className="font-semibold text-fg tabular-nums">{valorDoDiaEmTexto(teste, pontos[0].valor)}</span>
        </p>
      ) : (
        <>
          <Sparkline pontos={pontosNormalizados(pontos, grafico)} cor="var(--c41-grupo)" className="h-16 w-full" />
          <p className="flex justify-between text-helper text-fg-muted tabular-nums" aria-hidden>
            <span>{diaCurto(grafico.inicio)}</span>
            <span>{mesCorrente ? "hoje" : diaCurto(grafico.fim)}</span>
          </p>
          <table className="sr-only">
            <caption>Seu número por dia, em {ROTULO_CURTO_DO_TESTE[teste]}</caption>
            <thead>
              <tr>
                <th scope="col">Dia</th>
                <th scope="col">Número</th>
              </tr>
            </thead>
            <tbody>
              {pontos.map((p) => (
                <tr key={p.dia}>
                  <td>{diaCurto(p.dia)}</td>
                  <td>{valorDoDiaEmTexto(teste, p.valor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
