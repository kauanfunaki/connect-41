import { Building2, Package, Settings2, Users } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { ToggleAccessButton } from "@/components/admin/ToggleAccessButton";
import { LogoDaEmpresa } from "@/components/admin/LogoDaEmpresa";
import { CapaDePerfil, ChipDestaque } from "@/components/configuracoes/CapaDePerfil";
import { Selo } from "@/components/ui/Selo";
import { lerAparencia } from "@/lib/aparencia/leitura";
import { AZUL_DO_CONNECT } from "@/lib/aparencia/paletas";
import { SUBSCRIPTION_STATUS_LABEL } from "@/lib/subscription-labels";
import { MODO_DO_WORKSPACE, TOM_DA_ASSINATURA, nomeDoPlano, plural } from "@/lib/workspaces/rotulos";
import { PageContainer } from "@/components/shared/PageContainer";
import { SecaoDeConfiguracao } from "@/components/configuracoes/SecaoDeConfiguracao";
import { concederAcesso, revogarAcesso } from "../actions";
import { formatCnpj } from "@/lib/format";

export default async function WorkspaceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await getAuthContext();
  if (ctx.role !== "SUPER_ADMIN") notFound();

  const prisma = getPrisma();
  const tenant = await prisma.tenant.findUnique({
    where: { id },
    include: { subscription: { select: { status: true, plan: { select: { name: true } } } } },
  });
  if (!tenant) notFound();

  // SUPER_ADMINs de outros tenants — candidatos a ganhar acesso a este workspace.
  // Quem já é "titular" deste tenant (User.tenantId === id) já enxerga por padrão.
  // Os números do cartão da lista de Workspaces (usuários ativos, empresas de
  // situação Ativa), agora na capa do detalhe (Ajustes Gerais 6B, 02/12/2026).
  const [otherSuperAdmins, grants, usuarios, empresas, leituraDaAparencia] = await Promise.all([
    prisma.user.findMany({
      where: { role: "SUPER_ADMIN", tenantId: { not: id } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true, tenantId: true },
    }),
    prisma.userTenantAccess.findMany({ where: { tenantId: id }, select: { userId: true } }),
    prisma.user.count({ where: { tenantId: id, active: true } }),
    prisma.company.count({ where: { tenantId: id, status: "ACTIVE" } }),
    lerAparencia(id),
  ]);
  const assinatura = tenant.subscription;
  const grantedIds = new Set(grants.map((g) => g.userId));

  return (
    <PageContainer>

      <PageHeader title="Workspace" />

      {/* A mesma capa da Empresa (tenant) — escolha P4 · C1 do Kauan,
          02/12/2026: é o mesmo cadastro. A logo é o mesmo Tenant.logoUrl (era a
          seção "Foto do workspace", um cartão quase vazio); plano, situação,
          usuários, empresas e modo só apareciam no cartão da lista. */}
      <div className="mb-6">
        <CapaDePerfil
          cor={leituraDaAparencia.aparencia.corPrincipal ?? AZUL_DO_CONNECT}
          avatar={<LogoDaEmpresa tenantId={tenant.id} nome={tenant.name} logoUrl={tenant.logoUrl} />}
          titulo={<h2 className="min-w-0 truncate font-display text-[22px] font-bold leading-tight tracking-[-0.01em] text-fg">{tenant.name}</h2>}
          linha={
            <>
              <Building2 aria-hidden />
              <span className="font-mono">{tenant.cnpj ? formatCnpj(tenant.cnpj) : tenant.slug}</span>
            </>
          }
          chips={
            <>
              {assinatura ? (
                <Selo tom={TOM_DA_ASSINATURA[assinatura.status]}>{SUBSCRIPTION_STATUS_LABEL[assinatura.status]}</Selo>
              ) : (
                <Selo tom="neutro">Sem assinatura</Selo>
              )}
              <ChipDestaque icone={<Package aria-hidden />}>{nomeDoPlano(assinatura?.plan.name ?? tenant.plan)}</ChipDestaque>
              {!tenant.active && <Selo tom="neutro">Inativo</Selo>}
            </>
          }
          acoes={
            <ul className="flex flex-col gap-1.5 text-fs-2 text-fg-secondary sm:items-end">
              <li className="inline-flex items-center gap-1.5">
                <Users size={14} className="text-fg-muted" aria-hidden />
                {plural(usuarios, "usuário", "usuários")}
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Building2 size={14} className="text-fg-muted" aria-hidden />
                {plural(empresas, "empresa ativa", "empresas ativas")}
              </li>
              <li className="inline-flex items-center gap-1.5">
                <Settings2 size={14} className="text-fg-muted" aria-hidden />
                {MODO_DO_WORKSPACE[tenant.managementMode]}
              </li>
            </ul>
          }
        />
      </div>

      <SecaoDeConfiguracao
        titulo="Acesso de Super Admins"
        descricao="Quem de outro workspace pode ver este, sem precisar de uma conta separada."
      >
        {/* O cartão é o do bloco (02/12/2026, melhoria-974): era um segundo
            cartão na coluna da direita, com o título e o parágrafo à esquerda. */}
          {otherSuperAdmins.length === 0 ? (
            <p className="text-fs-3 text-fg-muted">Não há Super Admins em outros workspaces.</p>
          ) : (
            <div className="divide-y divide-border">
              {otherSuperAdmins.map((u) => {
                const hasAccess = grantedIds.has(u.id);
                const toggleAction = hasAccess
                  ? revogarAcesso.bind(null, id, u.id)
                  : concederAcesso.bind(null, id, u.id);
                return (
                  <div key={u.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-fs-3 text-fg truncate">{u.name}</p>
                      <p className="text-fs-1 text-fg-muted truncate">{u.email}</p>
                    </div>
                    <ToggleAccessButton action={toggleAction} hasAccess={hasAccess} nome={u.name} />
                  </div>
                );
              })}
            </div>
          )}
      </SecaoDeConfiguracao>
    </PageContainer>
  );
}
