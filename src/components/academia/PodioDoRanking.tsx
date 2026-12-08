import { Crown, Medal } from "lucide-react";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { CartaoDaPessoa } from "@/components/shared/CartaoDaPessoa";
import { Selo } from "@/components/ui/Selo";
import { BotaoDeParabens, type ParabensDaLinha } from "./BotaoDeParabens";

/** Um lugar do pódio: quem, e o número já em texto ("62 PPM", "87,5%"). */
export type LugarNoPodio = {
  posicao: number;
  userId: string;
  nome: string;
  fotoUrl: string | null;
  setor: string | null;
  eu: boolean;
  valor: string;
  /** A linha de apoio embaixo do número ("96% de precisão", "4 de 4 testes"). */
  detalhe?: string;
};

/** A cor da medalha de cada lugar — a mesma no pódio do ranking e no Hall. */
export const COR_DA_MEDALHA: Record<number, string> = {
  1: "bg-warning/15 text-warning-fg",
  2: "bg-surface-2 text-fg-secondary",
  3: "bg-grupo/10 text-grupo-fg",
};

export function Medalha({ posicao, tamanho = 32 }: { posicao: number; tamanho?: number }) {
  const Icone = posicao === 1 ? Crown : Medal;
  return (
    <span
      className={`inline-flex flex-shrink-0 items-center justify-center rounded-full ${COR_DA_MEDALHA[posicao] ?? COR_DA_MEDALHA[2]}`}
      style={{ width: tamanho, height: tamanho }}
    >
      <Icone size={Math.round(tamanho / 2)} aria-hidden />
      <span className="sr-only">{posicao}º lugar</span>
    </span>
  );
}

/**
 * O pódio do ranking em três cartões (Ajustes Gerais 7A, MEL-970, 02/12/2026 —
 * alternativa C "Eu × todos"): 1º, 2º e 3º lado a lado, com a medalha, o
 * número e o "Parabéns"; a tabela embaixo começa no 4º. O pódio em degraus
 * da melhoria-823 ocupava a largura que a coluna "Eu" agora usa.
 */
export function PodioDoRanking({ lugares, titulo, parabens }: { lugares: LugarNoPodio[]; titulo: string; parabens?: ParabensDaLinha }) {
  const tres = lugares.filter((l) => l.posicao >= 1 && l.posicao <= 3).sort((a, b) => a.posicao - b.posicao);
  if (tres.length === 0) return null;
  return (
    <section aria-label={titulo} className="mb-4">
      <h2 className="mb-2 text-ui font-semibold text-fg-secondary">{titulo}</h2>
      <ol className="grid gap-3 sm:grid-cols-3">
        {tres.map((l) => (
          <li
            key={l.userId}
            className={`flex min-w-0 items-center gap-3 rounded-lg border bg-surface px-3.5 py-3 shadow-xs ${l.eu ? "border-grupo/40 bg-grupo/5" : "border-border"}`}
            aria-current={l.eu ? "true" : undefined}
          >
            <Medalha posicao={l.posicao} />
            <CartaoDaPessoa usuarioId={l.userId} nome={l.nome} repete>
              <AvatarImage src={l.fotoUrl} name={l.nome} size={36} fontSize={14} />
            </CartaoDaPessoa>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex min-w-0 items-center gap-1">
                <CartaoDaPessoa usuarioId={l.userId} nome={l.nome}>
                  <span className={`truncate text-ui text-fg ${l.eu ? "font-semibold" : "font-medium"}`}>{l.nome}</span>
                </CartaoDaPessoa>
                {l.eu && <Selo tom="marca">Você</Selo>}
              </span>
              <span className="truncate text-ui text-fg-muted">
                {l.setor && <>{l.setor} · </>}
                <span className="font-semibold text-fg tabular-nums">{l.valor}</span>
              </span>
              {l.detalhe && <span className="truncate text-helper text-fg-muted">{l.detalhe}</span>}
            </span>
            {parabens && !l.eu && <BotaoDeParabens paraUserId={l.userId} nome={l.nome} parabens={parabens} compacto />}
          </li>
        ))}
      </ol>
    </section>
  );
}
