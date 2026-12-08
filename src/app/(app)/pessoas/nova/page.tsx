import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { notFound } from "next/navigation";
import { Briefcase, Building2, ChevronRight } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { PageContainer } from "@/components/shared/PageContainer";
import { BackButton } from "@/components/shared/BackButton";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { PessoaForm } from "@/components/pessoas/PessoaForm";
import { criarPessoa } from "../actions";
import { getAuthContext, canWrite } from "@/lib/auth/context";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { podeNoModulo } from "@/lib/auth/modulo";
import { MODULO_DA_EQUIPE } from "@/lib/pessoas/equipe";
import { CAMPOS_DA_EMPRESA_NO_SELETOR } from "@/lib/empresas/opcoesDoSeletor";

// O tipo (interno x cliente) é escolhido ANTES do formulário: os dois pedem
// campos bem diferentes (colaborador tem CTPS, jornada e folha; contato de
// cliente não), e descobrir isso só no meio do preenchimento — via um checkbox
// perdido na primeira etapa — fazia todo mundo cadastrar tudo como a mesma
// coisa. Sem `tipo` na URL, a página é o seletor.
export default async function NovaPessoaPage({
  searchParams,
}: {
  searchParams: Promise<{ internal?: string; tipo?: string }>;
}) {
  const { internal, tipo } = await searchParams;
  const ctx = await getAuthContext();
  if (!canWrite(ctx.role)) notFound();

  // ?internal=1 continua valendo — é o link da aba "Internos" e de favoritos antigos.
  const kind = tipo === "interno" || internal === "1" ? "interno" : tipo === "cliente" ? "cliente" : null;
  // A equipe do escritório é do módulo dos Colaboradores (06/12/2026, MEL-1141).
  if (kind === "interno" && !(await podeNoModulo(ctx, MODULO_DA_EQUIPE, "agir"))) notFound();

  if (kind === null) {
    return (
      <PageContainer>
        <BackButton className="mb-3" />
        <PageHeader title="Nova pessoa" />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch">
          <TipoCard
            href="/pessoas/nova?tipo=interno"
            icon={<Briefcase size={20} />}
            title="Funcionário interno"
            description="Colaborador do escritório, com vínculo empregatício: admissão, jornada, CTPS, folha e conta de acesso ao Connect."
          />
          <TipoCard
            href="/pessoas/nova?tipo=cliente"
            icon={<Building2 size={20} />}
            title="Colaborador de cliente"
            description="Pessoa que trabalha numa empresa cliente. Entra nos Colaboradores do DP e alimenta admissão, férias e rescisão."
          />
        </div>
      </PageContainer>
    );
  }

  const prisma = getPrisma();
  const [companies, cargos, departments, canEditSensitive] = await Promise.all([
    prisma.company.findMany({
      where: { tenantId: ctx.tenantId, status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: CAMPOS_DA_EMPRESA_NO_SELETOR,
    }),
    prisma.cargo.findMany({
      where: { tenantId: ctx.tenantId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, companyId: true },
    }),
    prisma.department.findMany({
      where: { tenantId: ctx.tenantId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, companyId: true },
    }),
    canViewSensitiveField(ctx, "DADOS_BANCARIOS"),
  ]);

  return (
    <PageContainer>
      {/* Era a trilha copiada à mão (até 30/09). Desde 07/10/2026 (auditoria
          DRG-21) segue o tipo, como o `cancelHref` e a `PessoaBreadcrumb`: o
          colaborador de cliente mora no Recrutamento, não em Cadastros. */}
      <Breadcrumb
        items={
          kind === "interno"
            ? [{ label: "DP", href: "/pessoas" }, { label: "Quadro de pessoal", href: "/pessoas" }, { label: "Nova pessoa" }]
            : [
                { label: "DP", href: "/colaboradores-clientes" },
                { label: "Quadro de pessoal", href: "/colaboradores-clientes" },
                { label: "Novo colaborador" },
              ]
        }
      />

      <PageHeader title={kind === "interno" ? "Novo funcionário interno" : "Novo colaborador de cliente"} />

      <PessoaForm
        action={criarPessoa}
        cancelHref={kind === "interno" ? "/pessoas" : "/colaboradores-clientes"}
        companies={companies}
        cargos={cargos}
        departments={departments}
        canEditSensitive={canEditSensitive}
        defaultIsInternal={kind === "interno"}
      />
    </PageContainer>
  );
}

function TipoCard({
  href, icon, title, description,
}: {
  href: string;
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  // O cartão-atalho do app (`Card href`): borda azul, sobe 2px; título de
  // cartão em 14px (era 16px).
  return (
    <Card href={href} className="group flex flex-col gap-2 h-full p-5">
      <span className="inline-flex w-10 h-10 rounded-lg bg-brand-subtle text-brand items-center justify-center">
        {icon}
      </span>
      <span className="flex items-center gap-1 text-card-title font-semibold text-fg">
        {title}
        <ChevronRight size={16} className="text-fg-muted group-hover:text-brand group-hover:translate-x-0.5 transition-all" />
      </span>
      <span className="text-helper text-fg-muted leading-relaxed">{description}</span>
    </Card>
  );
}
