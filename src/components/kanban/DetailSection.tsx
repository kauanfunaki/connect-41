"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Plus } from "lucide-react";
import { Accordion } from "@/components/ui/Accordion";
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
   * "solta": sem a caixa branca — o título em texto com a setinha ⌄ ao lado e o
   * conteúdo logo embaixo. É a seção Campos (06/12/2026, MEL-1135, alternativa
   * A): ela se distingue das outras justamente por não ter moldura. Substituiu
   * a faixa azul-clara do MEL-1049 (04/12). As outras seções seguem com a
   * moldura de sempre.
   */
  variante?: "padrao" | "solta";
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

  if (variante === "solta") {
    // Sem moldura (06/12/2026, MEL-1135): o `Accordion` puro, com a seta ⌄
    // logo depois do título, e não o `BlocoRecolhivel`, que é a caixa. Fechada,
    // o resumo segue na linha.
    return (
      <div ref={caixaRef} id={id} className="scroll-mt-4">
        <Accordion
          aberto={aberto}
          onAbertoChange={mudar}
          chevron="fim"
          // `w-fit`: a seta encosta no título, e não na ponta direita da linha.
          classeDoCabecalho="w-fit max-w-full gap-1.5! py-1 text-label leading-5"
          classeDoConteudo="pt-1"
          titulo={
            <span className="flex min-w-0 items-baseline gap-2">
              <span className="font-semibold text-fg">{title}</span>
              {!aberto && summary != null && <span className="min-w-0 truncate text-ui font-normal text-fg-muted">{summary}</span>}
            </span>
          }
        >
          <div data-conteudo-da-secao>{children}</div>
        </Accordion>
      </div>
    );
  }

  return (
    <div ref={caixaRef} id={id} className="scroll-mt-4">
      <BlocoRecolhivel
        titulo={title}
        resumo={adicionarNaLinha ? undefined : summary}
        aberto={aberto}
        onAbertoChange={mudar}
        classeDoConteudo="px-4 pb-4"
        className="bg-surface"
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
