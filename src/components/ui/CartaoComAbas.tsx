import { AbasDeLink, type AbaDeLink } from "@/components/ui/AbasDeLink";
import { Card } from "@/components/ui/Card";

/**
 * O seletor da lista preso à lista (06/12/2026, MEL-1143, escolha A do Kauan
 * no ponto 10 dos Ajustes Connect): as `AbasDeLink` no topo de um cartão, e o
 * que elas trocam embaixo, dentro do mesmo cartão.
 *
 * Nasceu na Academia: "Ranking do mês / Evolução / Por setor" e "Todos /
 * Conquistas / Metas batidas / Recordes" eram `SegmentedControl` soltos logo
 * abaixo das abas da página, e se liam como mais um filtro ou como uma segunda
 * fileira de abas de página. Dentro do cartão, fica claro que trocam só o que
 * está nele, e o topo da tela fica com o botão Filtros.
 *
 * Regra em docs/DESIGN-SYSTEM-ABAS-E-FILTROS.md ("Seletor da lista é aba no
 * topo do cartão"). O que vai dentro não leva outro `Card` em volta: o vazio
 * é o `EmptyState` direto, porque o cartão já é a moldura da lista.
 */
export function CartaoComAbas({
  abas,
  ativa,
  "aria-label": rotulo,
  className = "",
  children,
}: {
  abas: AbaDeLink[];
  ativa: string;
  /** O que as abas escolhem, para o leitor de tela ("O que ver no ranking"). */
  "aria-label": string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <Card as="section" aria-label={rotulo} className={`min-w-0 px-4 pb-4 ${className}`.trim()}>
      <AbasDeLink abas={abas} ativa={ativa} aria-label={rotulo} className="mb-4" />
      {children}
    </Card>
  );
}
