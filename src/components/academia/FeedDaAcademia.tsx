import { Flame, Medal, PartyPopper, Target, TrendingUp, type LucideIcon } from "lucide-react";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { CartaoDaPessoa } from "@/components/shared/CartaoDaPessoa";
import { Card } from "@/components/ui/Card";
import { Selo } from "@/components/ui/Selo";
import type { Raridade } from "@/lib/academia/conquistas";
import type { TipoDoFeed } from "@/lib/academia/feed";
import { diasEmTexto } from "@/lib/academia/sequencia";
import type { FeedNaTela, ItemDoFeed, ParabensParaVoce } from "@/lib/academia/tipos";
import { BotaoDeParabensDoFeed } from "./BotaoDeParabensDoFeed";
import { SeloDaRaridade } from "./SeloDaRaridade";

const ICONE: Record<TipoDoFeed, LucideIcon> = { conquista: Medal, meta: Target, recorde: TrendingUp };
const ROTULO: Record<TipoDoFeed, string> = { conquista: "Conquista", meta: "Meta batida", recorde: "Recorde pessoal" };

/**
 * O medalhão do cartão, na cor da raridade (a conquista) ou do tipo (a meta
 * na cor da marca, o recorde no verde). As cores são as do `SeloDaRaridade`.
 */
const COR_DA_RARIDADE: Record<Raridade, string> = {
  comum: "bg-surface-2 text-fg-secondary border-border-strong",
  rara: "bg-success-bg text-success-fg border-success/40",
  epica: "bg-brand-subtle text-brand border-brand/40",
  lendaria: "bg-warning-bg text-warning-fg border-warning/50",
};
const corDoMedalhao = (i: ItemDoFeed) =>
  i.tipo === "conquista" ? COR_DA_RARIDADE[i.raridade ?? "comum"] : i.tipo === "meta" ? COR_DA_RARIDADE.epica : COR_DA_RARIDADE.rara;

/** "Ganhou a conquista Velocista", "Bateu a meta de 50 PPM em Números", "Recorde pessoal: 64 PPM em Digitação". */
function tituloDoItem(i: ItemDoFeed): string {
  if (i.tipo === "conquista") return `Ganhou a conquista ${i.destaque}`;
  if (i.tipo === "meta") return `Bateu a meta de ${i.destaque}`;
  return `Recorde pessoal: ${i.destaque}`;
}

/**
 * O Feed da Academia em cartões (04/12/2026, Ajustes Gerais 2, ponto 15,
 * alternativa A, MEL-1073), na linha do Duolingo: cada acontecimento é um
 * cartão com quem fez e quando em cima, o medalhão na cor da raridade e o
 * título grande no meio, e no pé o "Dar parabéns" e quem já deu. Os dias
 * (Hoje, Ontem, a data) seguem como títulos entre os cartões. Era uma linha
 * por acontecimento (7C, FUN-972).
 */
