type Props = {
  /** A frase do vazio, com ponto final: "Nenhuma reunião marcada." */
  children: React.ReactNode;
  /** Ícone pequeno do lucide (`<CalendarX />`), antes da frase. Decorativo: vai com `aria-hidden`. */
  icone?: React.ReactNode;
  /**
   * Um caminho curto para começar, ao lado da frase: `Button` `size="xs"`
   * secundário ou `variant="linkMuted"`. Nunca o botão principal da tela.
   */
  acao?: React.ReactNode;
  /** Centraliza a frase: o vazio de uma área larga (a conversa, uma coluna), não o de um painel com título. */
  centro?: boolean;
  /**
   * `role="status"`: só quando o vazio nasce de uma busca ou de um filtro que a
   * pessoa muda na hora, para o leitor de tela anunciar que nada sobrou. O vazio
   * que vem com a página é texto comum.
   */
  anunciar?: boolean;
  /** Alinhamento com as linhas do painel (`px-4`) ou uma borda; o respiro de cima e de baixo é da peça. */
  className?: string;
};

/**
 * O vazio de um painel ou de uma seção dentro de uma tela (06/12/2026, decisão
 * D3 do Kauan, MEL-1083): ícone pequeno opcional e uma frase em `text-helper`,
 * `text-fg-muted`, com o mesmo respiro em todo painel. Sem título, sem círculo,
 * sem botão grande — o vazio da lista inteira continua o `EmptyState` no
 * `Card` (docs/DESIGN-SYSTEM-VAZIO.md). Antes eram parágrafos soltos em quatro
 * tamanhos e espaços diferentes.
 */
export function VazioDeSecao({ children, icone, acao, centro = false, anunciar = false, className = "" }: Props) {
  const classes = ["c41-vazio-de-secao flex flex-wrap items-center gap-x-3 gap-y-2 py-3", centro ? "justify-center text-center" : "", className]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={classes}>
      <p role={anunciar ? "status" : undefined} className="flex min-w-0 items-start gap-2 text-helper text-fg-muted">
        {icone && (
          <span aria-hidden className="mt-0.5 inline-flex shrink-0 [&>svg]:size-3.5">
            {icone}
          </span>
        )}
        <span className="min-w-0">{children}</span>
      </p>
      {acao}
    </div>
  );
}
