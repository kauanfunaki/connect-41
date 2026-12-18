import Link from "next/link";
import { CalendarDays, Pencil } from "lucide-react";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { getPrisma } from "@/lib/prisma";
import { empresaDaLista } from "@/lib/desenvolvimento/empresaDaListaServidor";
import { canManageSector, podeExcluir } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { MenuDoRegistro } from "@/components/pessoas/MenuDoRegistro";
import { atualizarTreinamento, excluirTreinamento } from "../actions";
import { JanelaDeCadastro } from "@/components/shared/JanelaDeCadastro";
import { TrainingForm } from "@/components/treinamentos/TrainingForm";
import { AcoesDoTreinamento } from "@/components/treinamentos/AcoesDoTreinamento";
import { NovaTurma } from "@/components/treinamentos/AddTurmaForm";
import { criarTurma, excluirTurma } from "./actions";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { formatCalendarDate } from "@/lib/format";
import { horasDoDP } from "@/components/pessoas/rotulosDoDP";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { classificarTreinamento, TREINAMENTO_JANELA_DIAS } from "@/lib/relatoriosRH";

/**
 * A ficha do treinamento (09/12/2026, MEL-1280, D-TRE-4): a descrição e os
 * números no cabeçalho; as turmas numa lista com título, com o Contador e o
 * "+ Nova turma" (janela) na linha de título; o "Excluir" no "⋯". Eram o
 * "Turmas (3)" escrito no título, o formulário aberto no pé do cartão e o
 * "Excluir" à vista ao lado do "Editar".
 */
export default async function TreinamentoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ editar?: string }>;
}) {
  const { id } = await params;
  const { editar } = await searchParams;
  const { ctx, setor } = await abrirTelaDoModulo("dp_treinamentos");
  const canManage = canManageSector(ctx, setor);
  // Excluir treinamento e turma: só o administrador (13/10/2026).
  const canDelete = canManage && podeExcluir(ctx);

  const prisma = getPrisma();
  // Os participantes e as validades seguem a empresa em foco, como as
  // Participações (15/12/2026): sem foco, contam todas as empresas.
  const { foco } = await empresaDaLista(ctx, undefined);
  const daEmpresa = foco ? { person: { currentCompanyId: foco.companyId } } : {};
  const training = await prisma.training.findFirst({
    where: { id, tenantId: ctx.tenantId },
    include: {
      classes: {
        orderBy: { date: "desc" },
        include: { _count: { select: { participants: { where: daEmpresa } } } },
      },
    },
  });
  if (!training) notFound();

  // Quem está com o treinamento válido e quem venceu, pela validade (a mesma
  // conta das Participações).
  const participacoes = await prisma.trainingParticipant.findMany({
    where: { tenantId: ctx.tenantId, class: { trainingId: id }, ...daEmpresa },
    select: { status: true, class: { select: { date: true } } },
  });
  const hoje = new Date();
  const situacoes = participacoes.map((p) => classificarTreinamento(p.status, p.class.date, training.validityMonths, hoje, TREINAMENTO_JANELA_DIAS).situacao);
  const validos = situacoes.filter((s) => s === "VALIDO" || s === "A_VENCER" || s === "SEM_VALIDADE").length;
  const vencidos = situacoes.filter((s) => s === "VENCIDO").length;

  const deleteAction = excluirTreinamento.bind(null, id);
  const criarTurmaAction = criarTurma.bind(null, id);
  const validade = training.validityMonths && training.validityMonths > 0 ? `Validade de ${training.validityMonths} ${training.validityMonths === 1 ? "mês" : "meses"}` : "Sem validade";
  const numeros = [
    training.workloadHours ? `${horasDoDP(training.workloadHours)} de carga horária` : null,
    validade,
    `${validos} ${validos === 1 ? "pessoa com o treinamento válido" : "pessoas com o treinamento válido"}`,
    vencidos > 0 ? `${vencidos} ${vencidos === 1 ? "vencido" : "vencidos"}` : null,
    training.active ? null : "Inativo",
  ].filter(Boolean);

  return (
    <PageContainer>
      <Breadcrumb items={[{ label: "Treinamentos", href: "/treinamentos" }, { label: training.name, truncate: true }]} />

      <PageHeader
        title={training.name}
        subtitle={training.description ? <span className="whitespace-pre-wrap">{training.description}</span> : undefined}
        meta={numeros.map((n, i) => (
          <span key={i}>{n}</span>
        ))}
        action={
          canManage && (
            <div className="flex items-center gap-2">
              <Button href={`/treinamentos/${id}?editar=1`} scroll={false} variant="secondary" size="sm">
                <Pencil size={14} />
                Editar
              </Button>
              {canDelete && <AcoesDoTreinamento nome={training.name} excluir={deleteAction} />}
            </div>
          )
        }
      />

      <ListaComTitulo
        titulo="Turmas"
        contagem={training.classes.length}
        rotuloDaContagem={`${training.classes.length} ${training.classes.length === 1 ? "turma" : "turmas"}`}
        acao={canManage ? <NovaTurma action={criarTurmaAction} /> : undefined}
      >
        {training.classes.length === 0 ? (
          <VazioDeSecao icone={<CalendarDays />} className="p-4">
            {canManage ? "Nenhuma turma ainda. Use “+ Nova turma” para marcar a primeira." : "Nenhuma turma criada ainda."}
          </VazioDeSecao>
        ) : (
          <div className="p-4"><TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Data</th>
                  <th>Turno</th>
                  <th>Instrutor</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Participantes</th>
                  {canDelete && <CabecalhoDeAcoes />}
                </tr>
              </thead>
              <tbody>
                {training.classes.map((c) => (
                  <tr key={c.id} className="relative">
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <Link
                        href={`/treinamentos/${id}/turmas/${c.id}`}
                        aria-label={`Abrir a turma de ${formatCalendarDate(c.date)}`}
                        className="font-semibold text-fg hover:text-brand transition-colors after:absolute after:inset-0 after:content-['']"
                      >
                        {formatCalendarDate(c.date)}
                      </Link>
                    </td>
                    <td>
                      <TextoDaCelula className="text-fg-secondary">{c.shift ?? "—"}</TextoDaCelula>
                    </td>
                    <td>
                      <TextoDaCelula className="text-fg-secondary">{c.instructor ?? "—"}</TextoDaCelula>
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-fg-muted`}>
                      {c._count.participants} participante{c._count.participants !== 1 ? "s" : ""}
                    </td>
                    {canDelete && (
                      <td className={COLUNA_PELO_CONTEUDO}>
                        {/* Por cima do link da linha: o "⋯" não abre a turma. */}
                        <span className="relative z-10 inline-flex">
                          <MenuDoRegistro
                            size="sm"
                            rotulo="Excluir"
                            titulo={`Excluir a turma de ${formatCalendarDate(c.date)}?`}
                            descricao="Os participantes da turma saem junto."
                            onRemover={excluirTurma.bind(null, id, c.id)}
                          />
                        </span>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao></div>
        )}
      </ListaComTitulo>

      {canManage && editar === "1" && (
        <JanelaDeCadastro titulo="Editar treinamento" voltarPara={`/treinamentos/${id}`} lugar="centro">
          <TrainingForm
            action={atualizarTreinamento}
            cancelHref={`/treinamentos/${id}`}
            defaultValues={{
              id: training.id,
              name: training.name,
              description: training.description ?? undefined,
              workloadHours: training.workloadHours?.toString(),
              validityMonths: training.validityMonths ?? undefined,
              active: training.active,
            }}
          />
        </JanelaDeCadastro>
      )}
    </PageContainer>
  );
}
