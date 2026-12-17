import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { Button } from "@/components/ui/Button";
import { CabecalhoDaControladoria } from "@/components/controladoria/CabecalhoDaControladoria";
import { ReajustesPendentes } from "@/components/controladoria/ReajustesPendentes";
import { abrirControladoria } from "@/lib/controladoria/acesso";
import { reajustesDoEscritorio } from "@/lib/controladoria/reajustesServidor";

export const dynamic = "force-dynamic";

/** Os reajustes vencidos e a vencer em 60 dias (17/12/2026, FUN-1428), com o valor novo pelo índice do Banco Central. */
export default async function ReajustesPage() {
  const { tenantId, poderes } = await abrirControladoria();
  if (!poderes.verHonorarios) notFound();
  const lista = await reajustesDoEscritorio(tenantId);
  return (
    <PageContainer>
      <CabecalhoDaControladoria
        ativa="reajustes"
        verHonorarios
        acao={
          <Button href="/honorarios/reajuste" variant="secondary" size="sm">
            Reajustar por mês
          </Button>
        }
      />
      <ReajustesPendentes lista={lista} podeGravar={poderes.reajustar} />
    </PageContainer>
  );
}
