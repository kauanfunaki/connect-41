import Link from "next/link";
import { ListChecks, RefreshCcw, Star } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { getPrisma } from "@/lib/prisma";
import { empresaDaLista } from "@/lib/desenvolvimento/empresaDaListaServidor";
import { canManageSector, podeExcluir } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { NovoCiclo } from "@/components/avaliacoes/AddCicloForm";
import { NovaCompetencia } from "@/components/avaliacoes/AddCompetenciaForm";
import { EditarCompetenciaForm, usoDaCompetencia } from "@/components/avaliacoes/EditarCompetenciaForm";
import { JanelaDeCadastro } from "@/components/shared/JanelaDeCadastro";
import { MenuDoRegistro } from "@/components/pessoas/MenuDoRegistro";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { situacaoDaPessoa, SITUACAO_INATIVOS, SITUACAO_TODOS } from "@/lib/personActiveFilter";
import { normalizar } from "@/lib/buscaDeTelas";
import { formatCalendarDate } from "@/lib/format";
import { atualizarCompetencia, criarCiclo, criarCompetencia, excluirCompetencia } from "./actions";
import { Card } from "@/components/ui/Card";

type Parametros = Record<string, string | string[] | undefined>;
const umSo = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** "encerrados" e "todos" na situação dos ciclos; sem parâmetro, os abertos. */
const CICLOS_ENCERRADOS = "encerrados";

/**
 * Avaliações de desempenho (09/12/2026, MEL-1280, D-AVA-3 escolha A): as duas
 * abas ficam, com a contagem. Os ciclos foram para o casco (busca, Filtros com
 * a situação Abertos/Encerrados, contagem), e a linha inteira abre o ciclo.
 * As competências, para a tabela padrão, com a situação Ativas/Inativas no
 * Filtros e o editar numa janela (com o "Ativa", para desativar).
 */
