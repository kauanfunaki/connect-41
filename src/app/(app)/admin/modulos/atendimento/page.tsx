import { notFound, redirect } from "next/navigation";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { HREF_DA_CONFIGURACAO } from "@/lib/atendimento/telaDeConfiguracao";

// O endereço antigo do catálogo de Configurações: a configuração do
// Atendimento mora em /admin/atendimento desde 07/12/2026 (MEL-1211).
export default async function ConfiguracoesDoAtendimentoNoAdmin() {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !isFullWrite(ctx.role)) notFound();
  redirect(HREF_DA_CONFIGURACAO);
}
