import { CalendarOff, Check, Flame, Palmtree, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { INICIAIS_DA_SEMANA, dataBR } from "@/lib/datas/calendario";
import { formatarPrecisao } from "@/lib/academia/ranking";
import type { DiaDoQuadro, EstadoDoDia, SemanaDoQuadro } from "@/lib/academia/sequencia";
import type { DesafioDeHoje } from "@/lib/academia/tipos";

const CELULA: Record<EstadoDoDia, string> = {
  feito: "border-success/30 bg-success-bg text-success-fg",
  perdido: "border-danger/25 bg-danger-bg text-danger-fg",
  feriado: "border-dashed border-border bg-surface-2 text-fg-muted",
  ausencia: "border-dashed border-border bg-surface-2 text-fg-muted",
  hoje: "border-2 border-grupo bg-grupo/5 text-grupo-fg",
  vazio: "border-border-soft text-fg-muted",
};

const ROTULO_DO_ESTADO: Record<EstadoDoDia, string> = {
  feito: "feito",
  perdido: "perdido",
  feriado: "sem expediente no escritório",
  ausencia: "folga ou ausência",
  hoje: "hoje",
  vazio: "",
};

const ICONE: Partial<Record<EstadoDoDia, React.ReactNode>> = {
  feito: <Check size={12} strokeWidth={3} aria-hidden />,
  perdido: <X size={12} strokeWidth={3} aria-hidden />,
  feriado: <CalendarOff size={12} aria-hidden />,
  ausencia: <Palmtree size={12} aria-hidden />,
};

const primeiraMaiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "1 dia de trabalho seguido", "5 dias de trabalho seguidos". */
export const sequenciaEmTexto = (n: number) => (n === 1 ? "1 dia de trabalho seguido" : `${n} dias de trabalho seguidos`);

function Celula({ d, inicial }: { d: DiaDoQuadro; inicial: string }) {
  const rotulo = `${dataBR(d.dia)}${ROTULO_DO_ESTADO[d.estado] ? `: ${ROTULO_DO_ESTADO[d.estado]}` : ""}${d.feriado ? ` (${d.feriado})` : ""}`;
  return (
    <li title={rotulo} className={`flex size-9 flex-col items-center justify-center rounded-md border text-micro font-semibold leading-none ${CELULA[d.estado]}`}>
      <span aria-hidden>{inicial}</span>
      <span className="mt-0.5 flex h-3 items-center">{ICONE[d.estado]}</span>
      <span className="sr-only">{rotulo}</span>
    </li>
  );
}

function Legenda() {
  const itens: [EstadoDoDia, string][] = [["feito", "Feito"], ["perdido", "Perdido"], ["feriado", "Sem expediente"], ["ausencia", "Folga ou ausência"], ["hoje", "Hoje"]];
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-helper text-fg-muted" aria-label="Legenda">
      {itens.map(([estado, rotulo]) => (
        <li key={estado} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={`size-3 rounded-sm border ${CELULA[estado]}`} />
          {rotulo}
        </li>
      ))}
    </ul>
  );
}

/**
 * A sequência do desafio do dia no Início (Ajustes Gerais 7B, MEL-971): os
 * dias de trabalho seguidos, o recorde, o caminho para o desafio de hoje e as
 * últimas três semanas de segunda a sexta. Fim de semana fica de fora do
 * quadro, e o feriado do escritório aparece com o nome no título. Desde a
 * resposta do Kauan ao 7B (02/12/2026), o desafio feito no fim de semana ou no
 * feriado soma; sem ele, o dia não quebra a sequência — por isso é "opcional".
 * Desde 07/12/2026 (FUN-1192), o dia sem expediente do escritório entra como o
 * feriado, e a folga ou ausência da pessoa (férias, afastamento, folga da
 * escala) aparece à parte, também sem quebrar.
 */
export function QuadroDaSequencia({
  desafio,
  semanas,
  hojeConta,
  podeFazer,
  className = "",
}: {
  desafio: DesafioDeHoje;
  semanas: SemanaDoQuadro[];
  /** Hoje é dia de trabalho do escritório; no fim de semana e no feriado, o desafio é opcional (soma se feito, não quebra se não). */
  hojeConta: boolean;
  podeFazer: boolean;
  className?: string;
}) {
  const { sequencia } = desafio;
  const hoje = desafio.feitoHoje
    ? `feito hoje${desafio.resultado ? `: ${desafio.resultado.ppm} PPM · ${formatarPrecisao(desafio.resultado.precisao)}%` : ""}`
    : !hojeConta
      ? "hoje é opcional"
      : desafio.usadoHoje
        ? "o de hoje ficou pela metade"
        : desafio.disponivel
          ? "falta o desafio de hoje"
          : "sem texto para o desafio";
  const podeComecar = podeFazer && desafio.disponivel && !desafio.usadoHoje;
  return (
    <Card as="section" aria-labelledby="sequencia-titulo" className={`flex flex-col gap-4 p-4 sm:p-5 ${className}`.trim()}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden className="flex size-11 flex-shrink-0 items-center justify-center rounded-md bg-warning/15 text-warning-fg">
            <Flame size={22} />
          </span>
          <div className="min-w-0">
            <h2 id="sequencia-titulo" className="text-card-title font-semibold text-fg">
              {sequencia.atual > 0 ? sequenciaEmTexto(sequencia.atual) : "Sem sequência agora"}
            </h2>
            <p className="text-ui text-fg-muted tabular-nums">
              {primeiraMaiuscula([sequencia.maior > 0 ? `Recorde: ${sequencia.maior}` : "", hoje, sequencia.folgaUsada ? "folga da semana usada" : ""].filter(Boolean).join(" · "))}
            </p>
          </div>
        </div>
        {desafio.feitoHoje ? (
          <span className="inline-flex items-center gap-1 text-ui font-medium text-success-fg">
            <Check size={15} aria-hidden /> Feito
          </span>
        ) : (
          podeComecar && (
            <Button href="/academia/desafio" className="min-h-11 sm:min-h-0">
              Fazer o desafio
            </Button>
          )
        )}
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        {semanas.map((s) => (
          <div key={s.segunda} className="flex flex-col gap-1">
            <span className="text-helper text-fg-muted">Semana de {dataBR(s.segunda).slice(0, 5)}</span>
            <ol className="flex gap-1" aria-label={`Semana de ${dataBR(s.segunda)}`}>
              {s.dias.map((d, i) => (
                <Celula key={d.dia} d={d} inicial={INICIAIS_DA_SEMANA[i]} />
              ))}
            </ol>
          </div>
        ))}
      </div>
      <Legenda />
    </Card>
  );
}
