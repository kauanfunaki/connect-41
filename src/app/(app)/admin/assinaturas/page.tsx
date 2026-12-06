import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Ban, Building2, CircleCheck, CircleDashed, Hourglass, OctagonAlert, Receipt } from "lucide-react";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { PainelDasAssinaturas, type PlanoParaEscolher } from "@/components/admin/assinaturas/PainelDasAssinaturas";
import { hojeIso } from "@/lib/datas/calendario";
import {
  ACOES_DO_HISTORICO,
  botoesDeSituacao,
  contarSituacoes,
  historicoDaAssinatura,
  lerFiltroDeSituacao,
  totaisDasAssinaturas,
  type EntradaDoHistorico,
  type FiltroDeSituacao,
  type LinhaDaAssinatura,
  type LinhaDoLog,
} from "@/lib/assinaturas/painel";

/** O ícone de cada aba de situação (a aba sempre tem o seu, 29/10/2026). */
const ICONE_DA_SITUACAO: Record<FiltroDeSituacao, React.ReactNode> = {
  todas: <Building2 size={14} aria-hidden />,
  ACTIVE: <CircleCheck size={14} aria-hidden />,
  TRIAL: <Hourglass size={14} aria-hidden />,
  PAST_DUE: <OctagonAlert size={14} aria-hidden />,
  CANCELED: <Ban size={14} aria-hidden />,
  SEM: <CircleDashed size={14} aria-hidden />,
};

/** Quantas linhas da Auditoria a tela lê para o histórico — sobra para anos de uso. */
const LIMITE_DO_HISTORICO = 3000;

/**
 * O histórico das assinaturas, tirado da Auditoria: cada "Salvar" grava ali o
 * plano, a situação e o modo como ficaram. A linha da Auditoria é gravada no
 * escritório de quem agiu (o Super Admin pode estar dentro de qualquer um),
 * então a busca passa por todos — `tenantId in (…)` usa o índice
 * (tenantId, entityType, entityId). Nunca derruba a tela: sem leitura, a tela
 * abre sem histórico.
 */
async function lerHistoricos(tenantIds: string[], nomeDoPlano: (id: string) => string | undefined): Promise<Map<string, EntradaDoHistorico[]>> {
  const porAssinatura = new Map<string, LinhaDoLog[]>();
  try {
    const linhas = await getPrisma().auditLog.findMany({
      where: { tenantId: { in: tenantIds }, entityType: "Subscription", action: { in: [...ACOES_DO_HISTORICO] } },
      orderBy: { createdAt: "desc" },
      take: LIMITE_DO_HISTORICO,
      select: { entityId: true, action: true, metadata: true, createdAt: true, actorName: true, user: { select: { name: true } } },
    });
    for (const l of linhas) {
      if (!l.entityId) continue;
      const lista = porAssinatura.get(l.entityId) ?? [];
      lista.push({ action: l.action, metadata: l.metadata, createdAt: l.createdAt, quem: l.actorName ?? l.user?.name ?? null });
      porAssinatura.set(l.entityId, lista);
    }
  } catch (err) {
    console.error("[assinaturas] histórico", err);
  }
  return new Map([...porAssinatura].map(([tenantId, linhas]) => [tenantId, historicoDaAssinatura(linhas, nomeDoPlano)]));
}

