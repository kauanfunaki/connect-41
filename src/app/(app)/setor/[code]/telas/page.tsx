import { notFound } from "next/navigation";
import { LayoutGrid } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageContainer } from "@/components/shared/PageContainer";
import { CabecalhoDasTelasDoSetor } from "@/components/setor/CabecalhoDasTelasDoSetor";
import { ModulosDoSetor } from "@/components/setor/ModulosDoSetor";
import { getAuthContext, canViewSector } from "@/lib/auth/context";
import { codigosDeTelasFixadas } from "@/lib/telasFixadas-data";
import { getTenantModuleStates } from "@/lib/modules";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { semTelasDoGeralOcultas } from "@/lib/menuGeral";
import { telasDoGeralDaPessoa } from "@/lib/menuGeralDb";
import { MODULOS_FORA_DO_MENU } from "@/lib/module-catalog";
import { semTelasEscondidas } from "@/lib/telasEscondidas";
import { telasEscondidasParaQuem } from "@/lib/telasEscondidasServidor";

/**
 * Todas as telas de um setor, em cartões por grupo — onde se fixa uma tela na
 * sidebar.
 *
 * Morava em `/setor/[code]`, em cima dos espaços. Em 30/09 o Kauan pediu que
 * "Espaços" fosse só espaços (listas e quadros): as telas o menu já mostra, e
 * abrir "Espaços" para achar uma lista de telas no topo confundia as duas
 * coisas. Chega-se aqui pela aba "Tudo" dos grupos e pela central de ajuda.
 */
export default async function TelasDoSetorPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const ctx = await getAuthContext();
  if (!canViewSector(ctx, code)) notFound();

  const [allModules, { labels }, fixadas, telasDoGeral] = await Promise.all([
    getTenantModuleStates(ctx.tenantId),
    getSectorMaps(ctx.tenantId),
    codigosDeTelasFixadas(ctx.userId, ctx.tenantId),
    telasDoGeralDaPessoa(ctx),
  ]);
  // Solicitações e Arquivos são do Geral: escondidas no menu desta pessoa
  // (Configurações › Setores, 14/10/2026), também não se oferecem para fixar.
  // Cadastros financeiros (era Fornecedores e sacados) voltou ao menu do BPO
  // em 04/12/2026 (MEL-1065), e por isso volta a aparecer aqui.
  // Sem as telas escondidas de quem não testa (09/12/2026, FUN-1169), como no menu.
  const escondidas = await telasEscondidasParaQuem(ctx, allModules);
  const modulos = semTelasEscondidas(
    semTelasDoGeralOcultas(
      allModules.filter((m) => m.sectorCodes.includes(code) && m.enabled && !MODULOS_FORA_DO_MENU.has(m.code)),
      telasDoGeral,
    ),
    escondidas,
  );

  return (
    <PageContainer>
      <CabecalhoDasTelasDoSetor setor={sectorLabel(labels, code)} />
      {modulos.length === 0 ? (
        <Card>
          <EmptyState
            icon={<LayoutGrid size={20} />}
            title="Nenhuma tela ativa para este setor"
            description="As telas de cada setor são ligadas pelo administrador em Configurações → Setores e módulos."
          />
        </Card>
      ) : (
        <ModulosDoSetor code={code} modulos={modulos} fixadas={fixadas} />
      )}
    </PageContainer>
  );
}
