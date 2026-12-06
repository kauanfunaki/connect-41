import { Crown } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { CabecalhoDaAcademia } from "@/components/academia/CabecalhoDaAcademia";
import { HallDosCampeoes } from "@/components/academia/HallDosCampeoes";
import { abrirAcademia } from "@/lib/academia/servidor";
import { mesPorExtensoLongo } from "@/lib/academia/regras";
import { hallParaTela, mesesDoHall, parabensDeQuemOlha } from "@/lib/academia/hallServidor";

export const metadata = { title: "Hall dos campeões · Academia" };

/**
 * O Hall dos campeões (Fase 2, 11/11/2026, Controle interno funcionalidade-594):
 * os vencedores de cada mês encerrado, por teste, e a maior evolução, com o
 * prêmio registrado. O mês é gravado na primeira visita depois que ele acaba.
 *
 * O filtro de mês (05/12/2026, MEL-1123): escolhe o mês do destaque entre os
 * que têm campeões (`?mes=`); sem ele, o mais recente.
 */
export default async function HallDaAcademiaPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { mes } = await searchParams;
  const { ctx, podeAdministrar } = await abrirAcademia();
  const [hall, parabens] = await Promise.all([hallParaTela(ctx), parabensDeQuemOlha(ctx, mesesDoHall())]);
  const ordem = hall.meses.map((m) => m.mes).sort((a, b) => b.localeCompare(a));
  return (
    <PageContainer>
      <CabecalhoDaAcademia ativa="hall" podeAdministrar={podeAdministrar} />
      {hall.foraDoRanking && (
        <p className="mb-4 text-helper text-fg-muted">Você escolheu não aparecer no ranking: aqui aparecem só os seus lugares no Hall.</p>
      )}
      {ordem.length > 1 && (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
          <FiltrosDaTela
            campos={[
              {
                chave: "mes",
                rotulo: "Mês",
                padrao: ordem[0],
                sempreVisivel: true,
                opcoes: ordem.map((m) => ({ value: m, label: mesPorExtensoLongo(m).replace(/^./, (l) => l.toUpperCase()) })),
              },
            ]}
          />
        </div>
      )}
      {hall.meses.length === 0 ? (
        // O vazio na moldura da lista (04/12/2026, MEL-1073, docs/DESIGN-SYSTEM-VAZIO.md).
        <Card>
          <EmptyState icon={<Crown />} title="O Hall ainda está vazio" description="Os campeões aparecem quando o mês fechar." />
        </Card>
      ) : (
        // A chave é o mês: o filtro troca a página sem remontar, e o "Parabéns
        // enviado" de um cartão não pode passar para outro mês.
        <HallDosCampeoes key={mes ?? "recente"} meses={hall.meses} mes={mes ?? null} parabens={parabens} />
      )}
    </PageContainer>
  );
}
