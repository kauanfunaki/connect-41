"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Plus } from "lucide-react";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Button } from "@/components/ui/Button";
import { abertaAoAbrir, gravarSecao, lerSecao, type SecaoDaTarefa } from "@/lib/kanban/secoesDaTarefa";

/** O "+ Adicionar" da linha abre a seção por este evento. */
export const EVENTO_ABRIR_SECAO = "connect41:detalhe-abrir-secao";

export function abrirSecaoDoDetalhe(id: string) {
  window.dispatchEvent(new CustomEvent<string>(EVENTO_ABRIR_SECAO, { detail: id }));
}

function armazenamento(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function aoMudarOArmazenamento(avisar: () => void) {
  window.addEventListener("storage", avisar);
  return () => window.removeEventListener("storage", avisar);
}

type Props = {
  /** A tarefa: o navegador lembra o aberto/fechado de cada uma. */
  itemId: string;
  /** Qual seção — vira o id no HTML (`secao-…`) e a chave da lembrança. */
  secao: SecaoDaTarefa;
  title: string;
  /** Resumo curto à direita do título — ex.: "3", "0/7". */
  summary?: React.ReactNode;
  /** Com conteúdo, abre aberta; vazia, abre fechada (decisão do Kauan, 02/12/2026). */
  temConteudo: boolean;
  /** Vazia e fechada, o "+ Adicionar" na linha — só para quem pode adicionar. */
  podeAdicionar?: boolean;
  /**
   * "cabecalho": a faixa azul-clara logo abaixo do título, com cor própria — a
   * seção Campos (04/12/2026, MEL-1049, alternativa A). As outras seções
   * seguem com a moldura de sempre.
   */
  variante?: "padrao" | "cabecalho";
  children: React.ReactNode;
};

// Seção recolhível do detalhe da tarefa: Campos, Descrição, Subatividades,
// Atividades relacionadas, Checklist, Anexos e Horas apontadas.
//
// 02/12/2026 (melhoria-988, CHA-23 do Societário): a seção com conteúdo abre
// aberta, como no Trello, que mostra a tarefa inteira de uma vez; a vazia abre
// fechada com o "+ Adicionar" na linha, que abre a seção e põe o foco no campo.
// O navegador lembra, por tarefa, o que a pessoa recolheu ou abriu. Até aqui
// todas começavam fechadas (15/10/2026), com os atalhos "+ Checklist"… embaixo
// da descrição para abrir as vazias — eles saíram: o "+ Adicionar" mora na
// linha da própria seção.
export function DetailSection({ itemId, secao, title, summary, temConteudo, podeAdicionar = false, variante = "padrao", children }: Props) {
  const id = `secao-${secao}`;
  // A lembrança só existe no navegador: o servidor desenha pelo conteúdo, e a
  // hidratação acerta o que a pessoa deixou diferente da última vez.
  const lembrada = useSyncExternalStore(aoMudarOArmazenamento, () => lerSecao(armazenamento(), itemId, secao), () => null);
  const [escolha, setEscolha] = useState<boolean | null>(null);
  const aberto = escolha ?? abertaAoAbrir(temConteudo, lembrada);
  const caixaRef = useRef<HTMLDivElement>(null);

  function mudar(proximo: boolean) {
    setEscolha(proximo);
    gravarSecao(armazenamento(), itemId, secao, proximo);
  }

  useEffect(() => {
    function abrir(e: Event) {
      if ((e as CustomEvent<string>).detail !== id) return;
      setEscolha(true);
      gravarSecao(armazenamento(), itemId, secao, true);
      // Dois quadros: o primeiro monta o conteúdo, o segundo já o tem no lugar.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const caixa = caixaRef.current;
          if (!caixa) return;
          caixa.scrollIntoView({ block: "nearest", behavior: "smooth" });
          const campo = caixa.querySelector<HTMLElement>("[data-conteudo-da-secao] input:not([type=hidden]), [data-conteudo-da-secao] textarea");
          (campo ?? caixa.querySelector<HTMLElement>("[data-conteudo-da-secao] button"))?.focus({ preventScroll: true });
        }),
      );
    }
    window.addEventListener(EVENTO_ABRIR_SECAO, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_SECAO, abrir);
  }, [id, itemId, secao]);

  const adicionarNaLinha = podeAdicionar && !temConteudo && !aberto;

  return (
    <div ref={caixaRef} id={id} className="scroll-mt-4">
      <BlocoRecolhivel
        titulo={title}
        // A faixa aberta já mostra os campos: o resumo fica só para a fechada.
        resumo={adicionarNaLinha || (variante === "cabecalho" && aberto) ? undefined : summary}
        aberto={aberto}
        onAbertoChange={mudar}
        classeDoConteudo={variante === "cabecalho" ? "px-4 pb-4 pt-1" : "px-4 pb-4"}
        className={variante === "cabecalho" ? "bg-brand-subtle border-brand/25!" : "bg-surface"}
        espacoDaAcao="pr-32"
        acao={
          adicionarNaLinha ? (
            <Button type="button" variant="ghost" size="xs" onClick={() => abrirSecaoDoDetalhe(id)} aria-label={`Adicionar em ${title}`}>
              <Plus size={12} aria-hidden /> Adicionar
            </Button>
          ) : undefined
        }
      >
        <div data-conteudo-da-secao>{children}</div>
      </BlocoRecolhivel>
    </div>
  );
}
