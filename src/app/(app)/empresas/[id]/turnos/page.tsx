import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { notFound } from "next/navigation";
import { Clock, Plus } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canWrite, podeExcluir } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { AcoesDoCadastro } from "@/components/empresas/AcoesDoCadastro";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { PageHeader } from "@/components/ui/PageHeader";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { EmptyState } from "@/components/ui/EmptyState";
import { PainelDeCadastro } from "@/components/admin/PainelDeCadastro";
import { WorkShiftForm } from "@/components/empresas/WorkShiftForm";
import { excluirTurno, criarTurno, atualizarTurno } from "./actions";
import { registroDaRota } from "@/lib/enderecoCurtoServidor";
import { endereco } from "@/lib/enderecoCurto";

export default async function TurnosPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ novo?: string; editar?: string }>;
}) {
  const { id: idDaRota } = await params;
  // Criar e editar no painel ao lado (lote 5, 28/10/2026) — ver `PainelDeCadastro`.
  const { novo, editar } = await searchParams;
  const ctx = await getAuthContext();
  // A empresa pelo uuid ou pelo id curto, /empresas/empresa-301/… (10/11/2026, pedido do Kauan).
  const { id: companyId, number: numeroDaEmpresa } = await registroDaRota("empresa", ctx.tenantId, idDaRota, "/turnos", { novo, editar });
  const fichaDaEmpresa = endereco("empresa", numeroDaEmpresa);
  const canManage = canWrite(ctx.role);

  const prisma = getPrisma();
  const company = await prisma.company.findFirst({
    where: { id: companyId, ...(await scopedCompanyWhere(ctx)) },
    select: { id: true, name: true },
  });
  if (!company) notFound();

  const turnos = await prisma.workShift.findMany({
    where: { tenantId: ctx.tenantId, companyId },
    orderBy: { name: "asc" },
  });

  const listaHref = `${fichaDaEmpresa}/turnos`;
  const novoHref = `${listaHref}?novo=1`;
  const emEdicao = canManage && editar ? turnos.find((x) => x.id === editar) : undefined;

  return (
    <PageContainer>
      <Breadcrumb
        items={[
          { label: "Cadastros", href: "/empresas" },
          { label: "Empresas", href: "/empresas" },
          { label: company.name, href: `${fichaDaEmpresa}?tab=operations`, truncate: true },
          { label: "Turnos" },
        ]}
      />

      <PageHeader
        title="Turnos"
        action={
          canManage && (
            <Button
              href={novoHref}
              variant="primary"
            >
              <Plus size={14} /> Novo turno
            </Button>
          )
        }
      />

      {turnos.length === 0 ? (
        <Card>
          {/* Sem repetir o "Novo turno": ele mora no cabeçalho, e o texto diz onde (P19, 15/10/2026). */}
          <EmptyState
            icon={<Clock />}
            title="Nenhum turno cadastrado"
            description={
              canManage
                ? "Use “+ Novo turno”, no alto da tela, para cadastrar os turnos de trabalho desta empresa, vincular colaboradores e organizar a escala."
                : "Os turnos desta empresa aparecem aqui quando forem cadastrados."
            }
          />
        </Card>
      ) : (
        <CascoDaTabela contagem={contarItens(turnos.length, "turno", "turnos")}>
        <div className="c41-casco-lista bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] divide-y divide-border">
          {turnos.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <p className="text-fs-3 text-fg font-medium">{t.name}</p>
                <p className="text-fs-2 text-fg-muted">{t.startTime} — {t.endTime}</p>
              </div>
              {canManage && (
                <AcoesDoCadastro editarHref={`${listaHref}?editar=${t.id}`} excluir={podeExcluir(ctx) ? excluirTurno.bind(null, t.id, companyId) : undefined} nome={t.name} />
              )}
            </div>
          ))}
        </div>
        </CascoDaTabela>
      )}
      {canManage && novo === "1" && (
        <PainelDeCadastro titulo="Novo turno" voltarPara={listaHref}>
          <WorkShiftForm action={criarTurno} companyId={companyId} cancelHref={listaHref} />
        </PainelDeCadastro>
      )}
      {emEdicao && (
        <PainelDeCadastro titulo="Editar turno" voltarPara={listaHref}>
          <WorkShiftForm key={emEdicao.id} action={atualizarTurno} companyId={companyId} cancelHref={listaHref} defaultValues={{ id: emEdicao.id, name: emEdicao.name, startTime: emEdicao.startTime, endTime: emEdicao.endTime }} />
        </PainelDeCadastro>
      )}
    </PageContainer>
  );
}