export default async function AvaliacoesPage({ searchParams }: { searchParams: Promise<Parametros> }) {
  const params = await searchParams;
  const { ctx, setor } = await abrirTelaDoModulo("dp_avaliacoes");
  const canManage = canManageSector(ctx, setor);
  // Competências é uma aba daqui desde 20/10/2026 (escolha 8A dos Ajustes de
  // 15/10): era uma tela das Configurações, só do administrador.
  const aba = umSo(params.aba) === "competencias" ? "competencias" : "ciclos";
  const termo = normalizar(umSo(params.search).trim());
  const situacao = umSo(params.situacao);

  const prisma = getPrisma();
  // A contagem de avaliações de cada ciclo segue a empresa em foco, como o
  // ciclo aberto (15/12/2026): sem foco, conta todas.
  const { foco } = await empresaDaLista(ctx, undefined);
  const daEmpresa = foco ? { person: { currentCompanyId: foco.companyId } } : {};
  const [ciclos, competencias] = await Promise.all([
    prisma.evaluationCycle.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: { startDate: "desc" },
      include: { _count: { select: { evaluations: { where: daEmpresa } } } },
    }),
    prisma.competency.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: { name: "asc" },
      include: { _count: { select: { scores: true } } },
    }),
  ]);

  const abertos = ciclos.filter((c) => c.active).length;
  const ativas = competencias.filter((c) => c.active).length;
  const busca = (nome: string) => !termo || normalizar(nome).includes(termo);
  const ciclosDaLista = ciclos.filter(
    (c) => (situacao === SITUACAO_TODOS ? true : situacao === CICLOS_ENCERRADOS ? !c.active : c.active) && busca(c.name)
  );
  const competenciasDaLista = competencias.filter(
    (c) => (situacao === SITUACAO_TODOS ? true : situacao === SITUACAO_INATIVOS ? !c.active : c.active) && busca(c.name)
  );

  const periodo = (c: (typeof ciclos)[number]) => `${formatCalendarDate(c.startDate)}${c.endDate ? ` — ${formatCalendarDate(c.endDate)}` : ""}`;
  // A palavra inteira, e não o singular com "ões" no fim: saía "2 avaliaçãoões" (BUG-1324).
  const avaliacoes = (n: number) => contarItens(n, "avaliação", "avaliações");

  const abas = [
    { chave: "ciclos", rotulo: "Ciclos", href: "/avaliacoes", icone: <RefreshCcw />, contagem: abertos },
    { chave: "competencias", rotulo: "Competências", href: "/avaliacoes?aba=competencias", icone: <Star />, contagem: ativas },
  ];

  const editando = aba === "competencias" && canManage ? competencias.find((c) => c.id === umSo(params.editar)) : undefined;
  const podeApagar = canManage && podeExcluir(ctx);

  return (
    <PageContainer>
      <PageHeader
        title="Avaliações de desempenho"
        // Cada aba cria o que ela lista, numa janela (escolha 5A, 08/10/2026).
        action={!canManage ? undefined : aba === "competencias" ? <NovaCompetencia action={criarCompetencia} /> : <NovoCiclo action={criarCiclo} />}
      />

      <AbasDeLink abas={abas} ativa={aba} />

      {aba === "competencias" ? (
        competencias.length === 0 ? (
          <Card>
            <EmptyState
              icon={<ListChecks />}
              title="Nenhuma competência cadastrada"
              description={canManage ? "Cadastre em “Nova competência” o que se avalia nos ciclos." : "Quem gere as avaliações ainda não cadastrou as competências."}
            />
          </Card>
        ) : (
          <CascoDaTabela
            contagem={contarItens(competenciasDaLista.length, "competência", "competências")}
            busca={<DebouncedSearchInput placeholder="Nome da competência" className="w-72 max-w-full" />}
            filtros={<FiltrosDaTela naBarra situacao={situacaoDaPessoa({ ativos: ativas, inativos: competencias.length - ativas }, { feminino: true })} campos={[]} />}
          >
            {competenciasDaLista.length === 0 ? (
              <EmptyState icon={<ListChecks />} title="Nenhuma competência neste recorte" description="Tire a busca ou troque a situação no Filtros." />
            ) : (
              <>
                <CartoesNoCelular>
                  {competenciasDaLista.map((c) => (
                    <Cartao key={c.id} className={canManage ? "relative" : ""}>
                      <TopoDoCartao
                        nome={
                          canManage ? (
                            <Link href={`/avaliacoes?aba=competencias&editar=${c.id}`} scroll={false} aria-label={`Editar ${c.name}`} className="text-fg after:absolute after:inset-0 after:content-['']">
                              {c.name}
                            </Link>
                          ) : (
                            c.name
                          )
                        }
                        valor={c.active ? undefined : "Inativa"}
                      />
                      <InfoDoCartao>{[c.description, usoDaCompetencia(c._count.scores)].filter(Boolean).join(" · ")}</InfoDoCartao>
                    </Cartao>
                  ))}
                </CartoesNoCelular>
                <TabelaNoDesktop padrao>
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th>Competência</th>
                        <th>Descrição</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Uso</th>
                        {situacao && <th className={COLUNA_PELO_CONTEUDO}>Situação</th>}
                        {podeApagar && <CabecalhoDeAcoes />}
                      </tr>
                    </thead>
                    <tbody>
                      {competenciasDaLista.map((c) => (
                        <tr key={c.id} className={canManage ? "relative" : ""}>
                          <td>
                            {canManage ? (
                              <Link
                                href={`/avaliacoes?aba=competencias&editar=${c.id}`}
                                scroll={false}
                                aria-label={`Editar ${c.name}`}
                                className="font-semibold text-fg hover:text-brand transition-colors after:absolute after:inset-0 after:content-['']"
                              >
                                <TextoDaCelula>{c.name}</TextoDaCelula>
                              </Link>
                            ) : (
                              <TextoDaCelula className="font-semibold text-fg">{c.name}</TextoDaCelula>
                            )}
                          </td>
                          <td>
                            <TextoDaCelula className="text-fg-secondary" largura="max-w-96">
                              {c.description ?? "—"}
                            </TextoDaCelula>
                          </td>
                          <td className={`${COLUNA_PELO_CONTEUDO} text-fg-muted`}>{usoDaCompetencia(c._count.scores)}</td>
                          {situacao && <td className={`${COLUNA_PELO_CONTEUDO} ${c.active ? "text-fg-secondary" : "text-fg-muted"}`}>{c.active ? "Ativa" : "Inativa"}</td>}
                          {podeApagar && (
                            <td className={COLUNA_PELO_CONTEUDO}>
                              {/* Só sem uso: as notas dadas prendem a competência (desative em vez de excluir). */}
                              {c._count.scores === 0 && (
                                <span className="relative z-10 inline-flex">
                                  <MenuDoRegistro size="sm" rotulo="Excluir" titulo={`Excluir a competência "${c.name}"?`} onRemover={excluirCompetencia.bind(null, c.id)} />
                                </span>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TabelaNoDesktop>
              </>
            )}
          </CascoDaTabela>
        )
      ) : ciclos.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Star />}
            title="Nenhum ciclo de avaliação criado"
            description={canManage ? "Abra o primeiro ciclo de avaliação de desempenho em “Novo ciclo”." : "Nenhum ciclo de avaliação foi aberto ainda."}
          />
        </Card>
      ) : (
        <CascoDaTabela
          contagem={contarItens(ciclosDaLista.length, "ciclo", "ciclos")}
          busca={<DebouncedSearchInput placeholder="Nome do ciclo" className="w-72 max-w-full" />}
          filtros={
            <FiltrosDaTela
              naBarra
              situacao={{
                chave: "situacao",
                rotulo: "Situação",
                abas: [
                  { value: "", label: "Abertos", n: abertos },
                  { value: CICLOS_ENCERRADOS, label: "Encerrados", n: ciclos.length - abertos },
                  { value: SITUACAO_TODOS, label: "Todos", n: ciclos.length },
                ],
              }}
              campos={[]}
            />
          }
        >
          {ciclosDaLista.length === 0 ? (
            <EmptyState icon={<Star />} title="Nenhum ciclo neste recorte" description="Tire a busca ou troque a situação no Filtros." />
          ) : (
            <>
              <CartoesNoCelular>
                {ciclosDaLista.map((c) => (
                  <Cartao key={c.id} className="relative">
                    <TopoDoCartao
                      nome={
                        <Link href={`/avaliacoes/${c.id}`} aria-label={`Abrir ${c.name}`} className="text-fg after:absolute after:inset-0 after:content-['']">
                          {c.name}
                        </Link>
                      }
                      valor={avaliacoes(c._count.evaluations)}
                    />
                    <InfoDoCartao>{[periodo(c), c.active ? "Aberto" : "Encerrado"].join(" · ")}</InfoDoCartao>
                  </Cartao>
                ))}
              </CartoesNoCelular>
              <TabelaNoDesktop padrao>
                <table className="w-full">
                  <thead>
                    <tr>
                      <th>Ciclo</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Período</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                      <th className={COLUNA_PELO_CONTEUDO}>Avaliações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ciclosDaLista.map((c) => (
                      <tr key={c.id} className="relative">
                        <td>
                          <Link
                            href={`/avaliacoes/${c.id}`}
                            aria-label={`Abrir ${c.name}`}
                            className="font-semibold text-fg hover:text-brand transition-colors after:absolute after:inset-0 after:content-['']"
                          >
                            <TextoDaCelula>{c.name}</TextoDaCelula>
                          </Link>
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>{periodo(c)}</td>
                        {/* Situação em texto (X20): aberto não pede ação, encerrado fica apagado. */}
                        <td className={`${COLUNA_PELO_CONTEUDO} ${c.active ? "text-fg-secondary" : "text-fg-muted"}`}>{c.active ? "Aberto" : "Encerrado"}</td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-fg-muted`}>{avaliacoes(c._count.evaluations)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelaNoDesktop>
            </>
          )}
        </CascoDaTabela>
      )}

      {editando && (
        <JanelaDeCadastro titulo="Editar competência" voltarPara="/avaliacoes?aba=competencias" lugar="centro">
          <EditarCompetenciaForm action={atualizarCompetencia} competencia={editando} cancelHref="/avaliacoes?aba=competencias" />
        </JanelaDeCadastro>
      )}
    </PageContainer>
  );
}
