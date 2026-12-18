"use client";

import { ArrowDown, ArrowUp, ArrowUpDown, Check } from "lucide-react";
import { LinkSemRecarregar } from "@/components/shared/NavegacaoSemRecarregar";
import { Button } from "@/components/ui/Button";
import { ItemDoMenu, Popover } from "@/components/ui/Popover";

type Acao = { href: string; aoClicar?: never } | { aoClicar: () => void; href?: never };

/**
 * O cabeçalho que ordena a lista pela coluna, como no Explorador do Windows
 * (17/12/2026, MEL-1418): um clique ordena, outro inverte.
 *
 * Desde 18/12/2026 (MEL-1476, decisão C1) a ordem se vê sem passar o mouse: na
 * coluna da ordem, o rótulo forte e a seta do sentido sempre à vista; nas
 * outras, o ⇅ fraco diz que dá para clicar. Duas formas:
 * - `href`: a ordem mora na URL, e o servidor devolve a lista pronta, com a
 *   página certa (a lista de empresas, a pasta);
 * - `aoClicar`: a lista já chegou inteira e ordena no navegador (o resultado
 *   de uma busca), sem ir ao servidor de novo.
 */
export function CabecalhoQueOrdena({
  rotulo,
  sentido,
  className = "",
  ...acao
}: {
  rotulo: string;
  /** O sentido atual, quando a lista está por esta coluna. */
  sentido: "asc" | "desc" | null;
  className?: string;
} & Acao) {
  const Seta = sentido === "desc" ? ArrowDown : sentido === "asc" ? ArrowUp : ArrowUpDown;
  const dica = sentido ? `Por ${rotulo.toLowerCase()}, ${sentido === "asc" ? "crescente" : "decrescente"}. Clique para inverter.` : `Ordenar por ${rotulo.toLowerCase()}`;
  const conteudo = (
    <>
      <span className={sentido ? "font-semibold text-fg" : undefined}>{rotulo}</span>
      <Seta
        size={12}
        aria-hidden
        className={sentido ? "shrink-0 text-fg" : "shrink-0 opacity-40 transition-opacity group-hover/ordem:opacity-80 group-focus-visible/ordem:opacity-80"}
      />
    </>
  );
  const cls = "group/ordem inline-flex items-center gap-1 rounded-sm hover:text-fg";
  return (
    <th className={className} aria-sort={sentido ? (sentido === "asc" ? "ascending" : "descending") : "none"}>
      {acao.href !== undefined ? (
        <LinkSemRecarregar href={acao.href} className={cls} data-dica={dica}>
          {conteudo}
        </LinkSemRecarregar>
      ) : (
        <button type="button" onClick={acao.aoClicar} className={cls} data-dica={dica}>
          {conteudo}
        </button>
      )}
    </th>
  );
}

export type OpcaoDeOrdem = { chave: string; rotulo: string; sentido: "asc" | "desc" | null } & Acao;

/**
 * A ordem no celular (18/12/2026, MEL-1476, C1): lá a lista vira cartões, sem
 * cabeçalho para clicar. O botão diz a ordem de agora e abre as colunas; a
 * escolhida, de novo, inverte. `deSempre` volta à ordem de sempre da tela.
 */
export function BotaoDeOrdenar({ opcoes, deSempre, className = "" }: { opcoes: OpcaoDeOrdem[]; deSempre?: Acao; className?: string }) {
  const ativa = opcoes.find((o) => o.sentido !== null);
  const vazio = <span className="inline-block w-3.5" />;
  return (
    <span className={className}>
      <Popover
        aria-label="Ordenar a lista"
        width={240}
        trigger={({ toggle, open }) => (
          <Button type="button" variant="secondary" size="sm" onClick={toggle} aria-expanded={open}>
            <ArrowUpDown size={14} aria-hidden />
            {ativa ? `${ativa.rotulo} ${ativa.sentido === "asc" ? "↑" : "↓"}` : "Ordenar"}
          </Button>
        )}
      >
        {({ close }) => (
          <div className="flex flex-col">
            {opcoes.map((o) => (
              <ItemDoMenu
                key={o.chave}
                icone={o.sentido ? <Check size={14} /> : vazio}
                href={o.href}
                onClick={() => {
                  o.aoClicar?.();
                  close();
                }}
              >
                <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                  {o.rotulo}
                  {o.sentido && <span className="text-fg-muted">{o.sentido === "asc" ? "crescente" : "decrescente"}</span>}
                </span>
              </ItemDoMenu>
            ))}
            {deSempre && (
              <ItemDoMenu
                icone={vazio}
                href={deSempre.href}
                onClick={() => {
                  deSempre.aoClicar?.();
                  close();
                }}
              >
                Ordem de sempre
              </ItemDoMenu>
            )}
          </div>
        )}
      </Popover>
    </span>
  );
}
