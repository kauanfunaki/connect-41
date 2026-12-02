import type { UserRole } from "@/generated/prisma/enums";
import { SectorChip } from "@/components/ui/SectorChip";
import { TODOS_OS_SETORES, veTodosOsSetores } from "@/lib/auth/todosOsSetores";

export type SetorDaPessoa = { code: string; label: string; color: string };

/**
 * Os setores de uma pessoa, em chips (02/12/2026, melhoria-974): quem vê o
 * escritório inteiro (`veTodosOsSetores`) ganha um chip só, "Todos os
 * setores", em vez da lista do cadastro. Os outros, um `SectorChip` por setor;
 * com `max`, os que passam viram "+N", com os nomes na dica.
 *
 * Um desenho para Sua conta, Usuários, aba Acesso da pessoa e Permissões —
 * antes cada tela tinha o seu (chip, Badge, Selo, texto por vírgula).
 */
export function SetoresDaPessoa({
  role,
  setores,
  max,
  vazio = <span className="text-fg-muted">—</span>,
  className = "",
  semCaixa = false,
}: {
  role: UserRole;
  setores: SetorDaPessoa[];
  /** Quantos chips à vista; o resto vira "+N". Sem ele, todos. */
  max?: number;
  /** O que aparece sem nenhum setor. */
  vazio?: React.ReactNode;
  className?: string;
  /** Os chips soltos, sem a caixa flex: para dentro de uma fileira que já tem a sua. */
  semCaixa?: boolean;
}) {
  const caixa = (conteudo: React.ReactNode) =>
    semCaixa ? <>{conteudo}</> : <span className={`inline-flex flex-wrap items-center gap-1 ${className}`.trim()}>{conteudo}</span>;
  if (veTodosOsSetores(role)) return caixa(<SectorChip label={TODOS_OS_SETORES} color="var(--c41-brand)" />);
  if (setores.length === 0) return <>{vazio}</>;
  const aVista = max === undefined ? setores : setores.slice(0, max);
  const resto = setores.slice(aVista.length);
  const nomesDoResto = resto.map((s) => s.label).join(", ");
  return caixa(
    <>
      {aVista.map((s) => (
        <SectorChip key={s.code} label={s.label} color={s.color} />
      ))}
      {resto.length > 0 && (
        // A dica do app (`data-dica`), focável para o teclado e o toque
        // alcançarem — era um `title`, que só o mouse via.
        <button
          type="button"
          data-dica={nomesDoResto}
          aria-label={`Mais ${resto.length}: ${nomesDoResto}`}
          className="inline-flex items-center rounded-full border border-border bg-surface-hover px-2.5 py-1 text-fs-2 font-medium text-fg-muted cursor-help focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
        >
          +{resto.length}
        </button>
      )}
    </>,
  );
}
