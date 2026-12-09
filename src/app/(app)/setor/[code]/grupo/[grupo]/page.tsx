import { notFound } from "next/navigation";
import { getAuthContext, canViewSector } from "@/lib/auth/context";
import { getTenantModuleStates } from "@/lib/modules";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { grupoDoSlug } from "@/lib/module-catalog";
import { PageContainer } from "@/components/shared/PageContainer";
import { CabecalhoDasTelasDoSetor } from "@/components/setor/CabecalhoDasTelasDoSetor";
import { ModulosDoSetor } from "@/components/setor/ModulosDoSetor";
import { codigosDeTelasFixadas } from "@/lib/telasFixadas-data";
import { semTelasDoGeralOcultas } from "@/lib/menuGeral";
import { telasDoGeralDaPessoa } from "@/lib/menuGeralDb";
import { semTelasEscondidas } from "@/lib/telasEscondidas";
import { telasEscondidasParaQuem } from "@/lib/telasEscondidasServidor";

// As telas de um grupo do setor — onde a sidebar cai ao clicar no grupo.
//
// Um grupo virou endereço em vez de uma seção que abre e fecha na sidebar
// (pedido do Kauan em 17/09): clicar em "Contas" abre esta tela com as contas, e
// só elas. A sidebar volta a ter uma linha por grupo, e não quinze itens.
//
// Rota própria, e não `?grupo=` na tela do setor, porque a sidebar marca o item
// ativo pelo caminho: com query, "Quadros" (que aponta para `/setor/[code]`)
// acenderia junto de qualquer grupo. A rota própria sozinha não bastava — o
// prefixo `/setor/[code]/` também casa — e desde os Ajustes de 15/10 o item
// Quadros tem regra própria (`quadrosAtivo`).
export default async function GrupoDoSetorPage({
  params,
}: {
  params: Promise<{ code: string; grupo: string }>;
}) {
  const { code, grupo: slug } = await params;
  const ctx = await getAuthContext();
  if (!canViewSector(ctx, code)) notFound();

  const grupo = grupoDoSlug(slug);
  if (!grupo) notFound();

  const [allModules, { labels }, fixadas, telasDoGeral] = await Promise.all([
    getTenantModuleStates(ctx.tenantId),
    getSectorMaps(ctx.tenantId),
    codigosDeTelasFixadas(ctx.userId, ctx.tenantId),
    telasDoGeralDaPessoa(ctx),
  ]);
  // Cadastros financeiros voltou ao menu do BPO em 04/12/2026 (MEL-1065): o
  // grupo "Cadastros" do BPO volta a ser endereço (de 29/10 a 04/12 não era).
  const modules = allModules.filter((m) => m.sectorCodes.includes(code) && m.enabled);
  // Grupo sem módulo ligado neste cliente não é tela vazia: é endereço que não
  // existe aqui — o módulo pode estar desligado ou pertencer a outro setor.
  // Conferido antes de tirar as telas do Geral escondidas: esconder do menu
  // não muda que endereço existe (14/10/2026).
  if (!modules.some((m) => m.group === grupo)) notFound();
  // Sem as telas escondidas de quem não testa (09/12/2026, FUN-1169), como no
  // menu — depois da conferência do endereço, pelo mesmo motivo do Geral.
  const visiveis = semTelasEscondidas(semTelasDoGeralOcultas(modules, telasDoGeral), await telasEscondidasParaQuem(ctx, allModules));

  return (
    <PageContainer>
      {/* O mesmo cabeçalho da aba "Tudo" (16/11/2026, melhoria-712): sem a
          trilha e sem o subtítulo com o nome do grupo — quem diz o grupo aberto
          é a aba marcada, e a volta para todas as telas é a aba "Tudo". */}
      <CabecalhoDasTelasDoSetor setor={sectorLabel(labels, code)} />
      <ModulosDoSetor code={code} modulos={visiveis} grupoAtivo={grupo} fixadas={fixadas} />
    </PageContainer>
  );
}
