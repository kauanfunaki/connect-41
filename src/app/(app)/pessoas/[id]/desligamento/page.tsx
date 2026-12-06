import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { PessoaBreadcrumb } from "@/components/pessoas/PessoaBreadcrumb";
import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { PageContainer } from "@/components/shared/PageContainer";
import { canManageSector, podeExcluir } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { AddDesligamentoForm } from "@/components/pessoas/AddDesligamentoForm";
import { DesligamentoRow } from "@/components/pessoas/DesligamentoRow";
import { formatInstantDate } from "@/lib/format";
import { resumirConferencia } from "@/lib/rescisaoChecklist";
import { podeRegistrarDesligamento } from "@/lib/situacoesDoDP";
import { criarDesligamento, atualizarDesligamento, excluirDesligamento } from "./actions";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { endereco } from "@/lib/enderecoCurto";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

export default async function DesligamentoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: idDaRota } = await params;
  const { ctx, setor } = await abrirTelaDoModulo("dp_colaboradores");
  // A pessoa pelo uuid ou pelo id curto, /pessoas/pessoa-12/… (10/11/2026, pedido do Kauan).
  const { id, number: numeroDaPessoa } = await registroDaRota("pessoa", ctx.tenantId, idDaRota, "/desligamento");
  const fichaDaPessoa = endereco("pessoa", numeroDaPessoa);
  const canEdit = canManageSector(ctx, setor);

  const prisma = getPrisma();
  const person = await prisma.person.findFirst({
    where: { id, type: "COLABORADOR", ...(await scopedPersonWhere(ctx)) },
    select: { id: true, name: true, isInternal: true },
  });
  if (!person) notFound();

  const terminations = await prisma.termination.findMany({
    where: { tenantId: ctx.tenantId, personId: id },
    orderBy: { requestedAt: "desc" },
    include: { checks: { select: { itemKey: true, status: true } } },
  });

  const criarDesligamentoAction = criarDesligamento.bind(null, id);

  return (
    <PageContainer>
      <PessoaBreadcrumb
        isInternal={person.isInternal}
        personId={id}
        numero={numeroDaPessoa}
        personName={person.name}
        atual="Desligamento"
        aba="trabalhista"
      />
      <PageHeader title="Desligamento" />

      <Card className="p-5">
        {terminations.length === 0 ? (
          <VazioDeSecao>Nenhum desligamento registrado.</VazioDeSecao>
        ) : (
          <div>
            {terminations.map((t) => {
              const resumo = t.checks.length > 0 ? resumirConferencia(t.checks) : null;
              return (
                <DesligamentoRow
                  key={t.id}
                  desligamento={{
                    id: t.id,
                    type: t.type,
                    status: t.status,
                    reason: t.reason,
                    requestedAtLabel: formatInstantDate(t.requestedAt),
                    finalizedAtLabel: t.finalizedAt ? formatInstantDate(t.finalizedAt) : null,
                    conferencia: resumo
                      ? {
                          pendentes: resumo.pendentes,
                          divergentes: resumo.divergentes,
                          progressoPct: resumo.progressoPct,
                        }
                      : null,
                  }}
                  conferenciaHref={`${fichaDaPessoa}/desligamento/${t.id}/conferencia`}
                  updateAction={atualizarDesligamento.bind(null, id, t.id)}
                  removeAction={podeExcluir(ctx) ? excluirDesligamento.bind(null, id, t.id) : undefined}
                  canManage={canEdit}
                />
              );
            })}
          </div>
        )}

        {/* Só um desligamento em andamento bloqueia o próximo (05/10/2026) — o
            finalizado travava a pessoa recontratada para sempre. */}
        {canEdit && podeRegistrarDesligamento(terminations) && (
          <AddDesligamentoForm action={criarDesligamentoAction} />
        )}
      </Card>
    </PageContainer>
  );
}
