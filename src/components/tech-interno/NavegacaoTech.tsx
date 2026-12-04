import { CalendarRange, ClipboardList, Columns3, History, List, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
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

// Desde 02/12/2026 (MEL-976, decisão 56) só Itens e Histórico são abas — são
// telas diferentes. Lista e Kanban mostram os mesmos itens, com os mesmos
// filtros, de dois jeitos: viraram a "Visão" na barra da lista
// (`SeletorDaVisaoTech`), no mesmo `?visao=` de antes.
export function VisoesDoControle({ ativa, href }: { ativa: VisaoTech; href: (visao: VisaoTech) => string }) {
  return (
    <AbasDeLink
      aria-label="Telas do Controle interno"
      ativa={ativa === "historico" ? "historico" : "itens"}
      abas={[
        { chave: "itens", rotulo: "Itens", icone: <ClipboardList />, href: href(ativa === "kanban" ? "kanban" : "lista") },
        { chave: "historico", rotulo: "Histórico", icone: <History />, href: href("historico") },
      ]}
    />
  );
}

/**
 * As opções do filtro Responsável, nos Itens e no Histórico (04/12/2026):
 * "Comigo" é a opção "me", o padrão do campo (`padrao: "me"`) — sem o
 * parâmetro a tela já abre nos itens da pessoa, e o "me" de um filtro salvo
 * mostra "Comigo" na etiqueta, e não o valor cru.
 */
export function opcoesDeResponsavel(pessoas: { id: string; name: string }[]) {
  return [{ value: "me", label: "Comigo" }, { value: "todos", label: "Todos" }, { value: "none", label: "Sem responsável" }, ...pessoas.map(u => ({ value: u.id, label: u.name }))];
}

/** Lista ou Kanban dos itens: o seletor de visão na barra da lista, e não aba. */
export function SeletorDaVisaoTech({ ativa, href }: { ativa: "lista" | "kanban"; href: (visao: "lista" | "kanban") => string }) {
  return (
    <SegmentedControl
      label="Visão"
      active={ativa}
      items={[
        { key: "lista", label: "Lista", icon: <List size={14} aria-hidden />, href: href("lista") },
        { key: "kanban", label: "Kanban", icon: <Columns3 size={14} aria-hidden />, href: href("kanban") },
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
