import { Newspaper } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { CabecalhoDaAcademia } from "@/components/academia/CabecalhoDaAcademia";
import { FeedDaAcademia } from "@/components/academia/FeedDaAcademia";
import { abrirAcademia } from "@/lib/academia/servidor";
import { feedParaTela } from "@/lib/academia/feedServidor";
import { DIAS_DO_FEED, ROTULO_DO_TIPO, TIPOS_DO_FEED, ehTipoDoFeed } from "@/lib/academia/feed";

export const metadata = { title: "Feed · Academia" };

const TODOS = "todos";

/**
 * O Feed da Academia (Ajustes Gerais 7C, FUN-972, 02/12/2026 — alternativa A
 * "Linha do tempo por dia"): as conquistas, as metas batidas e os recordes
 * pessoais dos colegas dos últimos 30 dias, agrupados por dia, com o Parabéns
 * em cada item. O filtro por tipo vai na URL.
 */
export default async function FeedDaAcademiaPage({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const sp = await searchParams;
  const tipo = ehTipoDoFeed(sp.tipo) ? sp.tipo : null;
  const { ctx, podeAdministrar } = await abrirAcademia();
  const feed = await feedParaTela(ctx, tipo);
  const href = (t: string) => (t === TODOS ? "/academia/feed" : `/academia/feed?tipo=${t}`);

  return (
    <PageContainer>
      <CabecalhoDaAcademia ativa="feed" podeAdministrar={podeAdministrar} />
      <div className="mb-4 scroll-x max-w-full overflow-x-auto">
        <SegmentedControl
          label="Tipo de acontecimento"
          active={tipo ?? TODOS}
          tocavel
          items={[{ key: TODOS, label: "Todos", href: href(TODOS) }, ...TIPOS_DO_FEED.map((t) => ({ key: t as string, label: ROTULO_DO_TIPO[t], href: href(t) }))]}
        />
      </div>
      {feed.foraDoRanking && (
        <p className="mb-4 text-helper text-fg-muted">Você escolheu não aparecer no ranking: aqui aparecem só os seus itens.</p>
      )}
      {feed.dias.length === 0 ? (
        <EmptyState
          icon={<Newspaper />}
          title={tipo ? `Nenhum item em ${ROTULO_DO_TIPO[tipo].toLowerCase()}` : "Nada no Feed ainda"}
          description={`Últimos ${DIAS_DO_FEED} dias.`}
        />
      ) : (
        // A chave é o filtro: o "Enviado" de uma linha não passa para outro recorte (filtro sem remontar).
        <FeedDaAcademia key={tipo ?? TODOS} feed={feed} />
      )}
    </PageContainer>
  );
}
