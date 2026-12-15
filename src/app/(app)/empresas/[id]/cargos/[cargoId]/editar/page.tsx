import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canWrite } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { CargoForm } from "@/components/empresas/CargoForm";
import { Card } from "@/components/ui/Card";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { PageHeader } from "@/components/ui/PageHeader";
import { atualizarCargo } from "../../actions";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { endereco } from "@/lib/enderecoCurto";

export default async function EditarCargoPage({
  params,
}: {
  params: Promise<{ id: string; cargoId: string }>;
}) {
  const { id: idDaRota, cargoId } = await params;
  const ctx = await getAuthContext();
  // A empresa pelo uuid ou pelo id curto, /empresas/empresa-301/… (10/11/2026, pedido do Kauan).
  const { id: companyId, number: numeroDaEmpresa } = await registroDaRota("empresa", ctx.tenantId, idDaRota, `/cargos/${cargoId}/editar`);
  const fichaDaEmpresa = endereco("empresa", numeroDaEmpresa);
  if (!canWrite(ctx.role)) notFound();

  const prisma = getPrisma();
  const company = await prisma.company.findFirst({
    where: { id: companyId, ...(await scopedCompanyWhere(ctx)) },
    select: { id: true, name: true },
  });
  if (!company) notFound();

  const cargo = await prisma.cargo.findFirst({ where: { id: cargoId, tenantId: ctx.tenantId, companyId } });
  if (!cargo) notFound();

  const podeSalario = await canViewSensitiveField(ctx, "SALARIO");

  // Famílias já em uso no tenant viram sugestão no campo — evita "Contábil" e
  // "Contabil" convivendo e quebrando o agrupamento da matriz.
  const familias = await prisma.cargo.findMany({
    where: { tenantId: ctx.tenantId, family: { not: null } },
    select: { family: true },
    distinct: ["family"],
    orderBy: { family: "asc" },
  });

  return (
    <PageContainer>
      <Breadcrumb
        items={[
          { label: "Empresas", href: "/empresas" },
          { label: company.name, href: `${fichaDaEmpresa}?tab=operations`, truncate: true },
          { label: "Cargos", href: `${fichaDaEmpresa}/cargos` },
          { label: "Editar" },
        ]}
      />

      <div className="mx-auto w-full max-w-[720px]">
        <PageHeader title="Editar cargo" subtitle={company.name} />
        <Card className="p-6">
          <CargoForm
            action={atualizarCargo}
            companyId={companyId}
            cancelHref={`${fichaDaEmpresa}/cargos`}
            comFaixaSalarial={podeSalario}
            familiasExistentes={familias.map((f) => f.family!).filter(Boolean)}
            defaultValues={{
              id: cargo.id,
              name: cargo.name,
              area: cargo.area ?? undefined,
              family: cargo.family ?? undefined,
              seniority: cargo.seniority ?? undefined,
              description: cargo.description ?? undefined,
              technicalRequirements: cargo.technicalRequirements ?? undefined,
              behavioralRequirements: cargo.behavioralRequirements ?? undefined,
              // A faixa só vai para o navegador de quem pode ver salário (BUG-1363).
              ...(podeSalario && {
                salaryRangeMin: cargo.salaryRangeMin?.toString(),
                salaryRangeMid: cargo.salaryRangeMid?.toString(),
                salaryRangeMax: cargo.salaryRangeMax?.toString(),
              }),
            }}
          />
        </Card>
      </div>
    </PageContainer>
  );
}
