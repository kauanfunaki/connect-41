type Props = {
  /** Quantos já foram (as subatividades concluídas). */
  valor: number;
  /** De quantos (todas as subatividades). */
  total: number;
  /** O que a barra mede, para o leitor de tela: "Subatividades concluídas". */
  rotulo: string;
  /**
   * "fina" (4px): no pé do cartão do Kanban, onde a barra é um sinal e não o
   * assunto. "padrao" (6px): no topo de uma seção, como as Subatividades do
   * detalhe da tarefa.
   */
  espessura?: "fina" | "padrao";
  /** A frase inteira na dica do Connect: "1 de 2 subatividades concluídas". */
  dica?: string;
  /**
   * O que o leitor de tela ouve no lugar do "1 de 2" (08/12/2026, BUG-1200):
   * quando o todo não é uma contagem — "83% do valor em estoque".
   */
  textoDoValor?: string;
  className?: string;
};

/**
 * Barra de progresso (06/12/2026, MEL-1134, alternativa B do cartão do
 * Kanban): quanto de um todo já foi feito, sem número na tela. Nasceu para as
 * subatividades, que no cartão eram um "1/2" sem rótulo que ninguém lia.
 *
 * A trilha é a cor da borda, e não o `surface-hover`: o cartão do quadro ganha
 * o `surface-hover` no passar do mouse, e a trilha sumia junto. O preenchido é
 * a cor da marca. O texto "1 de 2" vai no `aria-valuetext` e, com `dica`, na
 * dica do app — a barra nunca é a única informação para quem não vê.
 */
export function BarraDeProgresso({ valor, total, rotulo, espessura = "padrao", dica, textoDoValor, className = "" }: Props) {
  const parte = total > 0 ? Math.min(100, Math.max(0, (valor / total) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={rotulo}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={valor}
      aria-valuetext={textoDoValor ?? `${valor} de ${total}`}
      data-dica={dica}
      className={`${espessura === "fina" ? "h-1" : "h-1.5"} overflow-hidden rounded-full bg-border ${className}`.trim()}
    >
      <div className="h-full rounded-full bg-brand transition-[width] motion-reduce:transition-none" style={{ width: `${parte}%` }} />
    </div>
  );
}

/**
 * A barra de algo que anda sem fim conhecido (08/12/2026, BUG-1200): a
 * "barrinha sob o título" do Estoque do cliente enquanto atualiza do Omie. Não
 * há quanto falta — o Omie não diz quantas páginas virão —, então um trecho da
 * marca corre na trilha. Com movimento reduzido, fica parado. O texto ao lado
 * (o tempo contando) é quem informa; a barra só diz "andando".
 */
export function BarraAndando({ rotulo, espessura = "fina", className = "" }: { rotulo: string; espessura?: "fina" | "padrao"; className?: string }) {
  return (
    <div role="progressbar" aria-label={rotulo} aria-busy="true" className={`${espessura === "fina" ? "h-1" : "h-1.5"} overflow-hidden rounded-full bg-border ${className}`.trim()}>
      <div className="c41-barra-andando h-full w-2/5 rounded-full bg-brand" />
    </div>
  );
}
