import { Medal, Target, TrendingUp, type LucideIcon } from "lucide-react";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { Card } from "@/components/ui/Card";
import { Selo } from "@/components/ui/Selo";
import type { TipoDoFeed } from "@/lib/academia/feed";
import type { FeedNaTela, ItemDoFeed } from "@/lib/academia/tipos";
import { BotaoDeParabensDoFeed } from "./BotaoDeParabensDoFeed";
import { SeloDaRaridade } from "./SeloDaRaridade";

const ICONE: Record<TipoDoFeed, LucideIcon> = { conquista: Medal, meta: Target, recorde: TrendingUp };
const ROTULO: Record<TipoDoFeed, string> = { conquista: "Conquista", meta: "Meta batida", recorde: "Recorde pessoal" };

/**
 * O Feed da Academia (Ajustes Gerais 7C, FUN-972 — alternativa A "Linha do
 * tempo por dia"): um bloco por dia (Hoje, Ontem, a data) e, nele, uma linha
 * por acontecimento — quem, o que fez, a hora, e o Parabéns com a contagem na
 * própria linha. Sem comentários.
 */
export function FeedDaAcademia({ feed }: { feed: FeedNaTela }) {
  return (
    <div className="flex flex-col gap-5">
      {feed.dias.map((d) => (
        <section key={d.dia} aria-labelledby={`feed-${d.dia}`}>
          <h2 id={`feed-${d.dia}`} className="mb-2 text-helper font-semibold uppercase tracking-wide text-fg-muted">
            {d.rotulo}
          </h2>
          <Card>
            <ul className="divide-y divide-border-soft">
              {d.itens.map((i) => (
                <LinhaDoFeed key={i.id} item={i} podeMandar={feed.podeMandar && !i.eu} />
              ))}
            </ul>
          </Card>
        </section>
      ))}
    </div>
  );
}

function LinhaDoFeed({ item: i, podeMandar }: { item: ItemDoFeed; podeMandar: boolean }) {
  const Icone = ICONE[i.tipo];
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <AvatarImage src={i.fotoUrl} name={i.nome} size={32} fontSize={12} />
      <div className="min-w-0 flex-1">
        <p className="text-ui text-fg-secondary">
          <span className="font-semibold text-fg">{i.nome}</span>
          {i.eu && (
            <>
              {" "}
              <Selo tom="marca">Você</Selo>
            </>
          )}{" "}
          {i.acao} <span className="font-medium text-fg">{i.destaque}</span>
          {i.raridade && (
            <>
              {" "}
              <SeloDaRaridade raridade={i.raridade} />
            </>
          )}
        </p>
        <p className="mt-0.5 flex items-center gap-1.5 text-helper text-fg-muted">
          <Icone size={12} aria-hidden />
          <span>{ROTULO[i.tipo]}</span>
          <span aria-hidden>·</span>
          <time dateTime={`${i.dia}T${i.hora}`}>{i.hora}</time>
        </p>
      </div>
      <BotaoDeParabensDoFeed acontecimentoId={i.id} nome={i.nome} total={i.parabens} dei={i.dei} podeMandar={podeMandar} />
    </li>
  );
}
