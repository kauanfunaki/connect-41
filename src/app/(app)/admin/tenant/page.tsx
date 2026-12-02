import { notFound } from "next/navigation";
import { Building2, FileSignature, Package, Palette } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Selo } from "@/components/ui/Selo";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { PageContainer } from "@/components/shared/PageContainer";
import { SecaoDeConfiguracao } from "@/components/configuracoes/SecaoDeConfiguracao";
import { CapaDePerfil, ChipDestaque } from "@/components/configuracoes/CapaDePerfil";
import { LogoDaEmpresa } from "@/components/admin/LogoDaEmpresa";
import { NomeDaEmpresa } from "@/components/admin/NomeDaEmpresa";
import { AssinaturaDoTenantForm } from "@/components/admin/AssinaturaDoTenantForm";
import { AparenciaDoPortalForm } from "@/components/admin/AparenciaDoPortalForm";
import { FALTA_ATUALIZAR_O_BANCO_DA_APARENCIA, lerAparencia } from "@/lib/aparencia/leitura";
import { AZUL_DO_CONNECT } from "@/lib/aparencia/paletas";
import { ContabilistaPadraoForm } from "@/components/admin/ContabilistaPadraoForm";
import { lerContabilistaPadrao } from "@/lib/empresas/contabilistaPadraoDb";
import { formatCnpj } from "@/lib/format";
import { SUBSCRIPTION_STATUS_LABEL } from "@/lib/subscription-labels";
import { TOM_DA_ASSINATURA, nomeDoPlano } from "@/lib/workspaces/rotulos";
import { atualizarAssinaturaDoTenant, atualizarDadosDoTenant, salvarAparencia, salvarContabilistaPadrao } from "./actions";

/**
 * A Empresa (tenant) como o perfil do escritório (Ajustes Gerais 6B, escolha
 * P4 · B1 do Kauan, 02/12/2026): a mesma capa do Meu perfil, com a faixa na cor
 * do escritório, a logo grande com a câmera (saiu de dentro da Aparência), o
 * nome com o lápis (abre nome e CNPJ), o CNPJ, a situação e o plano. Embaixo,
 * Assinatura (só o Super Admin), Aparência e Contabilista.
 */
export default async function TenantPage() {
  const ctx = await getAuthContext();
  if (!isFullWrite(ctx.role)) notFound();

  const prisma = getPrisma();
  const isSuperAdmin = ctx.role === "SUPER_ADMIN";
  // 02/12/2026 (MEL-944): o Horário da Agenda foi para Setores e módulos, junto
  // da Agenda e Meu dia, e o e-mail de envio (SMTP) para as Integrações. O plano
  // é o da assinatura, escolhido entre os de Planos — só o Super Admin os lê.
  const [tenant, leituraDaAparencia, contabilista, planos, assinatura] = await Promise.all([
    prisma.tenant.findFirst({ where: { id: ctx.tenantId } }),
    lerAparencia(ctx.tenantId),
    lerContabilistaPadrao(ctx.tenantId),
    isSuperAdmin
      ? prisma.subscriptionPlan.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, active: true } })
      : Promise.resolve([]),
    prisma.subscription.findUnique({ where: { tenantId: ctx.tenantId }, select: { planId: true, status: true, plan: { select: { name: true } } } }),
  ]);
  if (!tenant) notFound();

  return (
    <PageContainer>
      <PageHeader title="Empresa (tenant)" />

      <div className="mb-6">
        <CapaDePerfil
          cor={leituraDaAparencia.aparencia.corPrincipal ?? AZUL_DO_CONNECT}
          avatar={<LogoDaEmpresa tenantId={tenant.id} nome={tenant.name} logoUrl={tenant.logoUrl} />}
          titulo={<NomeDaEmpresa nome={tenant.name} cnpj={tenant.cnpj} slug={isSuperAdmin ? tenant.slug : null} salvar={atualizarDadosDoTenant} />}
          linha={
            <>
              <Building2 aria-hidden />
              {tenant.cnpj ? <span className="font-mono">{formatCnpj(tenant.cnpj)}</span> : <span className="text-fg-muted">Sem CNPJ</span>}
            </>
          }
          chips={
            <>
              <Selo tom={tenant.active ? "sucesso" : "neutro"}>{tenant.active ? "Ativo" : "Inativo"}</Selo>
              <ChipDestaque icone={<Package aria-hidden />}>{nomeDoPlano(assinatura?.plan.name ?? tenant.plan)}</ChipDestaque>
              {assinatura && assinatura.status !== "ACTIVE" && <Selo tom={TOM_DA_ASSINATURA[assinatura.status]}>{SUBSCRIPTION_STATUS_LABEL[assinatura.status]}</Selo>}
            </>
          }
        />
      </div>

      {/* Seções em duas colunas (escolha 1B dos Ajustes de 15/10): o título e o
          que a seção faz à esquerda, o cartão com os campos à direita. */}
      {isSuperAdmin && (
        <SecaoDeConfiguracao titulo="Assinatura" descricao="O plano do catálogo e se o workspace está ativo." icone={<Package />}>
          <Card className="p-6">
            <AssinaturaDoTenantForm
              action={atualizarAssinaturaDoTenant}
              planos={planos.map((p) => ({ id: p.id, nome: p.name, ativo: p.active }))}
              planId={assinatura?.planId ?? null}
              active={tenant.active}
            />
          </Card>
        </SecaoDeConfiguracao>
      )}

      {/* A aparência do portal (21/10/2026): a cor do escritório, uma cor por
          grupo de telas (no jeito do Omie) e o logo no menu. O `id` é o destino
          do link da Administração › Portal do cliente. */}
      <SecaoDeConfiguracao
        id="aparencia-do-portal"
        titulo="Aparência"
        descricao="A cor que os clientes do escritório veem no portal, e uma cor para cada grupo de telas — no portal e no Connect da equipe. A prévia mostra os dois temas antes de salvar."
        icone={<Palette />}
      >
        {leituraDaAparencia.situacao === "sem-tabela" && <Aviso tom="atencao">{FALTA_ATUALIZAR_O_BANCO_DA_APARENCIA}</Aviso>}
        {leituraDaAparencia.situacao === "erro" && (
          <Aviso>Não foi possível ler a aparência agora. Atualize a página em instantes antes de salvar.</Aviso>
        )}
        <Card className="p-6">
          <AparenciaDoPortalForm
            action={salvarAparencia}
            inicial={leituraDaAparencia.aparencia}
            escritorio={leituraDaAparencia.escritorio}
            bloqueado={leituraDaAparencia.situacao !== "ok"}
          />
        </Card>
      </SecaoDeConfiguracao>

      {/* O contabilista padrão (06/11/2026): vem preenchido no cadastro de
          empresa nova, na etapa SPED fiscal. Cada escritório configura o seu. */}
      <SecaoDeConfiguracao
        id="contabilista-padrao"
        titulo="Contabilista responsável"
        descricao="Quem assina o SPED das empresas que não têm um contabilista próprio no cadastro. Já vem preenchido em empresa nova."
        icone={<FileSignature />}
      >
        <Card className="p-6">
          <ContabilistaPadraoForm action={salvarContabilistaPadrao} valor={contabilista} />
        </Card>
      </SecaoDeConfiguracao>
    </PageContainer>
  );
}