export function FeedDaAcademia({ feed }: { feed: FeedNaTela }) {
  return (
    <div className="flex flex-col gap-5">
      {feed.dias.map((d) => (
        <section key={d.dia} aria-labelledby={`feed-${d.dia}`} className="flex flex-col gap-3">
          <h2 id={`feed-${d.dia}`} className="c41-rotulo">
            {d.rotulo}
          </h2>
          <ul className="flex flex-col gap-3">
            {d.itens.map((i) => (
              <CartaoDoFeed key={i.id} item={i} podeMandar={feed.podeMandar && !i.eu} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function CartaoDoFeed({ item: i, podeMandar }: { item: ItemDoFeed; podeMandar: boolean }) {
  const Icone = ICONE[i.tipo];
  return (
    <li>
      <Card as="section" aria-label={`${i.nome}: ${tituloDoItem(i)}`} className="overflow-hidden">
        <div className="flex items-center gap-3 px-4 pt-4">
          <CartaoDaPessoa usuarioId={i.userId} nome={i.nome} repete>
            <AvatarImage src={i.fotoUrl} name={i.nome} size={32} fontSize={12} />
          </CartaoDaPessoa>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-1.5 text-ui font-semibold text-fg">
              <CartaoDaPessoa usuarioId={i.userId} nome={i.nome}>
                {i.nome}
              </CartaoDaPessoa>
              {i.eu && <Selo tom="marca">Você</Selo>}
            </p>
            <p className="text-helper text-fg-muted">
              <time dateTime={`${i.dia}T${i.hora}`}>{i.hora}</time>
            </p>
          </div>
          <Selo tom="neutro">{ROTULO[i.tipo]}</Selo>
        </div>

        <div className="flex items-center gap-4 px-4 py-4">
          <span aria-hidden className={`grid size-12 flex-shrink-0 place-items-center rounded-full border-2 ${corDoMedalhao(i)}`}>
            <Icone size={22} />
          </span>
          <div className="min-w-0">
            <h3 className="text-section font-semibold tracking-tight text-fg">{tituloDoItem(i)}</h3>
            {i.descricao && <p className="mt-0.5 text-ui text-fg-secondary">{i.descricao}</p>}
            {i.raridade && (
              <div className="mt-1.5">
                <SeloDaRaridade raridade={i.raridade} />
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-border bg-surface-2 px-4 py-2.5">
          <BotaoDeParabensDoFeed acontecimentoId={i.id} nome={i.nome} total={i.parabens} dei={i.dei} podeMandar={podeMandar} eu={i.eu} />
          <QuemDeuParabens item={i} />
        </div>
      </Card>
    </li>
  );
}

/** As fotos de quem deu parabéns e a frase ("Paulo, Ana e mais 2 deram parabéns"), ou o convite para ser o primeiro. */
function QuemDeuParabens({ item: i }: { item: ItemDoFeed }) {
  if (i.parabens === 0) {
    return i.eu ? null : <span className="ml-auto text-helper text-fg-muted">Seja o primeiro a dar parabéns</span>;
  }
  return (
    <span className="ml-auto flex min-w-0 items-center gap-2 text-helper text-fg-secondary">
      <span aria-hidden className="flex -space-x-1.5">
        {i.quemDeu.map((p) => (
          <AvatarImage key={p.id} src={p.fotoUrl} name={p.nome} size={20} fontSize={8} className="ring-2 ring-surface" />
        ))}
      </span>
      <span className="truncate">{fraseDeQuemDeu(i)}</span>
    </span>
  );
}

/** "Você e Luísa deram parabéns", "Paulo, Ana e mais 2 deram parabéns", "Bianca deu parabéns". */
export function fraseDeQuemDeu(i: Pick<ItemDoFeed, "parabens" | "quemDeu" | "dei">): string {
  const nomes = i.quemDeu.map((p) => p.nome.split(" ")[0]);
  const lista = i.dei ? ["Você", ...nomes.filter((_, k) => !i.quemDeu[k].eu)] : nomes;
  const mostrados = lista.slice(0, 2);
  const resto = i.parabens - mostrados.length;
  const quem = resto > 0 ? `${mostrados.join(", ")} e mais ${resto}` : mostrados.length === 2 ? `${mostrados[0]} e ${mostrados[1]}` : mostrados[0] ?? "";
  return `${quem} ${i.parabens === 1 ? "deu" : "deram"} parabéns`;
}

/**
 * A coluna "Para você" (MEL-1073, alternativa A): os parabéns que quem olha
 * recebeu nos últimos 30 dias — pelo que fez no Feed e pelo lugar no ranking —
 * e a sequência do desafio do dia. Sem nada recebido, a frase diz onde vai
 * aparecer.
 */
export function ParaVoce({ itens, sequencia, parabensNoMes }: { itens: ParabensParaVoce[]; sequencia: number; parabensNoMes: number }) {
  return (
    <aside aria-label="Para você" className="flex flex-col gap-4">
      <Card as="section" aria-labelledby="para-voce-titulo" className="flex flex-col gap-1 p-4">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h2 id="para-voce-titulo" className="text-card-title font-semibold text-fg">Para você</h2>
          <span className="text-helper text-fg-muted">Últimos 30 dias</span>
        </div>
        {itens.length === 0 ? (
          <p className="text-ui text-fg-muted">Os parabéns que você receber aparecem aqui.</p>
        ) : (
          <ul className="flex flex-col">
            {itens.map((p) => (
              <li key={p.id} className="flex items-start gap-2.5 border-t border-border py-2.5 first:border-t-0 first:pt-0">
                <span aria-hidden className="grid size-8 flex-shrink-0 place-items-center rounded-full bg-brand-subtle text-brand">
                  <PartyPopper size={15} />
                </span>
                <div className="min-w-0">
                  <p className="text-ui text-fg-secondary">
                    <span className="font-semibold text-fg">{p.quem}</span> {p.verbo} parabéns {p.peloQue}
                  </p>
                  <p className="text-helper text-fg-muted">{p.quando}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {sequencia > 0 && (
        <Card as="section" aria-label="Sua sequência" className="flex items-center gap-3.5 p-4">
          <span aria-hidden className={`grid size-12 flex-shrink-0 place-items-center rounded-full border-2 ${COR_DA_RARIDADE.lendaria}`}>
            <Flame size={22} />
          </span>
          <div className="min-w-0">
            <p className="text-metric font-semibold tabular-nums text-fg">{diasEmTexto(sequencia)}</p>
            <p className="text-helper text-fg-muted">
              seguidos no desafio do dia{parabensNoMes > 0 ? ` · ${parabensNoMes} ${parabensNoMes === 1 ? "parabéns recebido" : "parabéns recebidos"} no mês` : ""}
            </p>
          </div>
        </Card>
      )}
    </aside>
  );
}
