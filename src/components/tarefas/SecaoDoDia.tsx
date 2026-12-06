"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { ChevronDown } from "lucide-react";

type Props = {
  /** A chave da lembrança no navegador — "agora", "andamento", "reunioes"… */
  chave: string;
  titulo: React.ReactNode;
  /** O ícone antes do título, no tamanho do cabeçalho. */
  icone?: React.ReactNode;
  /** O que fica à direita do título: a contagem. */
  resumo?: React.ReactNode;
  /**
   * Recolhe só quando há o que esconder. "Pede você agora" nunca recolhe, e
   * bloco vazio também não: a frase do vazio já é curta.
   */
  recolhivel: boolean;
  /** O id da seção, para um link rolar até ela (a lista da célula do Meu time). */
  id?: string;
  children: React.ReactNode;
};

const PREFIXO = "connect:meu-dia:aberto:";

/**
 * Um bloco do Meu dia (02/12/2026, melhoria-942, pedido do Kauan): os blocos
 * com itens recolhem, começam fechados com a contagem na linha (a regra de
 * 08/10/2026) e o navegador lembra quem a pessoa deixou aberto. "Pede você
 * agora" fica sempre aberto — é o motivo de abrir a tela.
 */
function lerLembranca(chave: string): string | null {
  try {
    return localStorage.getItem(PREFIXO + chave);
  } catch {
    // Navegador sem armazenamento: fica fechado.
    return null;
  }
}

function aoMudarOArmazenamento(avisar: () => void) {
  window.addEventListener("storage", avisar);
  return () => window.removeEventListener("storage", avisar);
}

export function SecaoDoDia({ chave, titulo, icone, resumo, recolhivel, id, children }: Props) {
  // A lembrança só existe no navegador: o servidor desenha fechado (null), e a
  // hidratação abre o que a pessoa deixou aberto da última vez.
  const lembrado = useSyncExternalStore(aoMudarOArmazenamento, () => lerLembranca(chave), () => null);
  const [escolha, setEscolha] = useState<boolean | null>(null);
  const aberto = !recolhivel || (escolha ?? lembrado === "1");
  const idDoConteudo = useId();

  function alternar() {
    const proximo = !aberto;
    setEscolha(proximo);
    try {
      localStorage.setItem(PREFIXO + chave, proximo ? "1" : "0");
    } catch {
      // Sem armazenamento, vale só nesta visita.
    }
  }

  const cabecalho = (
    <>
      <span className="flex min-w-0 items-center gap-2 text-card-title font-semibold text-fg [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-fg-muted">
        {icone}
        <span className="truncate">{titulo}</span>
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-2">
        {resumo}
        {recolhivel && (
          <ChevronDown
            size={16}
            aria-hidden
            className={`text-fg-muted transition-transform motion-reduce:transition-none ${aberto ? "rotate-180" : ""}`}
          />
        )}
      </span>
    </>
  );

  return (
    <section id={id} className="scroll-mt-20 overflow-hidden rounded-lg border border-border bg-surface shadow-[var(--c41-shadow-xs)]">
      <h2 className="m-0">
        {recolhivel ? (
          <button
            type="button"
            onClick={alternar}
            aria-expanded={aberto}
            aria-controls={idDoConteudo}
            className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-hover focus-visible:bg-surface-hover ${
              aberto ? "border-b border-border" : ""
            }`}
          >
            {cabecalho}
          </button>
        ) : (
          <span className="flex w-full items-center gap-3 border-b border-border px-4 py-3">{cabecalho}</span>
        )}
      </h2>
      <div id={idDoConteudo} hidden={!aberto}>
        {children}
      </div>
    </section>
  );
}
