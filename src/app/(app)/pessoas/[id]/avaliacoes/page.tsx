import Link from "next/link";
import { Star } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { PessoaBreadcrumb } from "@/components/pessoas/PessoaBreadcrumb";
import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { PageContainer } from "@/components/shared/PageContainer";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { TabelaFiltravel, LinhaFiltravel, FiltroDaColuna } from "@/components/shared/FiltroDeColunas";
import { notaDoDP } from "@/components/pessoas/rotulosDoDP";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao } from "@/components/shared/ListaResponsiva";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";

export default async function AvaliacoesPessoaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: idDaRota } = await params;
  const { ctx } = await abrirTelaDoModulo("dp_avaliacoes");
  // A pessoa pelo uuid ou pelo id curto, /pessoas/pessoa-12/… (10/11/2026, pedido do Kauan).
  const { id, number: numeroDaPessoa } = await registroDaRota("pessoa", ctx.tenantId, idDaRota, "/avaliacoes");

  const prisma = getPrisma();
  const person = await prisma.person.findFirst({
    where: { id, type: "COLABORADOR", ...(await scopedPersonWhere(ctx)) },
    select: { id: true, name: true, isInternal: true, currentCompanyId: true },
  });
  if (!person) notFound();

  const evaluations = await prisma.evaluation.findMany({
    where: { tenantId: ctx.tenantId, personId: id },
    orderBy: { evaluationDate: "desc" },
    include: { cycle: { select: { id: true, name: true } } },
  });

  return (
    <PageContainer>
      <PessoaBreadcrumb
        empresaId={person.currentCompanyId}
        isInternal={person.isInternal}
        personId={id}
        numero={numeroDaPessoa}
        personName={person.name}
        atual="Avaliações de desempenho"
        aba="trabalhista"
      />
      <PageHeader title="Avaliações de desempenho" />

      {/* O vazio no `EmptyState` (15/10/2026), como o da lista de ciclos: era
          texto solto num cartão. */}
      {evaluations.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Star />}
            title="Nenhuma avaliação registrada ainda"
            description="As avaliações aparecem aqui quando a pessoa é avaliada num ciclo de avaliação de desempenho."
          />
        </Card>
      ) : (
        <>
          {/* No celular, um cartão por avaliação em vez da tabela de 560px com
              rolagem lateral (auditoria DRG-31, 07/10/2026). */}
          <CartoesNoCelular>
            {evaluations.map((e) => (
              <Cartao key={e.id}>
                <TopoDoCartao
                  nome={
                    <Link href={`/avaliacoes/${e.cycle.id}/avaliar/${id}`} className="text-fg hover:text-brand transition-colors">
                      {e.cycle.name}
                    </Link>
                  }
                  valor={e.averageScore != null ? notaDoDP(e.averageScore) : "Sem nota"}
                />
                {e.developmentPlan && <InfoDoCartao>{e.developmentPlan}</InfoDoCartao>}
              </Cartao>
            ))}
          </CartoesNoCelular>
          {/* Era uma lista de linhas com o ciclo em link azul (até 30/09); virou
              tabela no casco padrão, com funil na média. */}
          <TabelaFiltravel
            linhas={evaluations.map((e) => ({
              id: e.id,
              valores: { media: e.averageScore != null ? notaDoDP(e.averageScore) : "Sem nota" },
            }))}
          >
            <TabelaNoDesktop padrao>
              <table className="w-full min-w-[560px]">
                <thead>
                  <tr className="border-b border-border text-micro font-semibold uppercase tracking-wide text-fg-muted">
                    <th className="px-4 py-3">Ciclo</th>
                    <th className="px-4 py-3">
                      <FiltroDaColuna rotulo="Média" chave="media" />
                    </th>
                    <th className="px-4 py-3">Plano de desenvolvimento</th>
                  </tr>
                </thead>
                <tbody>
                  {evaluations.map((e) => (
                    <LinhaFiltravel key={e.id} id={e.id} className="border-b border-border">
                      <td className="px-4 py-3">
                        <Link
                          href={`/avaliacoes/${e.cycle.id}/avaliar/${id}`}
                          className="font-semibold text-fg hover:text-brand transition-colors"
                        >
                          {e.cycle.name}
                        </Link>
                      </td>
                      <td className={`px-4 py-3 ${e.averageScore != null ? "text-fg-secondary" : "text-fg-muted"}`}>
                        {e.averageScore != null ? notaDoDP(e.averageScore) : "Sem nota"}
                      </td>
                      <td className="px-4 py-3 text-fg-muted">
                        <span className="block max-w-[360px] truncate" title={e.developmentPlan ?? undefined}>
                          {e.developmentPlan ?? "—"}
                        </span>
                      </td>
                    </LinhaFiltravel>
                  ))}
                </tbody>
              </table>
            </TabelaNoDesktop>
          </TabelaFiltravel>
        </>
      )}
    </PageContainer>
  );
}
