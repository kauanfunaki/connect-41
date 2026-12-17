import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { PrecoAte2033 } from "@/components/tributario/calculadora/PrecoAte2033";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { opcoesDeEmpresa } from "@/lib/empresas/opcoesDoSeletor";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { MODULO_DA_CALCULADORA } from "@/lib/tributario/calculadora/regras";
import { ROTA_DOS_PRECOS } from "@/lib/tributario/calculadora/precoPorItem";
import { baixarPlanilhaDePrecos, lerPlanilhaDaEquipe, salvarSimulacaoDePreco } from "../actions";

export const dynamic = "force-dynamic";

/** Uma simulação nova de preço por item. Quem só vê o módulo simula e baixa, sem guardar. */
export default async function NovaSimulacaoDePrecoPage() {
  const { ctx } = await abrirTelaDoModulo(MODULO_DA_CALCULADORA);
  const [podeAgir, empresas] = await Promise.all([podeNoModulo(ctx, MODULO_DA_CALCULADORA, "agir"), empresasDoSeletor(ctx.tenantId)]);
  return (
    <PageContainer>
      <PageHeader title="Nova simulação de preço" voltar={{ rotulo: "Preço até 2033", href: ROTA_DOS_PRECOS }} />
      <PrecoAte2033
        baixar={baixarPlanilhaDePrecos}
        ler={lerPlanilhaDaEquipe}
        guardar={podeAgir ? { salvar: salvarSimulacaoDePreco, empresas: opcoesDeEmpresa(empresas) } : undefined}
      />
    </PageContainer>
  );
}
