import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { PessoaBreadcrumb } from "@/components/pessoas/PessoaBreadcrumb";
import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { PageContainer } from "@/components/shared/PageContainer";
import { canManageSector, podeExcluir } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { AddHoraExtraForm } from "@/components/pessoas/AddHoraExtraForm";
import { HoraExtraRow } from "@/components/pessoas/HoraExtraRow";
import { formatCalendarDate } from "@/lib/format";
import { criarHoraExtra, atualizarHoraExtra, excluirHoraExtra } from "./actions";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

export default async function HorasExtrasPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: idDaRota } = await params;
  const { ctx, setor } = await abrirTelaDoModulo("dp_horas_extras");
  // A pessoa pelo uuid ou pelo id curto, /pessoas/pessoa-12/… (10/11/2026, pedido do Kauan).
  const { id, number: numeroDaPessoa } = await registroDaRota("pessoa", ctx.tenantId, idDaRota, "/horas-extras");
  const canEdit = canManageSector(ctx, setor);

  const prisma = getPrisma();
  const person = await prisma.person.findFirst({
    where: { id, type: "COLABORADOR", ...(await scopedPersonWhere(ctx)) },
    select: { id: true, name: true, isInternal: true, currentCompanyId: true },
  });
  if (!person) notFound();

  const overtimeEntries = await prisma.overtimeEntry.findMany({
    where: { tenantId: ctx.tenantId, personId: id },
    orderBy: { date: "desc" },
  });

  const criarHoraExtraAction = criarHoraExtra.bind(null, id);

  return (
    <PageContainer>
      <PessoaBreadcrumb
        empresaId={person.currentCompanyId}
        isInternal={person.isInternal}
        personId={id}
        numero={numeroDaPessoa}
        personName={person.name}
        atual="Horas extras"
        aba="trabalhista"
      />
      <PageHeader title="Horas extras" />

      <Card className="p-5">
        {overtimeEntries.length === 0 ? (
          <VazioDeSecao>Nenhum lançamento de horas extras ainda.</VazioDeSecao>
        ) : (
          <div>
            {overtimeEntries.map((o) => (
              <HoraExtraRow
                key={o.id}
                entry={{
                  id: o.id,
                  dateLabel: formatCalendarDate(o.date),
                  dayType: o.dayType,
                  overtimeHours: o.overtimeHours?.toString() ?? null,
                  status: o.status,
                  justification: o.justification,
                }}
                updateAction={atualizarHoraExtra.bind(null, id, o.id)}
                removeAction={podeExcluir(ctx) ? excluirHoraExtra.bind(null, id, o.id) : undefined}
                canManage={canEdit}
              />
            ))}
          </div>
        )}

        {canEdit && <AddHoraExtraForm action={criarHoraExtraAction} />}
      </Card>
    </PageContainer>
  );
}
