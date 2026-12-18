import { notFound } from "next/navigation";
import { Star, Users } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { getPrisma } from "@/lib/prisma";
import { COLABORADOR_NO_QUADRO } from "@/lib/dp/contagens";
import { canManageSector, podeExcluir } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { AcoesDoCiclo } from "@/components/avaliacoes/AcoesDoCiclo";
import { GradeDoCiclo } from "@/components/avaliacoes/GradeDoCiclo";
import { DesenvolvimentoDaAvaliacaoForm } from "@/components/avaliacoes/EvaluationForm";
import { JanelaDeEscolherPessoas } from "@/components/treinamentos/AddParticipanteForm";
import { JanelaDeCadastro } from "@/components/shared/JanelaDeCadastro";
import { excluirCiclo, encerrarCiclo } from "../actions";
import { gravarNotaDaGrade, incluirNaGrade, salvarDesenvolvimento } from "./actions";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatCalendarDate, formatInstantDate } from "@/lib/format";
import { nomeExibicao } from "@/lib/companyName";
import { normalizar } from "@/lib/buscaDeTelas";
import { campoDaEmpresa, empresasDasLinhas } from "@/lib/desenvolvimento/empresaDaLista";
import { empresaDaLista } from "@/lib/desenvolvimento/empresaDaListaServidor";
import { textoDaMedia } from "@/lib/desenvolvimento/gradeDoCiclo";

type Parametros = Record<string, string | string[] | undefined>;
const umSo = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/**
 * O ciclo de avaliação (09/12/2026, MEL-1280): avalia-se na grade do ciclo
 * (D-AVA-1 escolha C) — linhas = pessoas, colunas = competências, a nota na
 * própria célula (D-AVA-2) —, no casco da lista, com a empresa de cada pessoa
 * e a Empresa no Filtros (X13) e quantas ainda estão sem nota. O nome abre o
 * painel ao lado com as observações, o plano e o prazo; quem só vê lê tudo,
 * sem campo (D-AVA-4). "+ Avaliar colaboradores" põe as pessoas na grade.
 */
