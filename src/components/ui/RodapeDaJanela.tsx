import type { ReactNode } from "react";

/**
 * O respiro entre o último campo e o rodapé: 24px, o das telas gerais. Dentro
 * de um formulário com `gap` ou `space-y`, o espaço dele já conta, e a margem
 * completa. Sem isto, a janela cujo formulário não tinha `gap` ficava com os
 * botões a 8px do último campo (a varredura de 17/12/2026, MEL-1404, achou
 * quase todas as do DP assim).
 */
export const RESPIRO_DO_RODAPE = "mt-6 [.gap-3>&]:mt-3 [.gap-4>&]:mt-2 [.gap-5>&]:mt-1 [.space-y-3>&]:mt-3 [.space-y-4>&]:mt-2 [.space-y-5>&]:mt-1";

/**
 * O rodapé da janela que não é um formulário simples (17/12/2026, MEL-1404): o
 * "Fechar" do resultado, o "Cancelar · Conferir" da importação, dois botões que
 * mudam com a etapa. A mesma linha de cima, o mesmo respiro e os botões à
 * direita do `FormFooter`, que continua sendo o rodapé de quem só cancela e
 * envia. Havia 60 montados à mão, uns com a linha e outros sem.
 */
export function RodapeDaJanela({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4 ${RESPIRO_DO_RODAPE} ${className}`.trim()}>{children}</div>;
}
