import { notFound } from "next/navigation";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { MODULO_API_ESCRITA } from "@/lib/chaves-api/regras";
import { listarEndpoints } from "@/lib/webhooks/servidor";
import { PageContainer } from "@/components/shared/PageContainer";
import { WebhooksDaApi } from "@/components/admin/WebhooksDaApi";
import { AbasDaApi } from "@/components/admin/AbasDaApi";

/**
 * Os webhooks de saída do escritório (08/12/2026, fase 3 da API, FUN-1218): o
 * Connect avisa o sistema do cliente quando algo muda, assinado e com
 * retentativa. Só o administrador; cadastrar pede o módulo API (escrita).
 */
export default async function WebhooksDaApiPage() {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !isFullWrite(ctx.role)) notFound();
  const [endpoints, ligado] = await Promise.all([listarEndpoints(ctx), isModuleEnabled(ctx.tenantId, MODULO_API_ESCRITA)]);
  return (
    <PageContainer>
      <WebhooksDaApi endpoints={endpoints} ligado={ligado} abas={<AbasDaApi ativa="webhooks" />} />
    </PageContainer>
  );
}
