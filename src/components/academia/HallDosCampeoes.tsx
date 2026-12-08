import { Crown, Gift, TrendingUp } from "lucide-react";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { CartaoDaPessoa } from "@/components/shared/CartaoDaPessoa";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { COR_DO_TOM, Selo } from "@/components/ui/Selo";
import { mesPorExtensoLongo } from "@/lib/academia/regras";
import {
  CATEGORIA_DA_EVOLUCAO, ROTULO_DA_CATEGORIA, campeoesNaLinha, cartoesDoTrofeu, galeriaDoHall, partesDoValor, type CartaoDoTrofeu, type CategoriaDoHall,
} from "@/lib/academia/hall";
import type { CampeaoNaTela, MesDoHall, ParabensDeQuemOlha } from "@/lib/academia/tipos";
import { BotaoDeParabens } from "./BotaoDeParabens";
import { IconeDoTeste } from "./IconeDoTeste";
import { COR_DA_MEDALHA } from "./PodioDoRanking";

/** O prêmio do mês em destaque, numa pílula que quebra a linha no celular. */
const PILULA = "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-ui font-medium";

const parabensDa =(c: CampeaoNaTela, mes: string, parabens: ParabensDeQuemOlha) => ({
  mes, tipo: c.categoria, podeMandar: parabens.podeMandar, enviados: parabens.enviados[`${mes}:${c.categoria}`] ?? [],
});

function IconeDaCategoria({ categoria, size }: { categoria: CategoriaDoHall; size?: number }) {
  return categoria === CATEGORIA_DA_EVOLUCAO ? <TrendingUp size={size} aria-hidden /> : <IconeDoTeste teste={categoria} size={size} />;
}

/** O prêmio do mês como estava quando ele fechou: o do pódio e o da maior evolução. */
function premiosDoMes(campeoes: readonly CampeaoNaTela[]): { podio: string[]; evolucao: string | null } {
  return {
    podio: [...new Set(campeoes.filter((c) => c.categoria !== CATEGORIA_DA_EVOLUCAO).map((c) => c.premio).filter((p): p is string => Boolean(p)))],
    evolucao: campeoes.find((c) => c.categoria === CATEGORIA_DA_EVOLUCAO)?.premio ?? null,
  };
}

// ─── O mês em destaque: um cartão-troféu por categoria ───────────────────────

