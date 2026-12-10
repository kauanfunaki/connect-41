import { Users } from "lucide-react";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { getPrisma } from "@/lib/prisma";
import { COLABORADOR_NO_QUADRO } from "@/lib/dp/contagens";
import { canManageSector, podeExcluir } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { adicionarParticipantes, marcarSituacaoDosParticipantes, removerParticipante } from "./actions";
import { AdicionarParticipantes } from "@/components/treinamentos/AddParticipanteForm";
import { ParticipantesDaTurma } from "@/components/treinamentos/ParticipantesDaTurma";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { formatCalendarDate } from "@/lib/format";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { classificarTreinamento, TREINAMENTO_JANELA_DIAS } from "@/lib/relatoriosRH";
import { prazoDaParticipacao, semDataDaParticipacao } from "@/lib/desenvolvimento/participacoes";
import { empresaDaLista } from "@/lib/desenvolvimento/empresaDaListaServidor";
import { nomeExibicao } from "@/lib/companyName";

/**
 * A turma (09/12/2026, MEL-1280): os participantes numa tabela com caixa de
 * marcar e a barra do lote (D-TRE-2), a empresa de cada um (X13) e a validade
 * pela peça de prazo (X20); "+ Adicionar participantes" na linha de título
 * abre a janela de várias pessoas de uma vez (D-TRE-3).
 */
export default async function TurmaPage({
  params,
}: {
  params: Promise<{ id: string; classId: string }>;
}) {
  const { id: trainingId, classId } = await params;
  const { ctx, setor } = await abrirTelaDoModulo("dp_treinamentos");
  const canManage = canManageSector(ctx, setor);

  const prisma = getPrisma();
  const trainingClass = await prisma.trainingClass.findFirst({
    where: { id: classId, tenantId: ctx.tenantId, trainingId },
    include: {
      training: { select: { name: true, validityMonths: true } },
      participants: {
        orderBy: { createdAt: "asc" },
        include: { person: { select: { id: true, name: true, currentCompany: { select: { name: true, displayName: true } } } } },
      },
    },
  });
  if (!trainingClass) notFound();

  const hoje = new Date();
  const participantes = trainingClass.participants.map((p) => {
    const c = classificarTreinamento(p.status, trainingClass.date, trainingClass.training.validityMonths, hoje, TREINAMENTO_JANELA_DIAS);
    return {
      id: p.id,
      personId: p.person.id,
      nome: p.person.name,
      empresa: p.person.currentCompany ? nomeExibicao(p.person.currentCompany) : null,
      status: p.status,
      validoAte: c.validadeAte ? formatCalendarDate(c.validadeAte) : null,
      prazo: prazoDaParticipacao(c),
      semData: semDataDaParticipacao(c),
    };
  });

  // Quem pode entrar: os colaboradores no quadro de todas as empresas, fora os
  // que já estão na turma; a janela começa pela empresa em foco (X13).
  const candidatos = canManage
    ? await prisma.person.findMany({
        where: { tenantId: ctx.tenantId, ...COLABORADOR_NO_QUADRO, id: { notIn: trainingClass.participants.map((p) => p.personId) } },
        orderBy: { name: "asc" },
        select: { id: true, name: true, currentCompany: { select: { id: true, name: true, displayName: true } } },
      })
    : [];
  const empresaEmFoco = canManage ? (await empresaDaLista(ctx, undefined)).companyId : null;

  return (
    <PageContainer>
      <Breadcrumb
        items={[
          { label: "Treinamentos", href: "/treinamentos" },
          { label: trainingClass.training.name, href: `/treinamentos/${trainingId}`, truncate: true },
          { label: formatCalendarDate(trainingClass.date) },
        ]}
      />
      <PageHeader
        title={<>{trainingClass.training.name} — {formatCalendarDate(trainingClass.date)}</>}
        subtitle={[trainingClass.shift, trainingClass.instructor].filter(Boolean).join(" · ") || "Sem turno nem instrutor definidos"}
      />

      <ListaComTitulo
        titulo="Participantes"
        contagem={participantes.length}
        rotuloDaContagem={`${participantes.length} ${participantes.length === 1 ? "participante" : "participantes"}`}
        acao={
          canManage ? (
            <AdicionarParticipantes
              action={adicionarParticipantes.bind(null, trainingId, classId)}
              empresaInicial={empresaEmFoco}
              candidatos={candidatos.map((p) => ({
                id: p.id,
                nome: p.name,
                companyId: p.currentCompany?.id ?? null,
                empresa: p.currentCompany ? nomeExibicao(p.currentCompany) : null,
              }))}
            />
          ) : undefined
        }
      >
        {participantes.length === 0 ? (
          <VazioDeSecao icone={<Users />} className="p-4">
            {canManage ? "Nenhum participante ainda. Use “+ Adicionar participantes” para escolher quem faz a turma." : "Nenhum participante ainda."}
          </VazioDeSecao>
        ) : (
          <div className="p-4">
            <ParticipantesDaTurma
              participantes={participantes}
              podeMarcar={canManage}
              marcar={marcarSituacaoDosParticipantes.bind(null, trainingId, classId)}
              remover={canManage && podeExcluir(ctx) ? removerParticipante.bind(null, trainingId, classId) : undefined}
            />
          </div>
        )}
      </ListaComTitulo>
    </PageContainer>
  );
}
