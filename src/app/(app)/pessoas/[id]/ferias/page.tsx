import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { PessoaBreadcrumb } from "@/components/pessoas/PessoaBreadcrumb";
import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { PageContainer } from "@/components/shared/PageContainer";
import { canManageSector, podeExcluir } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { AddFeriasForm } from "@/components/pessoas/AddFeriasForm";
import { FeriasRow } from "@/components/pessoas/FeriasRow";
import { formatCalendarDate } from "@/lib/format";
import { criarFerias, atualizarFerias, excluirFerias } from "./actions";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

export default async function FeriasPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: idDaRota } = await params;
  const { ctx, setor } = await abrirTelaDoModulo("dp_colaboradores");
  // A pessoa pelo uuid ou pelo id curto, /pessoas/pessoa-12/… (10/11/2026, pedido do Kauan).
  const { id, number: numeroDaPessoa } = await registroDaRota("pessoa", ctx.tenantId, idDaRota, "/ferias");
  const canEdit = canManageSector(ctx, setor);

  const prisma = getPrisma();
  const person = await prisma.person.findFirst({
    where: { id, type: "COLABORADOR", ...(await scopedPersonWhere(ctx)) },
    select: { id: true, name: true, isInternal: true },
  });
  if (!person) notFound();

  const vacations = await prisma.vacation.findMany({
    where: { tenantId: ctx.tenantId, personId: id },
    orderBy: { acquisitivePeriodStart: "desc" },
  });

  const criarFeriasAction = criarFerias.bind(null, id);

  return (
    <PageContainer>
      <PessoaBreadcrumb
        isInternal={person.isInternal}
        personId={id}
        numero={numeroDaPessoa}
        personName={person.name}
        atual="Férias"
        aba="trabalhista"
      />
      <PageHeader title="Férias" />

      <Card className="p-5">
        {vacations.length === 0 ? (
          <VazioDeSecao>Nenhuma férias programada ainda.</VazioDeSecao>
        ) : (
          <div>
            {vacations.map((v) => (
              <FeriasRow
                key={v.id}
                ferias={{
                  id: v.id,
                  status: v.status,
                  acquisitivePeriodLabel: `${formatCalendarDate(v.acquisitivePeriodStart)} — ${formatCalendarDate(v.acquisitivePeriodEnd)}`,
                  concessivePeriodLabel: v.concessivePeriodStart && v.concessivePeriodEnd
                    ? `${formatCalendarDate(v.concessivePeriodStart)} — ${formatCalendarDate(v.concessivePeriodEnd)}`
                    : null,
                  days: v.days,
                  // O gozo programado (auditoria de UX, 30/10/2026): a action
                  // gravava as datas e a ficha nunca as mostrava.
                  gozoLabel: v.startDate
                    ? `${formatCalendarDate(v.startDate)}${v.returnDate ? ` a ${formatCalendarDate(v.returnDate)}` : ""}`
                    : null,
                  inicioISO: v.startDate ? v.startDate.toISOString().slice(0, 10) : "",
                  retornoISO: v.returnDate ? v.returnDate.toISOString().slice(0, 10) : "",
                  isVencida: !!v.concessivePeriodEnd && v.concessivePeriodEnd < new Date() && !["CONCLUIDA", "CANCELADA"].includes(v.status),
                }}
                updateAction={atualizarFerias.bind(null, id, v.id)}
                removeAction={podeExcluir(ctx) ? excluirFerias.bind(null, id, v.id) : undefined}
                canManage={canEdit}
              />
            ))}
          </div>
        )}

        {canEdit && <AddFeriasForm action={criarFeriasAction} />}
      </Card>
    </PageContainer>
  );
}
