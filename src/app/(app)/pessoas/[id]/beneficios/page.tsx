import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { PessoaBreadcrumb } from "@/components/pessoas/PessoaBreadcrumb";
import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { PageContainer } from "@/components/shared/PageContainer";
import { canManageSector, podeExcluir } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { AddBeneficioForm } from "@/components/pessoas/AddBeneficioForm";
import { BeneficioRow } from "@/components/pessoas/BeneficioRow";
import { formatCalendarDate } from "@/lib/format";
import { vincularBeneficio, atualizarBeneficioAssignment, removerBeneficioAssignment } from "./actions";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

export default async function BeneficiosPessoaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: idDaRota } = await params;
  const { ctx, setor } = await abrirTelaDoModulo("dp_colaboradores");
  // A pessoa pelo uuid ou pelo id curto, /pessoas/pessoa-12/… (10/11/2026, pedido do Kauan).
  const { id, number: numeroDaPessoa } = await registroDaRota("pessoa", ctx.tenantId, idDaRota, "/beneficios");
  const canEdit = canManageSector(ctx, setor);

  const prisma = getPrisma();
  const person = await prisma.person.findFirst({
    where: { id, type: "COLABORADOR", ...(await scopedPersonWhere(ctx)) },
    select: { id: true, name: true, isInternal: true, currentCompanyId: true },
  });
  if (!person) notFound();

  const [beneficios, beneficiosDisponiveis] = await Promise.all([
    prisma.benefitAssignment.findMany({
      where: { tenantId: ctx.tenantId, personId: id },
      orderBy: { startDate: "desc" },
      include: { benefit: { select: { name: true } } },
    }),
    person.currentCompanyId
      ? prisma.benefitCatalog.findMany({
          where: { tenantId: ctx.tenantId, companyId: person.currentCompanyId, active: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
  ]);

  const vincularBeneficioAction = vincularBeneficio.bind(null, id);

  return (
    <PageContainer>
      <PessoaBreadcrumb
        isInternal={person.isInternal}
        personId={id}
        numero={numeroDaPessoa}
        personName={person.name}
        atual="Benefícios"
        aba="vinculo"
      />
      <PageHeader title="Benefícios" />

      <Card className="p-5">
        {beneficios.length === 0 ? (
          <VazioDeSecao>Nenhum benefício vinculado ainda.</VazioDeSecao>
        ) : (
          <div>
            {beneficios.map((b) => (
              <BeneficioRow
                key={b.id}
                beneficio={{
                  id: b.id,
                  benefitName: b.benefit.name,
                  status: b.status,
                  companyValue: b.companyValue?.toString() ?? null,
                  discountValue: b.discountValue?.toString() ?? null,
                  startDateLabel: formatCalendarDate(b.startDate),
                  endDateLabel: b.endDate ? formatCalendarDate(b.endDate) : null,
                }}
                updateAction={atualizarBeneficioAssignment.bind(null, id, b.id)}
                removeAction={podeExcluir(ctx) ? removerBeneficioAssignment.bind(null, id, b.id) : undefined}
                canManage={canEdit}
              />
            ))}
          </div>
        )}

        {canEdit && <AddBeneficioForm action={vincularBeneficioAction} beneficios={beneficiosDisponiveis} />}
      </Card>
    </PageContainer>
  );
}
