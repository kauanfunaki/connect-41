import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { CreditCard } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { countActiveUsers } from "@/lib/subscriptions";
import { SUBSCRIPTION_STATUS_LABEL } from "@/lib/subscription-labels";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { formatCalendarDate, formatInstantDate, formatarReais } from "@/lib/format";

/** O tom de cada situação, o mesmo do painel das assinaturas da 41 Tech. */
const TOM_DA_ASSINATURA: Record<keyof typeof SUBSCRIPTION_STATUS_LABEL, TomDoSelo> = {
  ACTIVE: "sucesso",
  TRIAL: "marca",
  PAST_DUE: "perigo",
  CANCELED: "neutro",
};

// Só existe pra tenants SELF_SERVICE (frente 2 do modelo comercial) — em
// MANAGED é a 41 Tech quem administra a assinatura, o cliente não precisa
// dessa tela.
export default async function AssinaturaPage() {
  const ctx = await getAuthContext();
  if (!isFullWrite(ctx.role) || ctx.role === "SUPER_ADMIN") notFound();

  const prisma = getPrisma();
  const [tenant, subscription, activeUsers] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: ctx.tenantId }, select: { managementMode: true } }),
    prisma.subscription.findUnique({ where: { tenantId: ctx.tenantId }, include: { plan: true } }),
    countActiveUsers(ctx.tenantId),
  ]);

  if (!tenant || tenant.managementMode !== "SELF_SERVICE") notFound();

  const fmt = (v: unknown) => (v == null ? "—" : formatarReais(Number(v)));
  const seatLimit = subscription?.seatLimit ?? null;
  const seatsUsedPct = seatLimit ? Math.min(100, Math.round((activeUsers / seatLimit) * 100)) : null;

  return (
    <PageContainer>
      {/* Menos texto (MEL-979): o subtítulo repetia o que os cartões abaixo mostram. */}
      <PageHeader title="Minha assinatura" />

      {!subscription ? (
        <Card>
          <EmptyState icon={<CreditCard />} title="Nenhuma assinatura configurada ainda." description="Fale com a 41 Tech." />
        </Card>
      ) : (
        // Plano, usuários e implantação lado a lado, com a mesma altura e o
        // mesmo cabeçalho (rótulo em cima, valor embaixo). Eram quatro faixas
        // da largura da tela, duas em Card e duas em div com as classes
        // copiadas; o recado de contato passa a ser só texto, embaixo.
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
            <Card className="p-5 h-full">
              <p className="text-helper text-fg-muted mb-1">Plano</p>
              {/* A situação no `Selo`, ao lado do plano (15/10/2026): era texto
                  corrido, "· Status: Ativa". */}
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-fs-7 font-semibold text-fg">{subscription.plan.name}</p>
                <Selo tom={TOM_DA_ASSINATURA[subscription.status]}>{SUBSCRIPTION_STATUS_LABEL[subscription.status]}</Selo>
              </div>
              <p className="text-fs-3 text-fg-muted mt-1">
                {subscription.plan.billingType === "FLAT_MONTHLY"
                  ? `${fmt(subscription.plan.basePrice)}/mês`
                  : `${fmt(subscription.plan.pricePerUser)}/usuário/mês`}
              </p>
              {subscription.currentPeriodEnd && (
                <p className="text-fs-2 text-fg-muted mt-1">
                  Próxima renovação: {formatCalendarDate(subscription.currentPeriodEnd)}
                </p>
              )}
            </Card>

            {seatLimit != null && (
              <Card className="p-5 h-full">
                <p className="text-helper text-fg-muted mb-1">Usuários</p>
                <p className="text-fs-7 font-semibold text-fg tnum">{activeUsers} / {seatLimit}</p>
                <div className="w-full h-2 rounded-full bg-surface-2 mt-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${seatsUsedPct === 100 ? "bg-danger" : "bg-brand"}`}
                    style={{ width: `${seatsUsedPct}%` }}
                  />
                </div>
                {seatsUsedPct === 100 && (
                  <p className="text-fs-2 text-danger mt-2">
                    Limite atingido — novos usuários não podem ser criados até um upgrade.
                  </p>
                )}
              </Card>
            )}

            <Card className="p-5 h-full">
              <p className="text-helper text-fg-muted mb-1">Implantação</p>
              <p className="text-fs-7 font-semibold text-fg">
                {subscription.setupFeePaidAt
                  ? `Paga em ${formatInstantDate(subscription.setupFeePaidAt)}`
                  : `Pendente${subscription.setupFeeAmount ? ` — ${fmt(subscription.setupFeeAmount)}` : ""}`}
              </p>
            </Card>
          </div>

          <p className="text-helper text-fg-muted">
            Precisa de mais usuários ou trocar de plano? Entre em contato com a 41 Tech.
          </p>
        </div>
      )}
    </PageContainer>
  );
}
