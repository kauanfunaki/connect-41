import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { PessoaBreadcrumb } from "@/components/pessoas/PessoaBreadcrumb";
import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { PageContainer } from "@/components/shared/PageContainer";
import { canManageSector, podeExcluir } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { AddEscalaForm } from "@/components/pessoas/AddEscalaForm";
import { EscalaRow } from "@/components/pessoas/EscalaRow";
import { formatCalendarDate } from "@/lib/format";
import { criarEscala, atualizarEscala, excluirEscala } from "./actions";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

export default async function EscalaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: idDaRota } = await params;
  const { ctx, setor } = await abrirTelaDoModulo("dp_escalas");
  // A pessoa pelo uuid ou pelo id curto, /pessoas/pessoa-12/… (10/11/2026, pedido do Kauan).
  const { id, number: numeroDaPessoa } = await registroDaRota("pessoa", ctx.tenantId, idDaRota, "/escala");
  const canEdit = canManageSector(ctx, setor);

  const prisma = getPrisma();
  const person = await prisma.person.findFirst({
    where: { id, type: "COLABORADOR", ...(await scopedPersonWhere(ctx)) },
    select: { id: true, name: true, isInternal: true, currentCompanyId: true },
  });
  if (!person) notFound();

  const [escala, turnosDisponiveis] = await Promise.all([
    prisma.scheduleEntry.findMany({
      where: { tenantId: ctx.tenantId, personId: id },
      orderBy: { date: "desc" },
      include: { shift: { select: { name: true } } },
    }),
    person.currentCompanyId
      ? prisma.workShift.findMany({
          where: { tenantId: ctx.tenantId, companyId: person.currentCompanyId, active: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
  ]);

  const criarEscalaAction = criarEscala.bind(null, id);

  return (
    <PageContainer>
      <PessoaBreadcrumb
        empresaId={person.currentCompanyId}
        isInternal={person.isInternal}
        personId={id}
        numero={numeroDaPessoa}
        personName={person.name}
        atual="Escala de trabalho"
        aba="vinculo"
      />
      <PageHeader title="Escala de trabalho" />

      <Card className="p-5">
        {escala.length === 0 ? (
          <VazioDeSecao>Nenhuma escala montada ainda.</VazioDeSecao>
        ) : (
          <div>
            {escala.map((e) => (
              <EscalaRow
                key={e.id}
                escala={{
                  id: e.id,
                  dateLabel: formatCalendarDate(e.date),
                  shiftName: e.shift?.name ?? null,
                  dayOff: e.dayOff,
                  isHoliday: e.isHoliday,
                  status: e.status,
                }}
                updateAction={atualizarEscala.bind(null, id, e.id)}
                removeAction={podeExcluir(ctx) ? excluirEscala.bind(null, id, e.id) : undefined}
                canManage={canEdit}
              />
            ))}
          </div>
        )}

        {canEdit && <AddEscalaForm action={criarEscalaAction} shifts={turnosDisponiveis} />}
      </Card>
    </PageContainer>
  );
}
