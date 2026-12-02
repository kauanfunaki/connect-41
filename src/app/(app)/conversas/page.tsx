import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { MessageCircle, Gauge, ClipboardCheck, PenLine, Timer } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { getAuthContext, isFullAccess, canViewSector } from "@/lib/auth/context";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { configDoAtendimento } from "@/lib/atendimento/contexto";
import { chaveDoCard } from "@/lib/atendimento/avaliacao";
import { MODULO_DA_AVALIACAO } from "@/lib/atendimento/avaliacaoServidor";
import { formatInstantDate, formatarNumero } from "@/lib/format";
import { PageContainer } from "@/components/shared/PageContainer";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { EmptyState } from "@/components/ui/EmptyState";
import { AgentCard } from "@/components/avaliacaoAtendimentos/AgentCard";
import { gerarResumoAgente, excluirConversaDaAvaliacao } from "./actions";

// A Avaliação dos atendentes (nota 0-100 = escrita 0-50 + SLA 0-50, ver
// src/lib/atendimento/avaliacao.ts). Desde 02/12/2026 (MIG-967) avalia as
// conversas do WhatsApp do escritório, o Atendimento próprio; até então lia o
// Chatwoot, e a tela tinha também a aba "Atendimentos" com o histórico de lá.
// As conversas em si moram no Atendimento: cada nota abre a conversa lá.
export default async function ConversasPage() {
  const ctx = await getAuthContext();
  // Módulo do setor Controladoria desde 30/09 (era do menu geral): vê quem é
  // do setor que opera o módulo, como em qualquer outra tela de setor.
  const setores = (await setoresDoModulo(ctx.tenantId, MODULO_DA_AVALIACAO)) ?? ["controladoria"];
  if (!canViewSector(ctx, setores) || !(await isModuleEnabled(ctx.tenantId, MODULO_DA_AVALIACAO))) notFound();

  // Sem o Atendimento ligado não há conversa para avaliar — e nenhuma tabela
  // dele é lida. O menu já esconde a tela nesse caso.
  const atendimento = await configDoAtendimento(ctx.tenantId);
  if (!atendimento.enabled) {
    return (
      <PageContainer>
        <PageHeader title="Conversas" />
        <EmptyState icon={<MessageCircle />} title="Atendimento desligado" description="A avaliação usa as conversas do WhatsApp do escritório." />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader title="Conversas" />
      <AvaliacaoView ctx={ctx} />
    </PageContainer>
  );
}

type Ctx = Awaited<ReturnType<typeof getAuthContext>>;

// Mesma regra de antes: quem vê a tela vê as notas; só isFullAccess gera o
// resumo, e só SUPER_ADMIN tira um atendimento da avaliação.
async function AvaliacaoView({ ctx }: { ctx: Ctx }) {
  const prisma = getPrisma();
  const canManage = isFullAccess(ctx.role);
  const podeExcluir = ctx.role === "SUPER_ADMIN";

  async function loadData() {
    const avaliacoes = await prisma.atendimentoAvaliacao.findMany({
      where: { tenantId: ctx.tenantId, foraDaAvaliacao: false },
      orderBy: { avaliadoEm: "desc" },
      take: 1000,
      select: {
        id: true,
        cicloId: true,
        segmento: true,
        atendenteUserId: true,
        score: true,
        writingScore: true,
        slaScore: true,
        reasoning: true,
        avaliadoEm: true,
      },
    });
    const ids = [...new Set(avaliacoes.map((a) => a.atendenteUserId))];
    return Promise.all([
      avaliacoes,
      ids.length
        ? prisma.user.findMany({ where: { tenantId: ctx.tenantId, id: { in: ids } }, select: { id: true, name: true, photoUrl: true } })
        : Promise.resolve([]),
      prisma.agentEvaluationSummary.findMany({ where: { tenantId: ctx.tenantId, groupKey: { contains: "|atendimento:" } } }),
      // Atendimento que a triagem resolveu sozinha: tem triagem e nenhuma
      // tratativa. Contado por consulta, e não sobre a página carregada, porque
      // o par pode cair fora do `take` e o número passaria a mentir.
      prisma.atendimentoAvaliacao.count({
        where: {
          tenantId: ctx.tenantId,
          segmento: "TRIAGEM",
          foraDaAvaliacao: false,
          ciclo: { avaliacoes: { none: { segmento: "TRATATIVA" } } },
        },
      }),
    ]);
  }

  let evaluations: Awaited<ReturnType<typeof loadData>>[0] = [];
  let usuarios: Awaited<ReturnType<typeof loadData>>[1] = [];
  let summaries: Awaited<ReturnType<typeof loadData>>[2] = [];
  let resolvidosNaTriagem = 0;
  let loadError = false;
  try {
    [evaluations, usuarios, summaries, resolvidosNaTriagem] = await loadData();
  } catch (err) {
    console.error("[conversas:avaliacao] falha ao consultar avaliações — migration pendente?", err);
    loadError = true;
  }

  if (loadError) {
    return (
      <EmptyState
        icon={<Gauge />}
        title="Não foi possível carregar as avaliações"
        description="Tente novamente em alguns instantes. Se persistir, confirme com o administrador se a última atualização do Connect foi aplicada por completo."
      />
    );
  }

  const usuarioPorId = new Map(usuarios.map((u) => [u.id, u]));
  const summaryByGroupKey = new Map(summaries.map((s) => [s.groupKey, s]));

  type AgentGroup = {
    key: string;
    atendenteUserId: string;
    scoreSum: number;
    writingSum: number;
    slaSum: number;
    count: number;
    evaluations: typeof evaluations;
  };

  // Um card por pessoa da equipe em cada trecho: a nota é de quem escreveu.
  function agrupar(doSegmento: "TRIAGEM" | "TRATATIVA"): AgentGroup[] {
    const groups = new Map<string, AgentGroup>();
    for (const ev of evaluations) {
      if (ev.segmento !== doSegmento) continue;
      const key = chaveDoCard(doSegmento, ev.atendenteUserId);
      const existing = groups.get(key);
      if (existing) {
        existing.scoreSum += ev.score;
        existing.writingSum += ev.writingScore;
        existing.slaSum += ev.slaScore;
        existing.count += 1;
        existing.evaluations.push(ev);
      } else {
        groups.set(key, {
          key,
          atendenteUserId: ev.atendenteUserId,
          scoreSum: ev.score,
          writingSum: ev.writingScore,
          slaSum: ev.slaScore,
          count: 1,
          evaluations: [ev],
        });
      }
    }
    return [...groups.values()].sort((a, b) => b.scoreSum / b.count - a.scoreSum / a.count);
  }

  const secoes = [
    { tipo: "TRATATIVA" as const, titulo: "Tratativa", descricao: null, grupos: agrupar("TRATATIVA") },
    {
      tipo: "TRIAGEM" as const,
      titulo: "Triagem",
      // Só o número fica na tela (17/11/2026, melhoria-707); o que é cada seção está no artigo de ajuda.
      descricao:
        resolvidosNaTriagem > 0
          ? `${resolvidosNaTriagem} ${resolvidosNaTriagem === 1 ? "atendimento foi resolvido" : "atendimentos foram resolvidos"} sem sair da triagem.`
          : null,
      grupos: agrupar("TRIAGEM"),
    },
  ].filter((s) => s.grupos.length > 0);

  if (secoes.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<Gauge />}
          title="Nenhuma avaliação ainda"
          description="A nota sai quando um atendimento do WhatsApp do escritório é encerrado."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-10">
      {secoes.map((secao) => {
        const total = secao.grupos.reduce((s, g) => s + g.count, 0);
        const soma = (campo: "scoreSum" | "writingSum" | "slaSum") => secao.grupos.reduce((s, g) => s + g[campo], 0);

        return (
          <section key={secao.tipo}>
            <h2 className={`text-section font-semibold text-fg ${secao.descricao ? "" : "mb-4"}`.trim()}>{secao.titulo}</h2>
            {secao.descricao && <p className="text-helper text-fg-muted mt-0.5 mb-4">{secao.descricao}</p>}

            <FaixaDeTotais
              itens={[
                { rotulo: "Atendimentos avaliados", valor: formatarNumero(total, 0), icone: <ClipboardCheck /> },
                { rotulo: "Nota média", valor: formatarNumero(Math.round(soma("scoreSum") / total), 0), icone: <Gauge /> },
                { rotulo: "Escrita média", valor: `${Math.round(soma("writingSum") / total)}/50`, icone: <PenLine /> },
                { rotulo: "SLA médio", valor: `${Math.round(soma("slaSum") / total)}/50`, icone: <Timer /> },
              ]}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {secao.grupos.map((group) => {
                const usuario = usuarioPorId.get(group.atendenteUserId);
                const summaryRow = summaryByGroupKey.get(group.key);

                return (
                  <AgentCard
                    key={group.key}
                    groupKey={group.key}
                    // Conta excluída: a nota fica, o nome some (registro de exclusão).
                    label={usuario?.name ?? "Alguém que saiu da equipe"}
                    linkedUserLabel={null}
                    avatarUrl={usuario?.photoUrl ?? null}
                    avgScore={group.scoreSum / group.count}
                    avgWriting={group.writingSum / group.count}
                    avgSla={group.slaSum / group.count}
                    count={group.count}
                    evaluations={group.evaluations.map((ev) => ({
                      id: ev.id,
                      cicloId: ev.cicloId,
                      score: ev.score,
                      writingScore: ev.writingScore,
                      slaScore: ev.slaScore,
                      reasoning: ev.reasoning,
                      evaluatedAtLabel: formatInstantDate(ev.avaliadoEm),
                    }))}
                    summary={
                      summaryRow
                        ? {
                            text: summaryRow.summary,
                            generatedAtLabel: formatInstantDate(summaryRow.generatedAt),
                            evaluationCount: summaryRow.evaluationCount,
                            examples: summaryRow.exampleConversationIds as { conversationId: string; note: string }[],
                          }
                        : null
                    }
                    canGenerateSummary={canManage}
                    generateSummaryAction={gerarResumoAgente}
                    excludeConversationAction={podeExcluir ? excluirConversaDaAvaliacao : null}
                  />
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
