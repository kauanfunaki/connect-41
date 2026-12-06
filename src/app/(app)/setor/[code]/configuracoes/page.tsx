import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { PageContainer } from "@/components/shared/PageContainer";
import { CabecalhoDasConfiguracoesDoQuadro } from "@/components/kanban/CabecalhoDasConfiguracoesDoQuadro";
import { VisaoDosQuadros } from "@/components/kanban/VisaoDosQuadros";
import { getAuthContext, canManageSector } from "@/lib/auth/context";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { getPrisma } from "@/lib/prisma";
import { visaoDoSetor } from "@/lib/kanban/visaoDoQuadro";
import { contagensDasConfiguracoes } from "@/lib/kanban/configuracoesDoQuadroServidor";
import { salvarVisaoDosQuadros } from "../actions";

/**
 * Configurações do Quadro de tarefas, aba Visão (06/12/2026, MEL-1136,
 * alternativa A): Lista ou Kanban para todos os quadros do setor. É a porta do
 * "Configurar" do topo do Quadro de tarefas; as abas Abertura automática e Tags
 * são as telas que já existiam, no endereço delas.
 *
 * Como a escolha da visão (02/12/2026, melhoria-953), só quem coordena o setor.
 */
export default async function ConfiguracoesDoQuadroPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const ctx = await getAuthContext();
  if (!canManageSector(ctx, code)) notFound();

  const [{ labels }, setorGravado, contagens] = await Promise.all([
    getSectorMaps(ctx.tenantId),
    getPrisma().sector.findUnique({ where: { tenantId_code: { tenantId: ctx.tenantId, code } }, select: { boardView: true } }),
    contagensDasConfiguracoes(ctx.tenantId, code),
  ]);
  if (!setorGravado) notFound();

  return (
    <PageContainer>
      <CabecalhoDasConfiguracoesDoQuadro code={code} setor={sectorLabel(labels, code)} ativa="visao" coordena contagens={contagens} />
      <Card className="max-w-xl p-4">
        <VisaoDosQuadros visao={visaoDoSetor(setorGravado.boardView)} salvar={salvarVisaoDosQuadros.bind(null, code)} />
      </Card>
    </PageContainer>
  );
}
