import { Medal } from "lucide-react";
import { Card } from "@/components/ui/Card";
import type { ConquistaPerto } from "@/lib/academia/inicio";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

/**
 * As conquistas perto de sair, no Início (Ajustes Gerais 7B, MEL-971): as
 * três que faltam com mais progresso, cada uma com a barra e o número. Todas
 * as conquistas continuam no bloco recolhível do fim da página.
 */
export function ConquistasPerto({ perto, className = "" }: { perto: ConquistaPerto[]; className?: string }) {
  return (
    <Card as="section" aria-labelledby="conquistas-perto-titulo" className={`flex flex-col gap-3 p-4 sm:p-5 ${className}`.trim()}>
      <h2 id="conquistas-perto-titulo" className="flex items-center gap-2 text-body font-semibold text-fg">
        <Medal size={16} aria-hidden className="text-warning-fg" /> Perto de conquistar
      </h2>
      {perto.length === 0 ? (
        <VazioDeSecao>Nenhuma em andamento.</VazioDeSecao>
      ) : (
        <ul className="flex flex-col gap-3">
          {perto.map((c) => (
            <li key={c.codigo} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-ui">
                <span className="font-medium text-fg">{c.titulo}</span>
                <span className="text-helper text-fg-muted tabular-nums">
                  {c.atual} de {c.alvo} {c.unidade}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={c.titulo}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={c.pct}
                aria-valuetext={`${c.atual} de ${c.alvo} ${c.unidade}`}
                className="h-1.5 overflow-hidden rounded-full bg-surface-2"
              >
                <div className="h-full rounded-full bg-warning" style={{ width: `${c.pct}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
