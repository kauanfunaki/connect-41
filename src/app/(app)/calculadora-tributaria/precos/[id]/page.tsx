import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { PrecoAte2033 } from "@/components/tributario/calculadora/PrecoAte2033";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { opcoesDeEmpresa } from "@/lib/empresas/opcoesDoSeletor";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { MODULO_DA_CALCULADORA } from "@/lib/tributario/calculadora/regras";
import { ROTA_DOS_PRECOS } from "@/lib/tributario/calculadora/precoPorItem";
import { lerSimulacaoDePreco } from "@/lib/tributario/calculadora/precoPorItemServidor";
import { baixarPlanilhaDePrecos, lerPlanilhaDaEquipe, salvarSimulacaoDePreco } from "../actions";

export const dynamic = "force-dynamic";

/** Uma simulação de preço guardada: os impostos da empresa, os itens e o preço de cada ano. */
export default async function SimulacaoDePrecoPage({ params }: { params: Promise<{ id: string }> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_DA_CALCULADORA);
  const { id } = await params;
  const [simulacao, podeAgir, empresas] = await Promise.all([
    lerSimulacaoDePreco(ctx.tenantId, id),
    podeNoModulo(ctx, MODULO_DA_CALCULADORA, "agir"),
    empresasDoSeletor(ctx.tenantId),
  ]);
  if (!simulacao) notFound();
  return (
    <PageContainer>
      <PageHeader title={simulacao.nome} voltar={{ rotulo: "Preço até 2033", href: ROTA_DOS_PRECOS }} />
      <PrecoAte2033
        key={simulacao.id}
        inicial={simulacao}
        baixar={baixarPlanilhaDePrecos}
        ler={lerPlanilhaDaEquipe}
        guardar={podeAgir ? { salvar: salvarSimulacaoDePreco, empresas: opcoesDeEmpresa(empresas) } : undefined}
      />
    </PageContainer>
  );
}
