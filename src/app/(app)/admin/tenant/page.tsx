import { notFound } from "next/navigation";
import { Building2, FileSignature, Palette } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { TenantForm } from "@/components/admin/TenantForm";
import { PageContainer } from "@/components/shared/PageContainer";
import { SecaoDeConfiguracao } from "@/components/configuracoes/SecaoDeConfiguracao";
import { AparenciaDoPortalForm } from "@/components/admin/AparenciaDoPortalForm";
import { FALTA_ATUALIZAR_O_BANCO_DA_APARENCIA, lerAparencia } from "@/lib/aparencia/leitura";
import { ContabilistaPadraoForm } from "@/components/admin/ContabilistaPadraoForm";
import { lerContabilistaPadrao } from "@/lib/empresas/contabilistaPadraoDb";
import { atualizarTenant, salvarAparencia, salvarContabilistaPadrao } from "./actions";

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
    isSuperAdmin ? prisma.subscription.findUnique({ where: { tenantId: ctx.tenantId }, select: { planId: true } }) : Promise.resolve(null),
  ]);
  if (!tenant) notFound();

  return (
    <PageContainer>
      <PageHeader
        title="Empresa (tenant)"
      />

      {/* Seções em duas colunas (escolha 1B dos Ajustes de 15/10): o título e o
          que a seção faz à esquerda, o cartão com os campos à direita. Era uma
          coluna de 720px presa à esquerda, com o resto da tela vazio. */}
      <SecaoDeConfiguracao
        titulo="Dados do escritório"
        descricao="Nome e CNPJ como aparecem nos documentos e no portal."
        icone={<Building2 />}
      >
        <Card className="p-6">
          <TenantForm
            action={atualizarTenant}
            isSuperAdmin={isSuperAdmin}
            planos={planos.map((p) => ({ id: p.id, nome: p.name, ativo: p.active }))}
            defaultValues={{
              name: tenant.name,
              cnpj: tenant.cnpj ?? undefined,
              slug: tenant.slug,
              planId: assinatura?.planId ?? null,
              active: tenant.active,
            }}
          />
        </Card>
      </SecaoDeConfiguracao>

      {/* A aparência do portal (21/10/2026): a cor do escritório, uma cor por
          grupo de telas (no jeito do Omie) e o logo. O `id` é o destino do
          link da Administração › Portal do cliente. */}
      <SecaoDeConfiguracao
        id="aparencia-do-portal"
        titulo="Aparência"
        descricao="A cor e o logo que os clientes do escritório veem no portal, e uma cor para cada grupo de telas — no portal e no Connect da equipe. A prévia mostra os dois temas antes de salvar."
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
            tenantId={ctx.tenantId}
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
