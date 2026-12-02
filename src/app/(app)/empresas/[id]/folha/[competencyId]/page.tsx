import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Aviso } from "@/components/ui/Aviso";
import { Contador } from "@/components/ui/Contador";
import { PageHeader } from "@/components/ui/PageHeader";
import { notFound } from "next/navigation";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canWrite, podeExcluir } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { DeleteButton } from "@/components/pessoas/DeleteButton";
import { lancarEvento, atualizarStatusLancamento, excluirLancamento, importarFolhaCsv } from "./actions";
import { atualizarStatusCompetencia, excluirCompetencia } from "../actions";
import { LancarEventoForm } from "@/components/folha/LancarEventoForm";
import { ImportarFolhaCsvForm } from "@/components/folha/ImportarFolhaCsvForm";
import { PayrollEntryRow } from "@/components/folha/PayrollEntryRow";
import { CompetenciaStatusForm } from "@/components/folha/CompetenciaStatusForm";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { detectPayrollAnomalies } from "@/lib/payrollAnomalies";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { endereco } from "@/lib/enderecoCurto";

const MONTH_LABEL = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

export default async function CompetenciaPage({
  params,
}: {
  params: Promise<{ id: string; competencyId: string }>;
}) {
  const { id: idDaRota, competencyId } = await params;
  const ctx = await getAuthContext();
  // A empresa pelo uuid ou pelo id curto, /empresas/empresa-301/… (10/11/2026, pedido do Kauan).
  const { id: companyId, number: numeroDaEmpresa } = await registroDaRota("empresa", ctx.tenantId, idDaRota, `/folha/${competencyId}`);
  const fichaDaEmpresa = endereco("empresa", numeroDaEmpresa);
  const canManage = canWrite(ctx.role);
  const canViewPayroll = await canViewSensitiveField(ctx, "SALARIO");

  const prisma = getPrisma();
  const company = await prisma.company.findFirst({
    where: { id: companyId, ...(await scopedCompanyWhere(ctx)) },
    select: { id: true, name: true },
  });
  if (!company) notFound();
  if (!canViewPayroll) notFound();

  const competencia = await prisma.payrollCompetency.findFirst({
    where: { id: competencyId, tenantId: ctx.tenantId, companyId },
    include: {
      entries: {
        orderBy: { createdAt: "asc" },
        include: { person: { select: { id: true, name: true } } },
      },
    },
  });
  if (!competencia) notFound();

  const anomalies = await detectPayrollAnomalies({
    tenantId: ctx.tenantId,
    companyId,
    competencyId,
  });

  const linkedPersonIds = new Set(competencia.entries.map((e) => e.personId));
  const colaboradores = await prisma.person.findMany({
    where: { tenantId: ctx.tenantId, type: "COLABORADOR", active: true, currentCompanyId: companyId, id: { notIn: [...linkedPersonIds] } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  const deleteAction = excluirCompetencia.bind(null, companyId, competencyId);
  const lancarEventoAction = lancarEvento.bind(null, companyId, competencyId);
  const importarCsvAction = importarFolhaCsv.bind(null, companyId, competencyId);
  const atualizarStatusAction = atualizarStatusCompetencia.bind(null, companyId, competencyId);

  return (
    <PageContainer>
      <Breadcrumb
        items={[
          { label: "Cadastros", href: "/empresas" },
          { label: "Empresas", href: "/empresas" },
          { label: company.name, href: `${fichaDaEmpresa}?tab=operations`, truncate: true },
          { label: "Folha", href: `${fichaDaEmpresa}/folha` },
          { label: `${MONTH_LABEL[competencia.month - 1]}/${competencia.year}` },
        ]}
      />

      <PageHeader
        title={<>{MONTH_LABEL[competencia.month - 1]}/{competencia.year} — {company.name}</>}
        action={<>{canManage && podeExcluir(ctx) && <DeleteButton action={deleteAction} nome={`competência ${MONTH_LABEL[competencia.month - 1]}/${competencia.year}`} />}</>}
      />
      {canManage && (
        <div className="mb-4">
          <CompetenciaStatusForm action={atualizarStatusAction} currentStatus={competencia.status} />
        </div>
      )}

      {/* No `Aviso` de atenção (15/10/2026), como os pontos de atenção de Cargos e
          salários: era uma caixa de borda âmbar feita à mão. */}
      {anomalies.length > 0 && (
        <Aviso tom="atencao" icone={<AlertTriangle />} className="mb-4">
          <h2 className="font-semibold mb-1.5">Conferência assistida</h2>
          <div className="divide-y divide-warning/20">
            {anomalies.map((a, idx) => (
              <div key={`${a.personId}-${a.kind}-${idx}`} className="py-1.5">
                <p className="text-fg">
                  <Link href={`/pessoas/${a.personId}`} className="text-brand hover:underline">{a.personName}</Link>
                  {" — "}{a.detail}
                </p>
              </div>
            ))}
          </div>
        </Aviso>
      )}

      <Card className="p-5">
        {/* A contagem ao lado do título do bloco, e não no subtítulo da tela (02/12/2026, melhoria-975). */}
        <h2 className="mb-3 flex items-center gap-2 text-card-title font-semibold text-fg">
          Lançamentos
          <Contador valor={competencia.entries.length} teto={999} />
        </h2>

        {competencia.entries.length === 0 ? (
          <p className="text-fs-3 text-fg-muted mb-3">Nenhum lançamento ainda.</p>
        ) : (
          <div className="mb-3">
            {competencia.entries.map((e) => (
              <PayrollEntryRow
                key={e.id}
                entry={{
                  id: e.id,
                  personId: e.person.id,
                  personName: e.person.name,
                  grossSalary: e.grossSalary.toString(),
                  status: e.status,
                }}
                updateAction={atualizarStatusLancamento.bind(null, companyId, competencyId, e.id)}
                removeAction={podeExcluir(ctx) ? excluirLancamento.bind(null, companyId, competencyId, e.id) : undefined}
                canManage={canManage}
              />
            ))}
          </div>
        )}

        {canManage && <LancarEventoForm action={lancarEventoAction} colaboradores={colaboradores} />}
        {canManage && <ImportarFolhaCsvForm action={importarCsvAction} />}
      </Card>
    </PageContainer>
  );
}
