import { Flag } from "lucide-react";
import { ROTULO_DO_NIVEL, SEM_PRIORIDADE, pedeAtencao, type NivelDePrioridade } from "@/lib/prioridade";

// A prioridade do Connect (04/12/2026, MEL-1067, escolha B): bandeira na cor do
// nível e o nome ao lado. Regra em docs/DESIGN-SYSTEM-PRIORIDADE.md.
//
// - Baixa: bandeira vazada em cinza; Média: vazada no azul da marca. Texto
//   normal nas duas — de propósito, discretas.
// - Alta: bandeira cheia em âmbar; Urgente: cheia em vermelho. O texto vai na
//   cor e em negrito.
// - Não é `Selo`: o selo é a situação da linha (regra 2A, 08/10/2026), e a
//   prioridade ao lado dele, com o mesmo desenho, disputava o olho.
// - Sem depender da cor: o nome vai escrito, e a bandeira cheia × vazada
//   separa quem pede atenção de quem não pede.

const COR_DA_BANDEIRA: Record<NivelDePrioridade, string> = {
  baixa: "text-fg-muted",
  media: "text-brand",
  alta: "text-warning",
  urgente: "text-danger",
};

const COR_DO_TEXTO: Record<NivelDePrioridade, string> = {
  baixa: "text-fg-secondary",
  media: "text-fg-secondary",
  alta: "text-warning-fg",
  urgente: "text-danger",
};

/** Só a bandeira, na cor do nível — para a opção de um seletor ou um lugar apertado. */
export function BandeiraDaPrioridade({ nivel, size = 13 }: { nivel: NivelDePrioridade; size?: number }) {
  return (
    <Flag
      size={size}
      aria-hidden
      fill={pedeAtencao(nivel) ? "currentColor" : "none"}
      className={`shrink-0 ${COR_DA_BANDEIRA[nivel]}`}
    />
  );
}

type Props = {
  /** O nível já convertido (ver `lib/prioridade.ts`); `null` é "Sem prioridade". */
  nivel: NivelDePrioridade | null;
  /**
   * `pequeno` (padrão): tabela, cartão, linha de ficha — 13px. `grande`: o
   * fato em destaque (a faixa de fatos da vaga) — a bandeira cresce e o
   * tamanho do texto vem de quem está em volta. `cartao` (07/12/2026, Notion
   * 07/12, ponto 31): o cartão do Kanban — 12px e peso médio em todo nível,
   * a letra do prazo e das etiquetas ao lado; a cor do nível continua.
   */
  tamanho?: "pequeno" | "grande" | "cartao";
  /**
   * Só a bandeira, com o nome na dica e para o leitor de tela — para lugar
   * apertado (o canto do cartão do quadro). Sem prioridade, nada.
   */
  soIcone?: boolean;
  className?: string;
};

export function Prioridade({ nivel, tamanho = "pequeno", soIcone = false, className = "" }: Props) {
  const grande = tamanho === "grande";
  if (!nivel) {
    if (soIcone) return null;
    return <span className={`${grande ? "" : "text-ui"} text-fg-muted whitespace-nowrap ${className}`.trim()}>{SEM_PRIORIDADE}</span>;
  }
  const rotulo = ROTULO_DO_NIVEL[nivel];
  if (soIcone) {
    return (
      <span
        role="img"
        aria-label={`Prioridade ${rotulo.toLowerCase()}`}
        data-dica={`Prioridade ${rotulo.toLowerCase()}`}
        className={`inline-flex items-center ${className}`.trim()}
      >
        <BandeiraDaPrioridade nivel={nivel} size={grande ? 15 : 13} />
      </span>
    );
  }
  const forte = pedeAtencao(nivel);
  const corDoTexto = forte || !grande ? COR_DO_TEXTO[nivel] : "";
  if (tamanho === "cartao") {
    return (
      <span className={`inline-flex items-center gap-1 whitespace-nowrap text-kanban-meta font-medium ${COR_DO_TEXTO[nivel]} ${className}`.trim()}>
        <BandeiraDaPrioridade nivel={nivel} size={12} />
        <span>{rotulo}</span>
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap ${grande ? "" : "text-ui"} ${
        forte ? "font-semibold" : grande ? "" : "font-medium"
      } ${corDoTexto} ${className}`.replace(/\s+/g, " ").trim()}
    >
      <BandeiraDaPrioridade nivel={nivel} size={grande ? 15 : 13} />
      <span>{rotulo}</span>
    </span>
  );
}
