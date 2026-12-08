"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { Popover } from "@/components/ui/Popover";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { ConteudoDoCartaoDePerfil } from "@/components/shared/ConteudoDoCartaoDePerfil";
import type { CartaoDePerfil } from "@/lib/perfil/cartao";

export type ResultadoDoCartaoNaTela = { cartao: CartaoDePerfil } | { erro: string };
export type LerCartao = (usuarioId: string) => Promise<ResultadoDoCartaoNaTela>;

/**
 * Quem busca o cartão. Só o casco do app interno (`ProvedorDoCartaoDePerfil`)
 * dá um: no portal do cliente, nas páginas públicas e nos testes não há
 * provedor, e o nome e a foto ficam como texto e imagem, sem cartão.
 */
export const ContextoDoCartaoDePerfil = createContext<LerCartao | null>(null);

/** Largura do cartão no desktop (no celular, a largura da tela menos a margem). */
const LARGURA = 288;

/**
 * O nome ou a foto de um colega que abre o cartão de perfil (08/12/2026,
 * FUN-1193, desenho A do estudo `perfil-entre-usuarios`). Embrulha o que já
 * estava na tela (o `AvatarImage`, o nome, os dois juntos) num botão sem
 * caixa; o cartão abre no `Popover` (o painel do `FilterButton`), e Esc ou
 * clique fora fecham.
 *
 * Sem `usuarioId`, ou fora do app interno, devolve o conteúdo como estava.
 * O clique não chega à linha em volta (a linha da tabela que abre a ficha, o
 * cartão do chamado que é um link): o cartão abre e a página fica.
 */
export function CartaoDaPessoa({
  usuarioId,
  nome,
  children,
  repete = false,
  className = "",
}: {
  usuarioId: string | null | undefined;
  /** Para o nome acessível do botão e do cartão. */
  nome: string;
  children: React.ReactNode;
  /**
   * A foto ao lado do nome que já abre o mesmo cartão: a foto também abre com
   * o mouse e o toque, mas fica fora do Tab e do leitor de tela — um ponto de
   * parada por pessoa.
   */
  repete?: boolean;
  className?: string;
}) {
  const ler = useContext(ContextoDoCartaoDePerfil);
  if (!ler || !usuarioId) return <>{children}</>;
  return (
    <Popover
      width={LARGURA}
      aria-label={`Cartão de ${nome}`}
      trigger={({ open, toggle }) => (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          tabIndex={repete ? -1 : undefined}
          aria-hidden={repete || undefined}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggle();
          }}
          className={`inline-flex min-w-0 max-w-full items-center ${/\bgap-/.test(className) ? "" : "gap-2"} rounded-md text-left text-inherit hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand cursor-pointer ${className}`.trim()}
        >
          {!repete && <span className="sr-only">Abrir o cartão de </span>}
          {children}
        </button>
      )}
    >
      {/* O clique dentro do cartão também não sobe para a linha (o evento do
          React atravessa o portal até os ancestrais). */}
      <div onClick={(e) => e.stopPropagation()} role="presentation">
        <CarregarCartao usuarioId={usuarioId} ler={ler} />
      </div>
    </Popover>
  );
}

function CarregarCartao({ usuarioId, ler }: { usuarioId: string; ler: LerCartao }) {
  const [resultado, setResultado] = useState<ResultadoDoCartaoNaTela | null>(null);
  useEffect(() => {
    let vivo = true;
    ler(usuarioId).then(
      (r) => vivo && setResultado(r),
      () => vivo && setResultado({ erro: "Não deu para abrir o cartão desta pessoa." }),
    );
    return () => {
      vivo = false;
    };
    // `ler` vem do provedor, estável; a busca é uma por abertura.
  }, [usuarioId, ler]);

  if (!resultado) return <EsqueletoDoCartao />;
  if ("erro" in resultado) return <VazioDeSecao anunciar>{resultado.erro}</VazioDeSecao>;
  return <ConteudoDoCartaoDePerfil cartao={resultado.cartao} />;
}

/** Enquanto busca: a foto e duas linhas, no lugar em que o cartão vai aparecer. */
export function EsqueletoDoCartao() {
  return (
    <div className="flex items-start gap-3" aria-busy="true" aria-live="polite">
      <span className="sr-only">Carregando o cartão…</span>
      <span aria-hidden className="size-12 flex-shrink-0 animate-pulse rounded-full bg-surface-hover" />
      <span aria-hidden className="flex flex-1 flex-col gap-2 pt-1">
        <span className="h-4 w-2/3 animate-pulse rounded-sm bg-surface-hover" />
        <span className="h-5 w-1/2 animate-pulse rounded-full bg-surface-hover" />
      </span>
    </div>
  );
}
