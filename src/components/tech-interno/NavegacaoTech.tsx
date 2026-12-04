import { CalendarRange, ClipboardList, History, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { ROTA_TECH_INTERNO } from "@/lib/tech-interno/regras";
import { ConfigurarControle, type VisaoDosItens } from "@/components/tech-interno/ConfigurarControle";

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
// filtros, de dois jeitos, no mesmo `?visao=` de antes: foram a "Visão" na
// barra da lista e, desde 04/12/2026 (MEL-1050), a "Visualização" do
// Configurar, no topo — a barra ficou com a busca, os filtros e o Exportar.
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

// "Resumo" (06/11/2026): o que foi concluído, está em andamento e está
// planejado no período. Para todos que veem o Controle interno; "Novo item",
// só para quem edita. `antes` é o atalho de uma visão (a Produtividade, nas
// Entregas): entra na frente, para Resumo e Novo item não mudarem de lugar.
// "Configurar" (04/12/2026, MEL-1050): no lugar do "Conectar IA" (02/12/2026,
// melhoria-957), junta a IA e, nos Itens (`visao`), a Lista/Kanban. Para todos
// que veem o Controle interno — a régua de criar token.
export function AcoesDoControle({ podeEditar, novoHref, antes, visao }: { podeEditar: boolean; novoHref: string; antes?: React.ReactNode; visao?: VisaoDosItens }) {
  return (
    <div className="flex flex-wrap gap-2">
      {antes}
      <ConfigurarControle visao={visao} />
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