export default async function CicloPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametros> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { ctx, setor } = await abrirTelaDoModulo("dp_avaliacoes");
  const canManage = canManageSector(ctx, setor);
  // Excluir ciclo: só o administrador (13/10/2026). Encerrar segue com o gestor.
  const canDelete = canManage && podeExcluir(ctx);

  const prisma = getPrisma();
  const ciclo = await prisma.evaluationCycle.findFirst({
    where: { id, tenantId: ctx.tenantId },
    include: {
      evaluations: {
        orderBy: { person: { name: "asc" } },
        include: {
          person: { select: { id: true, name: true, currentCompany: { select: { id: true, name: true, displayName: true } } } },
          evaluator: { select: { name: true } },
          scores: { select: { competencyId: true, score: true } },
        },
      },
    },
  });
  if (!ciclo) notFound();

  // As colunas: as competências ativas e as inativas que já têm nota no ciclo
  // (a nota dada continua à vista, em leitura).
  const usadas = [...new Set(ciclo.evaluations.flatMap((e) => e.scores.map((s) => s.competencyId)))];
  const [competencias, { foco, companyId }] = await Promise.all([
    prisma.competency.findMany({
      where: { tenantId: ctx.tenantId, OR: [{ active: true }, { id: { in: usadas } }] },
      orderBy: { name: "asc" },
      select: { id: true, name: true, description: true, active: true },
    }),
    empresaDaLista(ctx, sp.empresa),
  ]);

  const todas = ciclo.evaluations.map((e) => ({
    e,
    companyId: e.person.currentCompany?.id ?? null,
    companyName: e.person.currentCompany ? nomeExibicao(e.person.currentCompany) : null,
  }));
  const termo = normalizar(umSo(sp.search).trim());
  const daLista = todas.filter((t) => (!companyId || t.companyId === companyId) && (!termo || normalizar(t.e.person.name).includes(termo)));
  const semNota = daLista.filter((t) => t.e.scores.length === 0).length;

  // O endereço da grade com o painel de uma pessoa, sem perder os filtros.
  const base = new URLSearchParams();
  for (const k of ["empresa", "search"]) if (umSo(sp[k])) base.set(k, umSo(sp[k]));
  const daGrade = (pessoa?: string) => {
    const q = new URLSearchParams(base);
    if (pessoa) q.set("pessoa", pessoa);
    const s = q.toString();
    return s ? `/avaliacoes/${id}?${s}` : `/avaliacoes/${id}`;
  };

  const linhas = daLista.map(({ e, companyName }) => ({
    personId: e.person.id,
    nome: e.person.name,
    empresa: companyName,
    notas: Object.fromEntries(e.scores.map((s) => [s.competencyId, s.score.toString()])),
    avaliador: e.scores.length > 0 || e.notes || e.developmentPlan ? (e.evaluator?.name ?? null) : null,
    avaliadoEm: e.scores.length > 0 || e.notes || e.developmentPlan ? formatInstantDate(e.evaluationDate) : null,
    href: daGrade(e.person.id),
  }));

  const podeIncluir = canManage && ciclo.active;
  const candidatos = podeIncluir
    ? await prisma.person.findMany({
        where: { tenantId: ctx.tenantId, ...COLABORADOR_NO_QUADRO, id: { notIn: ciclo.evaluations.map((e) => e.personId) } },
        orderBy: { name: "asc" },
        select: { id: true, name: true, currentCompany: { select: { id: true, name: true, displayName: true } } },
      })
    : [];
  const incluir = podeIncluir ? (
    <JanelaDeEscolherPessoas
      rotulo="Avaliar colaboradores"
      action={incluirNaGrade.bind(null, id)}
      empresaInicial={foco?.companyId ?? null}
      vazio="Todos os colaboradores no quadro já estão neste ciclo."
      botao={(n) => (n > 1 ? `Pôr ${n} colaboradores na grade` : "Pôr na grade")}
      candidatos={candidatos.map((p) => ({ id: p.id, nome: p.name, companyId: p.currentCompany?.id ?? null, empresa: p.currentCompany ? nomeExibicao(p.currentCompany) : null }))}
    />
  ) : undefined;

  // O painel da pessoa (`?pessoa=`): da grade, da ficha da pessoa ou do endereço antigo de avaliar.
  const pessoaPedida = umSo(sp.pessoa);
  const daPessoa = pessoaPedida ? ciclo.evaluations.find((e) => e.personId === pessoaPedida) : undefined;
  const pessoaDoPainel = pessoaPedida
    ? daPessoa
      ? { id: daPessoa.person.id, name: daPessoa.person.name }
      : await prisma.person.findFirst({ where: { id: pessoaPedida, tenantId: ctx.tenantId }, select: { id: true, name: true } })
    : null;

  return (
    <PageContainer>
      <Breadcrumb items={[{ label: "Avaliações", href: "/avaliacoes" }, { label: ciclo.name, truncate: true }]} />

      <PageHeader
        title={ciclo.name}
        subtitle={
          <>
            {formatCalendarDate(ciclo.startDate)}
            {ciclo.endDate && ` — ${formatCalendarDate(ciclo.endDate)}`}
            {" · escala de 0 a 10"}
          </>
        }
        // A situação em texto (X20): o aberto não pede ação.
        meta={<span>{ciclo.active ? "Aberto" : "Encerrado"}</span>}
        action={
          canManage &&
          (ciclo.active || canDelete) && (
            <AcoesDoCiclo nome={ciclo.name} encerrar={ciclo.active ? encerrarCiclo.bind(null, id) : undefined} excluir={canDelete ? excluirCiclo.bind(null, id) : undefined} />
          )
        }
      />

      {competencias.length === 0 ? (
        <EmptyState
          icon={<Star />}
          title="Nenhuma competência cadastrada ainda"
          description="Cadastre as competências na aba Competências, em Avaliações de desempenho, antes de avaliar."
          action={
            <Button href="/avaliacoes?aba=competencias" variant="secondary" size="sm">
              Ir para as competências
            </Button>
          }
        />
      ) : (
        <CascoDaTabela
          contagem={contarItens(daLista.length, "colaborador", "colaboradores")}
          total={daLista.length > 0 ? (semNota === 0 ? "todos com nota" : `${semNota} sem nota`) : undefined}
          busca={<DebouncedSearchInput placeholder="Nome do colaborador" className="w-72 max-w-full" />}
          filtros={<FiltrosDaTela naBarra campos={[campoDaEmpresa(empresasDasLinhas(todas), foco)]} />}
          acoes={incluir}
        >
          {linhas.length === 0 ? (
            <EmptyState
              icon={<Users />}
              title={todas.length === 0 ? "Ninguém na grade ainda" : "Ninguém neste recorte"}
              description={
                todas.length === 0
                  ? podeIncluir
                    ? "Use “+ Avaliar colaboradores”, na barra, para pôr as pessoas do ciclo na grade."
                    : "Nenhuma avaliação registrada neste ciclo."
                  : "Tire a busca ou troque a empresa no Filtros."
              }
            />
          ) : (
            <GradeDoCiclo
              competencias={competencias.map((c) => ({ id: c.id, nome: c.name, descricao: c.description, ativa: c.active }))}
              linhas={linhas}
              podeEditar={canManage}
              gravar={gravarNotaDaGrade.bind(null, id)}
            />
          )}
        </CascoDaTabela>
      )}

      {pessoaDoPainel && (
        <JanelaDeCadastro titulo={`Avaliação de ${pessoaDoPainel.name}`} voltarPara={daGrade()}>
          <div className="space-y-5">
            <section aria-label="Notas" className="space-y-2">
              <h3 className="c41-rotulo">Notas</h3>
              {competencias.length === 0 || !daPessoa || daPessoa.scores.length === 0 ? (
                <p className="text-ui text-fg-muted">{canManage ? "Sem nota ainda: dê as notas na grade." : "Sem nota ainda."}</p>
              ) : (
                <dl className="divide-y divide-border">
                  {competencias
                    .filter((c) => daPessoa.scores.some((s) => s.competencyId === c.id))
                    .map((c) => (
                      <div key={c.id} className="flex items-baseline justify-between gap-3 py-1.5 text-ui">
                        <dt className="text-fg-secondary">{c.name}</dt>
                        <dd className="tabular-nums font-medium text-fg">{textoDaMedia(Number(daPessoa.scores.find((s) => s.competencyId === c.id)!.score))}</dd>
                      </div>
                    ))}
                  <div className="flex items-baseline justify-between gap-3 py-1.5 text-ui">
                    <dt className="font-semibold text-fg">Média</dt>
                    <dd className="tabular-nums font-semibold text-fg">{textoDaMedia(daPessoa.averageScore === null ? null : Number(daPessoa.averageScore))}</dd>
                  </div>
                </dl>
              )}
              {daPessoa?.evaluator && (daPessoa.scores.length > 0 || daPessoa.notes || daPessoa.developmentPlan) && (
                <p className="text-helper text-fg-muted">
                  Avaliado por {daPessoa.evaluator.name} em {formatInstantDate(daPessoa.evaluationDate)}
                </p>
              )}
            </section>

            {canManage ? (
              <DesenvolvimentoDaAvaliacaoForm
                action={salvarDesenvolvimento.bind(null, id, pessoaDoPainel.id)}
                voltar={daGrade()}
                defaultValues={{
                  notes: daPessoa?.notes ?? undefined,
                  developmentPlan: daPessoa?.developmentPlan ?? undefined,
                  improvementDeadline: daPessoa?.improvementDeadline?.toISOString().slice(0, 10),
                }}
              />
            ) : (
              <dl className="space-y-4 text-ui">
                <div>
                  <dt className="c41-rotulo mb-1">Observações</dt>
                  <dd className="whitespace-pre-wrap text-fg">{daPessoa?.notes || <span className="text-fg-muted">—</span>}</dd>
                </div>
                <div>
                  <dt className="c41-rotulo mb-1">Plano de desenvolvimento</dt>
                  <dd className="whitespace-pre-wrap text-fg">{daPessoa?.developmentPlan || <span className="text-fg-muted">—</span>}</dd>
                </div>
                <div>
                  <dt className="c41-rotulo mb-1">Prazo de melhoria</dt>
                  <dd className="text-fg">{daPessoa?.improvementDeadline ? formatCalendarDate(daPessoa.improvementDeadline) : <span className="text-fg-muted">—</span>}</dd>
                </div>
              </dl>
            )}
          </div>
        </JanelaDeCadastro>
      )}
    </PageContainer>
  );
}
