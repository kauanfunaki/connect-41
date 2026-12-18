import type { ReactNode } from "react";

export type ParRotuloValor = {
  rotulo: string;
  /**
   * `null`, `undefined` e `false` tiram o par da lista (o dado que o registro
   * não tem). Com `vazio` na lista, só o `false` tira: `null`, `undefined` e
   * `""` mostram o texto de `vazio`.
   */
  valor: ReactNode;
  /** Na `grade`, o par ocupa a linha inteira (as pastas, uma lista de selos). */
  largo?: boolean;
  /** Número ou código: algarismos de largura igual (`tnum`). */
  mono?: boolean;
  /** O valor vira link para fora (nova aba), na cor da marca. */
  href?: string;
  /** Na `grade`, as classes do par no lugar do `largo` — para ocupar colunas de uma grade própria (`sm:col-span-2`). */
  className?: string;
};

const GRADE_PADRAO = "grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3";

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
 * Desde 18/12/2026 (MEL-1473, lote 3) a `grade` é também o par das fichas
 * (empresa, pessoa, nota), que era o `InfoRow`: `leitura` põe o valor no
 * tamanho de leitura (`text-body`), `vazio` mostra "—" no dado que falta em
 * vez de tirar o par, `colunas` troca a grade padrão pela da ficha (as colunas
 * batendo de um cartão para o outro) e cada par pode ter `mono`, `href` e
 * `className`.
 *
 * O valor longo quebra dentro da coluna (`break-words`), sem passar da borda.
 * Receita "Detalhe ou configuração em seções" em docs/DESIGN-SYSTEM-RECEITAS.md.
 */
export function ParesRotuloValor({
  pares,
  disposicao = "lado",
  className = "",
  vazio,
  leitura = false,
  colunas = GRADE_PADRAO,
}: {
  pares: readonly ParRotuloValor[];
  disposicao?: "lado" | "grade";
  className?: string;
  /** O texto do dado que falta ("—"); sem ele, o par sem valor sai da lista. */
  vazio?: string;
  /** O valor no tamanho de leitura (`text-body`), como nas fichas; sem ele, o nível denso (`text-ui`). */
  leitura?: boolean;
  /** Na `grade`: as colunas e os espaços, no lugar de 1/2/3 colunas (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-4`). */
  colunas?: string;
}) {
  const semValor = (v: ReactNode) => v === null || v === undefined || (vazio !== undefined && v === "");
  const visiveis = pares.filter((p) => p.valor !== false && (vazio !== undefined || !semValor(p.valor)));
  const classeDoValor = (p: ParRotuloValor) => ["min-w-0 break-words text-fg", leitura && "text-body", p.mono && "tnum"].filter(Boolean).join(" ");
  const valor = (p: ParRotuloValor) => {
    if (semValor(p.valor)) return vazio;
    if (p.href) {
      return (
        <a href={p.href} target="_blank" rel="noopener noreferrer" className="text-brand hover:underline">
          {p.valor}
        </a>
      );
    }
    return p.valor;
  };
  if (disposicao === "grade") {
    return (
      <dl className={`grid text-ui ${colunas} ${className}`.trim()}>
        {visiveis.map((p) => (
          <div key={p.rotulo} className={`min-w-0 ${p.className ?? (p.largo ? "sm:col-span-2 xl:col-span-3" : "")}`.trim()}>
            <dt className="text-helper text-fg-muted">{p.rotulo}</dt>
            <dd className={`mt-0.5 ${classeDoValor(p)}`}>{valor(p)}</dd>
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
          <dd className={classeDoValor(p)}>{valor(p)}</dd>
        </div>
      ))}
    </dl>
  );
}
