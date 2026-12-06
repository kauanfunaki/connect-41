import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { PessoaBreadcrumb } from "@/components/pessoas/PessoaBreadcrumb";
import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { PageContainer } from "@/components/shared/PageContainer";
import { canManageSector, podeExcluir } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { AddAfastamentoForm } from "@/components/pessoas/AddAfastamentoForm";
import { AfastamentoRow } from "@/components/pessoas/AfastamentoRow";
import { formatCalendarDate } from "@/lib/format";
import { criarAfastamento, atualizarAfastamento, excluirAfastamento } from "./actions";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

export default async function AfastamentosPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: idDaRota } = await params;
  const { ctx, setor } = await abrirTelaDoModulo("dp_afastamentos");
  // A pessoa pelo uuid ou pelo id curto, /pessoas/pessoa-12/… (10/11/2026, pedido do Kauan).
  const { id, number: numeroDaPessoa } = await registroDaRota("pessoa", ctx.tenantId, idDaRota, "/afastamentos");
  const canEdit = canManageSector(ctx, setor);
  const canViewMedical = await canViewSensitiveField(ctx, "DADOS_MEDICOS");

  const prisma = getPrisma();
  const person = await prisma.person.findFirst({
    where: { id, type: "COLABORADOR", ...(await scopedPersonWhere(ctx)) },
    select: { id: true, name: true, isInternal: true },
  });
  if (!person) notFound();

  const absences = await prisma.absence.findMany({
    where: { tenantId: ctx.tenantId, personId: id },
    orderBy: { startDate: "desc" },
  });

  const criarAfastamentoAction = criarAfastamento.bind(null, id);

  return (
    <PageContainer>
      <PessoaBreadcrumb
        isInternal={person.isInternal}
        personId={id}
        numero={numeroDaPessoa}
        personName={person.name}
        atual="Afastamentos"
        aba="trabalhista"
      />
      <PageHeader title="Afastamentos e atestados" />

      <Card className="p-5">
        {absences.length === 0 ? (
          <VazioDeSecao>Nenhum afastamento registrado ainda.</VazioDeSecao>
        ) : (
          <div>
            {absences.map((a) => (
              <AfastamentoRow
                key={a.id}
                afastamento={{
                  id: a.id,
                  type: a.type,
                  status: a.status,
                  startDateLabel: formatCalendarDate(a.startDate),
                  returnDateLabel: a.returnDate ? formatCalendarDate(a.returnDate) : null,
                  lostDays: a.lostDays,
                  reason: a.reason,
                }}
                updateAction={atualizarAfastamento.bind(null, id, a.id)}
                removeAction={podeExcluir(ctx) ? excluirAfastamento.bind(null, id, a.id) : undefined}
                canManage={canEdit}
                canViewMedical={canViewMedical}
              />
            ))}
          </div>
        )}

        {canEdit && <AddAfastamentoForm action={criarAfastamentoAction} canEditMedical={canViewMedical} />}
      </Card>
    </PageContainer>
  );
}
