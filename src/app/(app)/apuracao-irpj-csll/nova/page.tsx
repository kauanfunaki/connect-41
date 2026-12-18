import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { FormularioDaApuracao } from "@/components/apuracaoIrpjCsll/FormularioDaApuracao";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { opcoesDeEmpresa } from "@/lib/empresas/opcoesDoSeletor";
import { MODULO_DA_APURACAO, ROTA_DA_APURACAO, ehTrimestre, type Trimestre } from "@/lib/apuracao-irpj-csll/parametros";
import { dadosDoTrimestre } from "@/lib/apuracao-irpj-csll/servidor";

export const dynamic = "force-dynamic";

/** O trimestre fechado mais recente: é o que se apura no mês seguinte. */
function trimestreAnterior(hoje: Date): { ano: number; trimestre: Trimestre } {
  const atual = Math.floor(hoje.getMonth() / 3) + 1;
  return atual === 1 ? { ano: hoje.getFullYear() - 1, trimestre: 4 } : { ano: hoje.getFullYear(), trimestre: (atual - 1) as Trimestre };
}

/**
 * Apurar um trimestre (18/12/2026, FUN-900). Abre no trimestre fechado mais
 * recente; `?empresa=&ano=&trimestre=` abre direto num período (o "Refazer" da
 * apuração salva).
 */
export default async function NovaApuracaoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_DA_APURACAO);
  const params = await searchParams;
  const padrao = trimestreAnterior(new Date());
  const anoPedido = Number(params.ano);
  const ano = Number.isInteger(anoPedido) && anoPedido >= 2020 && anoPedido <= 2100 ? anoPedido : padrao.ano;
  const triPedido = Number(params.trimestre);
  const trimestre = ehTrimestre(triPedido) ? triPedido : padrao.trimestre;
  const companyId = params.empresa ?? "";

  const [podeGravar, empresas, dados] = await Promise.all([
    podeNoModulo(ctx, MODULO_DA_APURACAO, "agir"),
    empresasDoSeletor(ctx.tenantId),
    companyId ? dadosDoTrimestre(ctx.tenantId, companyId, ano, trimestre) : Promise.resolve(null),
  ]);

  return (
    <PageContainer>
      <PageHeader title="Apurar IRPJ e CSLL" voltar={{ rotulo: "Apurações", href: ROTA_DA_APURACAO }} />
      <FormularioDaApuracao
        empresas={opcoesDeEmpresa(empresas)}
        podeGravar={podeGravar}
        inicial={{ companyId: dados ? companyId : "", ano, trimestre, dados }}
      />
    </PageContainer>
  );
}