function CartaoTrofeu({ cartao, mes, parabens }: { cartao: CartaoDoTrofeu<CampeaoNaTela>; mes: string; parabens: ParabensDeQuemOlha }) {
  const { categoria, principal: c, demais } = cartao;
  const evolucao = categoria === CATEGORIA_DA_EVOLUCAO;
  const [numero, detalhe] = partesDoValor(categoria, c.valor);
  const anel = evolucao ? "ring-success" : c.posicao === 1 ? "ring-warning" : "ring-border-strong";
  return (
    <li
      className={`flex min-w-0 flex-col items-center rounded-lg border bg-surface px-3.5 pb-3.5 pt-4 text-center shadow-xs ${c.eu ? "border-grupo/40 bg-grupo/5" : "border-border"}`}
      aria-current={c.eu ? "true" : undefined}
    >
      <h3 className={`flex items-center gap-1.5 text-ui font-semibold ${evolucao ? "text-success-fg" : "text-fg-secondary"}`}>
        <IconeDaCategoria categoria={categoria} size={14} /> {ROTULO_DA_CATEGORIA[categoria]}
      </h3>
      <span className="relative mt-3">
        <span className={`block rounded-full ring-[3px] ring-offset-2 ring-offset-surface ${anel}`}>
          <CartaoDaPessoa usuarioId={c.userId} nome={c.nome} repete className="rounded-full">
            <AvatarImage src={c.fotoUrl} name={c.nome} size={72} fontSize={24} />
          </CartaoDaPessoa>
        </span>
        {/* A medalha sobre a foto (05/12/2026, MEL-1123): a tinta da medalha é
            translúcida e, direto sobre a foto, a coroa sumia. Agora ela fica
            sobre o fundo do cartão (bg-surface), como nas outras medalhas. */}
        <span aria-hidden className="absolute -bottom-1.5 -right-1.5 inline-flex size-7 rounded-full border-2 border-surface bg-surface">
          <span
            className={`inline-flex size-full items-center justify-center rounded-full ${
              evolucao ? "bg-success-bg text-success-fg" : COR_DA_MEDALHA[c.posicao] ?? COR_DA_MEDALHA[2]
            }`}
          >
            {evolucao ? <TrendingUp size={14} /> : c.posicao === 1 ? <Crown size={14} /> : <span className="text-micro font-bold">{c.posicao}º</span>}
          </span>
        </span>
      </span>
      <span className="mt-3 flex w-full min-w-0 items-center justify-center gap-1">
        <span className="sr-only">{evolucao ? "Maior evolução: " : `${c.posicao}º lugar: `}</span>
        <CartaoDaPessoa usuarioId={c.userId} nome={c.nome}>
          <span className={`truncate text-body text-fg ${c.eu ? "font-bold" : "font-semibold"}`}>{c.nome}</span>
        </CartaoDaPessoa>
        {c.eu && <Selo tom="marca">Você</Selo>}
      </span>
      <span className="font-display text-title font-semibold leading-tight text-fg tabular-nums">{numero}</span>
      {detalhe && <span className="w-full truncate text-ui text-fg-muted tabular-nums">{detalhe}</span>}

      {demais.length > 0 && (
        <ol className="mt-3 flex w-full flex-col gap-1" aria-label={`Demais lugares em ${ROTULO_DA_CATEGORIA[categoria]}`}>
          {demais.map((d) => (
            <li
              key={`${d.categoria}-${d.posicao}`}
              className={`flex min-w-0 items-center gap-2 rounded-md px-2 py-1 text-ui ${d.eu ? "bg-grupo/10" : "bg-surface-2"}`}
              aria-current={d.eu ? "true" : undefined}
            >
              <span className="w-6 flex-shrink-0 font-semibold text-fg-secondary tabular-nums">{d.posicao}º</span>
              <CartaoDaPessoa usuarioId={d.userId} nome={d.nome} className="min-w-0 flex-1">
                <AvatarImage src={d.fotoUrl} name={d.nome} size={20} fontSize={9} />
                <span className={`min-w-0 flex-1 truncate text-left text-fg ${d.eu ? "font-semibold" : ""}`}>{d.nome}</span>
              </CartaoDaPessoa>
              <span className="flex-shrink-0 text-fg-muted tabular-nums">{partesDoValor(d.categoria, d.valor)[0]}</span>
              {!d.eu && <BotaoDeParabens paraUserId={d.userId} nome={d.nome} parabens={parabensDa(d, mes, parabens)} compacto />}
            </li>
          ))}
        </ol>
      )}

      {!c.eu && parabens.podeMandar && (
        <div className="mt-auto w-full pt-3">
          <BotaoDeParabens paraUserId={c.userId} nome={c.nome} parabens={parabensDa(c, mes, parabens)} largo />
        </div>
      )}
    </li>
  );
}

function MesEmDestaque({ mes, campeoes, parabens }: MesDoHall & { parabens: ParabensDeQuemOlha }) {
  const premios = premiosDoMes(campeoes);
  const tituloId = `hall-${mes}`;
  return (
    <section aria-labelledby={tituloId} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={tituloId} className="flex items-center gap-2 text-section font-semibold text-fg">
          <Crown size={20} aria-hidden className="text-warning-fg" /> Campeões de {mesPorExtensoLongo(mes)}
        </h2>
        {(premios.podio.length > 0 || premios.evolucao) && (
          <div className="flex flex-wrap items-center gap-2">
            {premios.podio.length > 0 && (
              <span className={`${PILULA} ${COR_DO_TOM.marca}`}>
                <Gift size={14} aria-hidden className="flex-shrink-0" /> Pódio: {premios.podio.join(" · ")}
              </span>
            )}
            {premios.evolucao && (
              <span className={`${PILULA} ${COR_DO_TOM.sucesso}`}>
                <TrendingUp size={14} aria-hidden className="flex-shrink-0" /> Maior evolução: {premios.evolucao}
              </span>
            )}
          </div>
        )}
      </div>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" aria-label={`Campeões de ${mesPorExtensoLongo(mes)}`}>
        {cartoesDoTrofeu(campeoes).map((cartao) => (
          <CartaoTrofeu key={cartao.categoria} cartao={cartao} mes={mes} parabens={parabens} />
        ))}
      </ol>
    </section>
  );
}

// ─── Os meses anteriores: recolhidos, com os campeões na linha ───────────────