// Escolha A do Kauan (14/10/2026): números no topo, botões de situação com a
// contagem, a tabela com selos e "renova em X dias", e o Editar num painel ao
// lado, com o histórico. Era uma lista de linhas em texto cinza. Só o Super
// Admin — as regras de salvar são as de antes (actions.ts).
//
// O recorte por situação virou aba com a contagem, logo abaixo do título
// (06/12/2026, D8 da varredura de design, MEL-1083): era uma fileira de pílulas
// junto da lista, que se lia como mais um filtro. A aba vai no endereço
// (`?situacao=`), como nos Chamados e nas Transferências.
export default async function AssinaturasPage({ searchParams }: { searchParams: Promise<{ situacao?: string }> }) {
  const ctx = await getAuthContext();
  if (ctx.role !== "SUPER_ADMIN") notFound();

  const prisma = getPrisma();
  const [tenants, plans, userCounts] = await Promise.all([
    prisma.tenant.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, logoUrl: true, managementMode: true, subscription: true },
    }),
    prisma.subscriptionPlan.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, managementMode: true, billingType: true, basePrice: true, pricePerUser: true, active: true },
    }),
    prisma.user.groupBy({ by: ["tenantId"], where: { active: true }, _count: { _all: true } }),
  ]);

  const activeUsersByTenant = new Map(userCounts.map((u) => [u.tenantId, u._count._all]));
  const planoPorId = new Map(plans.map((p) => [p.id, p]));
  const historicos = await lerHistoricos(
    tenants.map((t) => t.id),
    (id) => planoPorId.get(id)?.name,
  );

  const linhas: LinhaDaAssinatura[] = tenants.map((t) => {
    const s = t.subscription;
    const plano = s ? planoPorId.get(s.planId) : undefined;
    return {
      tenantId: t.id,
      nome: t.name,
      logoUrl: t.logoUrl,
      modo: t.managementMode,
      usuariosAtivos: activeUsersByTenant.get(t.id) ?? 0,
      assinatura: s
        ? {
            planId: s.planId,
            plano: plano
              ? {
                  id: plano.id,
                  nome: plano.name,
                  cobranca: plano.billingType,
                  valorMensal: Number(plano.basePrice),
                  valorPorUsuario: Number(plano.pricePerUser ?? 0),
                }
              : null,
            status: s.status,
            seatLimit: s.seatLimit,
            inicio: s.startedAt.toISOString(),
            renovacao: s.currentPeriodEnd ? s.currentPeriodEnd.toISOString().slice(0, 10) : null,
            implantacaoValor: s.setupFeeAmount?.toString() ?? null,
            implantacaoPagaEm: s.setupFeePaidAt?.toISOString() ?? null,
            notes: s.notes,
          }
        : null,
    };
  });

  // Na escolha do plano: os ativos, mais o que o cliente já usa mesmo inativo —
  // sem ele, o campo abria vazio e salvar trocava o plano sem ninguém pedir.
  const emUso = new Set(tenants.map((t) => t.subscription?.planId).filter(Boolean));
  const contagem = contarSituacoes(linhas);
  const situacao = lerFiltroDeSituacao((await searchParams).situacao, contagem);
  const abas = botoesDeSituacao(contagem).map((b) => ({
    chave: b.filtro,
    rotulo: b.rotulo,
    href: b.filtro === "todas" ? "/admin/assinaturas" : `/admin/assinaturas?situacao=${b.filtro}`,
    icone: ICONE_DA_SITUACAO[b.filtro],
    contagem: b.n,
  }));

  const planosParaEscolher: PlanoParaEscolher[] = plans
    .filter((p) => p.active || emUso.has(p.id))
    .map((p) => ({ id: p.id, nome: p.name, ativo: p.active }));

  return (
    <PageContainer>
      <PageHeader
        title="Assinaturas"
        action={
          <Button href="/admin/planos" variant="secondary">
            <Receipt size={14} /> Planos
          </Button>
        }
      />

      {tenants.length === 0 ? (
        <Card>
          <EmptyState icon={<Building2 />} title="Nenhum escritório cadastrado" />
        </Card>
      ) : (
        <>
          <AbasDeLink aria-label="Assinaturas por situação" ativa={situacao} abas={abas} />
          <PainelDasAssinaturas
            filtro={situacao}
            linhas={linhas}
            totais={totaisDasAssinaturas(linhas)}
            planos={planosParaEscolher}
            historicos={Object.fromEntries(historicos)}
            hoje={hojeIso()}
          />
        </>
      )}
    </PageContainer>
  );
}
