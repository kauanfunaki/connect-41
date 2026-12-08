import { AvatarImage } from "@/components/shared/AvatarImage";
import { CartaoDaPessoa } from "@/components/shared/CartaoDaPessoa";
import { CartoesNoCelular, TabelaNoDesktop } from "@/components/shared/ListaResponsiva";
import { Selo } from "@/components/ui/Selo";
import { ehDeDigitar, type Teste } from "@/lib/academia/regras";
import { formatarPrecisao, numeroEmTexto } from "@/lib/academia/ranking";
import type { LinhaDaTela } from "@/lib/academia/tipos";
import { BotaoDeParabens, type ParabensDaLinha } from "./BotaoDeParabens";

// O ranking na tela (10/11/2026, pedido do Kauan): o topo e a linha de quem
// olha, quando ela está abaixo — nunca o fim da lista. Duas formas: a lista
// curta (o lado do Início, e o celular) e a tabela da página do ranking.

const numero = (teste: Teste, l: LinhaDaTela) => numeroEmTexto(teste, l);

/** O que a posição e o nome precisam — também a linha da média (melhoria-823). */
type Pessoa = Pick<LinhaDaTela, "posicao" | "nome" | "fotoUrl" | "eu"> & { userId?: string };

export function Posicao({ l }: { l: Pessoa }) {
  return (
    <span className={`inline-flex size-7 flex-shrink-0 items-center justify-center rounded-full text-helper font-semibold tabular-nums ${l.posicao <= 3 ? "bg-brand-subtle text-brand" : "bg-surface-2 text-fg-secondary"}`}>
      {l.posicao}º
    </span>
  );
}

export function Nome({ l }: { l: Pessoa }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {/* A foto e o nome abrem o cartão de perfil (FUN-1193). */}
      <CartaoDaPessoa usuarioId={l.userId} nome={l.nome}>
        <AvatarImage src={l.fotoUrl} name={l.nome} size={24} fontSize={10} />
        <span className={`truncate ${l.eu ? "font-semibold text-fg" : "text-fg"}`}>{l.nome}</span>
      </CartaoDaPessoa>
      {l.eu && <Selo tom="marca">Você</Selo>}
    </span>
  );
}

type PropsDaLista = {
  teste: Teste;
  topo: LinhaDaTela[];
  eu: LinhaDaTela | null;
  rotulo: string;
  /** O "Parabéns" nas linhas dos colegas (Fase 2); sem ele, nenhum botão. */
  parabens?: ParabensDaLinha;
};

/** A lista curta: posição, nome, número e precisão. */
export function ListaDoRanking({ teste, topo, eu, rotulo, parabens }: PropsDaLista) {
  const linha = (l: LinhaDaTela) => (
    <li key={l.userId} className={`flex items-center gap-2.5 rounded-md px-2 py-1.5 ${l.eu ? "bg-brand-subtle" : ""}`} aria-current={l.eu ? "true" : undefined}>
      <Posicao l={l} />
      <span className="min-w-0 flex-1 text-ui">
        <Nome l={l} />
        {l.setor && <span className="block truncate pl-8 text-helper text-fg-muted">{l.setor}</span>}
      </span>
      <span className="text-right text-ui tabular-nums">
        <span className="block font-semibold text-fg">{numero(teste, l)}</span>
        <span className="block text-helper text-fg-muted">{formatarPrecisao(l.precisao)}%</span>
      </span>
      {parabens && !l.eu && <BotaoDeParabens paraUserId={l.userId} nome={l.nome} parabens={parabens} />}
    </li>
  );
  return (
    <ol className="flex flex-col gap-0.5" aria-label={rotulo}>
      {topo.map(linha)}
      {eu && (
        <>
          <li aria-hidden className="px-2 text-center text-helper text-fg-muted">⋯</li>
          {linha(eu)}
        </>
      )}
    </ol>
  );
}

/**
 * A tabela da página do ranking (computador) e a lista no celular. Desde o 7A
 * (MEL-970, 02/12/2026) a página passa o topo a partir do 4º — o 1º, o 2º e o
 * 3º estão nos cartões do pódio — e a coluna Nível saiu (a tabela divide a
 * largura com a coluna "Eu"); os números ficam centrados.
 */
export function TabelaDoRanking({ teste, topo, eu, rotulo, parabens }: PropsDaLista) {
  const linhas = eu ? [...topo, eu] : topo;
  return (
    <>
      <TabelaNoDesktop padrao>
        <table className="w-full min-w-[560px]" aria-label={rotulo}>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="py-2 pr-3 w-20 text-center">Posição</th>
              <th scope="col" className="py-2 pr-3">Pessoa</th>
              <th scope="col" className="py-2 pr-3">Setor</th>
              <th scope="col" className="py-2 pr-3 text-center">{ehDeDigitar(teste) ? "PPM" : "Acertos"}</th>
              <th scope="col" className="py-2 pr-3 text-center">Precisão</th>
              {parabens?.podeMandar && <th scope="col" className="py-2 pr-1 w-28"><span className="sr-only">Parabéns</span></th>}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr
                key={l.userId}
                className={`border-b border-border-soft ${l.eu ? "bg-brand-subtle" : ""} ${eu && i === topo.length ? "border-t-2 border-t-border-strong" : ""}`}
                aria-current={l.eu ? "true" : undefined}
              >
                <td className="py-2.5 pr-3 text-center"><Posicao l={l} /></td>
                <td className="py-2.5 pr-3 text-ui"><Nome l={l} /></td>
                <td className="py-2.5 pr-3 text-ui text-fg-secondary">{l.setor ?? "—"}</td>
                <td className="py-2.5 pr-3 text-center text-ui font-semibold tabular-nums">{numero(teste, l)}</td>
                <td className="py-2.5 pr-3 text-center text-ui tabular-nums">{formatarPrecisao(l.precisao)}%</td>
                {parabens?.podeMandar && (
                  <td className="py-1.5 pr-1 text-right">{!l.eu && <BotaoDeParabens paraUserId={l.userId} nome={l.nome} parabens={parabens} />}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>
      <CartoesNoCelular>
        <div className="rounded-lg border border-border bg-surface p-2">
          <ListaDoRanking teste={teste} topo={topo} eu={eu} rotulo={rotulo} parabens={parabens} />
        </div>
      </CartoesNoCelular>
    </>
  );
}
