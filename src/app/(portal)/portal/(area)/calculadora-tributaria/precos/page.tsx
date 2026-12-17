import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { PortalCabecalho } from "@/components/portal/PortalCabecalho";
import { TelaIndisponivel } from "@/components/portal/TelaIndisponivel";
import { AbasDaCalculadora } from "@/components/tributario/calculadora/AbasDaCalculadora";
import { PrecoAte2033 } from "@/components/tributario/calculadora/PrecoAte2033";
import { clienteAtivoDoPortal } from "@/app/(portal)/usuario";
import { telaBloqueadaNoPortal } from "@/lib/portal/telasBloqueadas";
import { MODULO_DA_CALCULADORA } from "@/lib/tributario/calculadora/regras";
import { baixarPlanilhaDePrecosNoPortal, lerPlanilhaDePrecosNoPortal } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Preço por item até 2033 no portal (17/12/2026, FUN-1434): o cliente simula e
 * usa a planilha; guardar por cliente é da equipe. Segue o módulo e o bloqueio
 * do Simulador da reforma, e não depende do serviço da Receita.
 */
export default async function PortalPrecosPage() {
  const cliente = await clienteAtivoDoPortal();
  if (!cliente || !cliente.modulos.has(MODULO_DA_CALCULADORA)) notFound();
  if (await telaBloqueadaNoPortal(cliente.tenantId, "/portal/calculadora-tributaria", { conta: cliente.usuario.id })) return <TelaIndisponivel />;

  return (
    <PageContainer>
      <PortalCabecalho titulo="Simulador da reforma" descricao="Quanto cobrar por produto ou serviço, de 2027 a 2033, para manter a sua margem." />
      <AbasDaCalculadora ativa="precos" portal />
      <PrecoAte2033 baixar={baixarPlanilhaDePrecosNoPortal} ler={lerPlanilhaDePrecosNoPortal} portal />
    </PageContainer>
  );
}
