import { CalendarRange, Columns3, History, List, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { ROTA_TECH_INTERNO } from "@/lib/tech-interno/regras";
import { ConectarIA } from "@/components/tech-interno/ConectarIA";

// Lista, Kanban e Histórico nas abas do app, como no Ops Center (05/11/2026).
// Antes Lista e Kanban ficavam num seletor e o Histórico num botão do topo.
// Entregas foi a quarta visão de 16/11/2026 (melhoria-706) a 02/12/2026: saiu
// (melhoria-956, decisão 11) — o período virou o filtro "Concluído em" da
// lista, o PR virou coluna e os números por pessoa foram para o Resumo.
export type VisaoTech = "lista" | "kanban" | "historico";

/** As visões que têm endereço próprio, sem os filtros da lista (o Histórico). */
export function enderecoDaVisao(visao: string): string | null {
  return visao === "historico" ? `${ROTA_TECH_INTERNO}/${visao}` : null;
}

export function VisoesDoControle({ ativa, href }: { ativa: VisaoTech; href: (visao: VisaoTech) => string }) {
  return (
    <AbasDeLink
      aria-label="Visão do Controle interno"
      ativa={ativa}
      abas={[
        { chave: "lista", rotulo: "Lista", icone: <List />, href: href("lista") },
        { chave: "kanban", rotulo: "Kanban", icone: <Columns3 />, href: href("kanban") },
        { chave: "historico", rotulo: "Histórico", icone: <History />, href: href("historico") },
      ]}
    />
  );
}

// "Resumo" (06/11/2026): o que foi concluído, está em andamento e está
// planejado no período. Para todos que veem o Controle interno; "Novo item",
// só para quem edita. `antes` é o atalho de uma visão (a Produtividade, nas
// Entregas): entra na frente, para Resumo e Novo item não mudarem de lugar.
// "Conectar IA" (02/12/2026, melhoria-957): os tokens de acesso, que eram do
// Meu perfil. Para todos que veem o Controle interno — a régua de criar token.
export function AcoesDoControle({ podeEditar, novoHref, antes }: { podeEditar: boolean; novoHref: string; antes?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap gap-2">
      {antes}
      <ConectarIA />
      <Button href="/controle-interno/resumo" variant="secondary">
        <CalendarRange size={14} aria-hidden />
        Resumo
      </Button>
      {podeEditar && (
        <Button href={novoHref}>
          <Plus size={14} aria-hidden />
          Novo item
        </Button>
      )}
    </div>
  );
}
