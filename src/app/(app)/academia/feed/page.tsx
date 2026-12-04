import { Newspaper, Play } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { CabecalhoDaAcademia } from "@/components/academia/CabecalhoDaAcademia";
import { FeedDaAcademia, ParaVoce } from "@/components/academia/FeedDaAcademia";
import { abrirAcademia } from "@/lib/academia/servidor";
import { feedParaTela } from "@/lib/academia/feedServidor";
import { DIAS_DO_FEED, ROTULO_DO_TIPO, TIPOS_DO_FEED, ehTipoDoFeed } from "@/lib/academia/feed";

export const metadata = { title: "Feed · Academia" };

const TODOS = "todos";

/**
 * O Feed da Academia (Ajustes Gerais 7C, FUN-972, 02/12/2026): as conquistas,
 * as metas batidas e os recordes pessoais dos colegas dos últimos 30 dias,
 * agrupados por dia, com o Parabéns em cada item. O filtro por tipo vai na URL.
 *
 * Desde 04/12/2026 (Ajustes Gerais 2, ponto 15, alternativa A, MEL-1073), na
 * linha do Duolingo: cada item é um cartão, e à direita fica a coluna "Para
 * você", com os parabéns que quem olha recebeu e a sequência do desafio. O
 * vazio fica dentro do cartão da lista, com o caminho para começar.
 */
export default async function FeedDaAcademiaPage({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const sp = await searchParams;
  const tipo = ehTipoDoFeed(sp.tipo) ? sp.tipo : null;
  const { ctx, podeAdministrar, podeFazer } = await abrirAcademia();
  const feed = await feedParaTela(ctx, tipo);
  const href = (t: string) => (t === TODOS ? "/academia/feed" : `/academia/feed?tipo=${t}`);

  return (
    <PageContainer>
      <CabecalhoDaAcademia ativa="feed" podeAdministrar={podeAdministrar} />
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
          <div className="scroll-x max-w-full overflow-x-auto">
            <SegmentedControl
              label="Tipo de acontecimento"
              active={tipo ?? TODOS}
              tocavel
              items={[{ key: TODOS, label: "Todos", href: href(TODOS) }, ...TIPOS_DO_FEED.map((t) => ({ key: t as string, label: ROTULO_DO_TIPO[t], href: href(t) }))]}
            />
          </div>
          {feed.foraDoRanking && (
            <p className="text-helper text-fg-muted">Você escolheu não aparecer no ranking: aqui aparecem só os seus itens.</p>
          )}
          {feed.dias.length === 0 ? (
            // O vazio na moldura da lista, como nos Chamados (MEL-1073).
            <Card>
              <EmptyState
                icon={<Newspaper />}
                title={tipo ? `Nenhum item em ${ROTULO_DO_TIPO[tipo].toLowerCase()}` : "Nada no Feed ainda"}
                description={`Quando alguém ganhar uma conquista, bater a meta ou um recorde, aparece aqui. Últimos ${DIAS_DO_FEED} dias.`}
                action={
                  podeFazer ? (
                    <Button href="/academia/testes" variant="secondary">
                      <Play size={14} aria-hidden /> Fazer um teste
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            // A chave é o filtro: o "Enviado" de uma linha não passa para outro recorte (filtro sem remontar).
            <FeedDaAcademia key={tipo ?? TODOS} feed={feed} />
          )}
        </div>
        <ParaVoce itens={feed.paraVoce} sequencia={feed.sequencia} parabensNoMes={feed.parabensNoMes} />
      </div>
    </PageContainer>
  );
}
