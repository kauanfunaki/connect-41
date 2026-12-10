import type { ReactNode } from "react";

export type ParRotuloValor = {
  rotulo: string;
  /** `null`, `undefined` e `false` tiram o par da lista (o dado que o registro não tem). */
  valor: ReactNode;
  /** Na `grade`, o par ocupa a linha inteira (as pastas, uma lista de selos). */
  largo?: boolean;
};

/**
 * Os dados de um registro em pares rótulo/valor (10/12/2026, MEL-1322), numa
 * `<dl>` só, em duas disposições que as telas já usavam à mão:
 *
 * - `lado` (padrão): o rótulo em caixa alta (`c41-rotulo`) à esquerda e o
 *   valor à direita, uma linha por par — o detalhe da Auditoria, os dados do
 *   item do Estoque, "O que entrou" numa cópia do Backup.
 * - `grade`: o rótulo pequeno em cima do valor, em 1, 2 ou 3 colunas conforme a
 *   largura — a configuração do serviço de backup, a ficha de um cadastro.
 *
 * O valor longo quebra dentro da coluna (`break-words`), sem passar da borda.
 * Receita "Detalhe ou configuração em seções" em docs/DESIGN-SYSTEM-RECEITAS.md.
 */
export function ParesRotuloValor({
  pares,
  disposicao = "lado",
  className = "",
}: {
  pares: readonly ParRotuloValor[];
  disposicao?: "lado" | "grade";
  className?: string;
}) {
  const visiveis = pares.filter((p) => p.valor !== null && p.valor !== undefined && p.valor !== false);
  if (disposicao === "grade") {
    return (
      <dl className={`grid grid-cols-1 gap-x-6 gap-y-3 text-ui sm:grid-cols-2 xl:grid-cols-3 ${className}`.trim()}>
        {visiveis.map((p) => (
          <div key={p.rotulo} className={p.largo ? "min-w-0 sm:col-span-2 xl:col-span-3" : "min-w-0"}>
            <dt className="text-helper text-fg-muted">{p.rotulo}</dt>
            <dd className="mt-0.5 break-words text-fg">{p.valor}</dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <dl className={`grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-ui ${className}`.trim()}>
      {visiveis.map((p) => (
        <div key={p.rotulo} className="contents">
          <dt className="c41-rotulo pt-0.5">{p.rotulo}</dt>
          <dd className="min-w-0 break-words text-fg">{p.valor}</dd>
        </div>
      ))}
    </dl>
  );
}
