import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Ban, KeyRound, ScrollText } from "lucide-react";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { getPrisma } from "@/lib/prisma";
import { isModuleEnabled } from "@/lib/modules";
import { listarChaves } from "@/lib/chaves-api/servidor";
import { MODULO_API_LEITURA } from "@/lib/chaves-api/regras";
import { hojeIso } from "@/lib/datas/calendario";
import { inicioDoDia } from "@/lib/auditoria/dias";
import { limitesDoEscritorio } from "@/lib/api-v1/limitesDoPlanoServidor";
import { formatarNumero } from "@/lib/format";
import { PageContainer } from "@/components/shared/PageContainer";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { ChavesDeApi } from "@/components/admin/ChavesDeApi";
import { AbasDaApi } from "@/components/admin/AbasDaApi";

/**
 * API do Connect (07/12/2026, FUN-1161, fase 1 da API): as chaves do escritório
 * para as integrações — o n8n, o Power BI, o ERP do cliente. Criar, trocar sem
 * parada e revogar, com os escopos, o ambiente, a validade e a lista de IPs.
 * Só o administrador, como as outras conexões em Integrações. As chamadas do
 * dia contam do log de chamadas; o detalhe de cada uma está na Auditoria, no
 * tipo "API".
 */
export default async function ApiDoConnectPage() {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !isFullWrite(ctx.role)) notFound();
  const inicio = inicioDoDia(hojeIso(new Date()));
  const [chaves, apiLigada, chamadas, recusadas, h, limites] = await Promise.all([
    listarChaves(ctx),
    isModuleEnabled(ctx.tenantId, MODULO_API_LEITURA),
    getPrisma().apiRequestLog.count({ where: { tenantId: ctx.tenantId, createdAt: { gte: inicio } } }).catch(() => 0),
    getPrisma().apiRequestLog.count({ where: { tenantId: ctx.tenantId, createdAt: { gte: inicio }, status: { gte: 400 } } }).catch(() => 0),
    headers(),
    // Os limites do plano da assinatura (fase 4, FUN-1219).
    limitesDoEscritorio(ctx.tenantId),
  ]);
  const host = h.get("x-forwarded-host")?.split(",")[0]?.trim() || h.get("host") || "localhost:3000";
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim() === "http" || host.startsWith("localhost") ? "http" : "https";
  const ativas = chaves.filter((c) => c.situacao === "ativa" || c.situacao === "em_troca").length;
  const auditoria = ctx.role === "SUPER_ADMIN" ? "/admin/auditoria?tipo=api&periodo=hoje" : undefined;

  return (
    <PageContainer>
      <ChavesDeApi
        chaves={chaves}
        apiLigada={apiLigada}
        origem={`${proto}://${host}`}
        abas={<AbasDaApi ativa="chaves" />}
        faixa={
          <FaixaDeTotais
            className="mb-5"
            itens={[
              { rotulo: "Chaves ativas", valor: formatarNumero(ativas, 0), icone: <KeyRound />, detalhe: `de ${formatarNumero(limites.chaves, 0)} do plano` },
              { rotulo: "Chamadas hoje", valor: formatarNumero(chamadas, 0), icone: <ScrollText />, detalhe: `de ${formatarNumero(limites.porDia, 0)} por dia`, href: auditoria },
              { rotulo: "Recusadas hoje", valor: formatarNumero(recusadas, 0), icone: <Ban />, tom: recusadas > 0 ? "text-danger" : undefined, href: auditoria },
            ]}
          />
        }
      />
    </PageContainer>
  );
}