function Linha({ c, mes, parabens }: { c: CampeaoNaTela; mes: string; parabens: ParabensDeQuemOlha }) {
  return (
    <li className={`flex items-center gap-2.5 rounded-md px-2 py-1.5 ${c.eu ? "bg-grupo/10" : ""}`} aria-current={c.eu ? "true" : undefined}>
      <span className={`inline-flex size-7 flex-shrink-0 items-center justify-center rounded-full text-helper font-semibold tabular-nums ${COR_DA_MEDALHA[c.posicao] ?? COR_DA_MEDALHA[2]}`}>
        {c.categoria === CATEGORIA_DA_EVOLUCAO ? <TrendingUp size={14} aria-label="Maior evolução" /> : `${c.posicao}º`}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-2 text-ui">
        <CartaoDaPessoa usuarioId={c.userId} nome={c.nome} repete>
          <AvatarImage src={c.fotoUrl} name={c.nome} size={24} fontSize={10} />
        </CartaoDaPessoa>
        <span className="min-w-0">
          <span className={`block truncate text-fg ${c.eu ? "font-semibold" : ""}`}>
            <CartaoDaPessoa usuarioId={c.userId} nome={c.nome}>
              {c.nome}
            </CartaoDaPessoa>{" "}
            {c.eu && <Selo tom="marca">Você</Selo>}
          </span>
          <span className="block truncate text-ui text-fg-muted tabular-nums">{c.valor}</span>
        </span>
      </span>
      {!c.eu && <BotaoDeParabens paraUserId={c.userId} nome={c.nome} parabens={parabensDa(c, mes, parabens)} />}
    </li>
  );
}

function MesAnterior({ mes, campeoes, parabens }: MesDoHall & { parabens: ParabensDeQuemOlha }) {
  const premios = premiosDoMes(campeoes);
  const nomes = campeoesNaLinha(campeoes);
  return (
    <BlocoRecolhivel
      className="bg-surface shadow-xs"
      titulo={
        <span className="flex min-w-0 items-center gap-2">
          <Crown size={16} aria-hidden className="flex-shrink-0 text-warning-fg" />
          <span className="flex-shrink-0 first-letter:uppercase">{mesPorExtensoLongo(mes)}</span>
          {nomes && <span className="min-w-0 truncate font-normal text-fg-secondary">{nomes}</span>}
        </span>
      }
    >
      <div className="flex flex-col gap-3">
        {(premios.podio.length > 0 || premios.evolucao) && (
          <p className="flex items-start gap-1.5 text-ui text-fg-secondary">
            <Gift size={14} aria-hidden className="mt-0.5 flex-shrink-0 text-grupo" />
            <span>
              {premios.podio.length > 0 && <>Prêmio: {premios.podio.join(" · ")}</>}
              {premios.podio.length > 0 && premios.evolucao && " · "}
              {premios.evolucao && <>Maior evolução: {premios.evolucao}</>}
            </span>
          </p>
        )}
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {cartoesDoTrofeu(campeoes).map(({ categoria, principal, demais }) => (
            <div key={categoria} className="rounded-md border border-border-soft p-2">
              <h3 className="mb-1 flex items-center gap-1.5 px-2 text-ui font-medium text-fg-secondary">
                <IconeDaCategoria categoria={categoria} size={14} />
                {ROTULO_DA_CATEGORIA[categoria]}
              </h3>
              <ol className="flex flex-col gap-0.5" aria-label={`${ROTULO_DA_CATEGORIA[categoria]} em ${mesPorExtensoLongo(mes)}`}>
                {[principal, ...demais].map((c) => (
                  <Linha key={`${c.categoria}-${c.posicao}`} c={c} mes={mes} parabens={parabens} />
                ))}
              </ol>
            </div>
          ))}
        </div>
      </div>
    </BlocoRecolhivel>
  );
}

/**
 * O Hall dos campeões (Fase 2, 11/11/2026) em galeria do mês (Ajustes Gerais
 * 7A, MEL-970, 02/12/2026 — alternativa A, escolhida pelo Kauan): o mês
 * encerrado mais recente em destaque, com um cartão-troféu por teste e a
 * maior evolução; os meses anteriores recolhidos, começando fechados, com os
 * campeões na linha. Celebra quem acabou de ganhar, e a página não cresce a
 * cada mês. O "Parabéns" continua em cada lugar.
 */
export function HallDosCampeoes({ meses, mes, parabens }: { meses: MesDoHall[]; mes?: string | null; parabens: ParabensDeQuemOlha }) {
  const { destaque, anteriores } = galeriaDoHall(meses, mes);
  // Com um mês antigo no destaque, a lista de baixo tem também os mais novos.
  const soAnteriores = !destaque || anteriores.every((m) => m.mes < destaque.mes);
  return (
    <div className="flex flex-col gap-6">
      {destaque && <MesEmDestaque {...destaque} parabens={parabens} />}
      {anteriores.length > 0 && (
        <section aria-labelledby="hall-anteriores" className="flex flex-col gap-2">
          <h2 id="hall-anteriores" className="text-ui font-semibold text-fg-secondary">
            {soAnteriores ? "Meses anteriores" : "Outros meses"}
          </h2>
          {anteriores.map((m) => (
            <MesAnterior key={m.mes} {...m} parabens={parabens} />
          ))}
        </section>
      )}
    </div>
  );
}
