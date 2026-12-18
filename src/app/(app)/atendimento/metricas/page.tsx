import Link from "next/link";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { MetricCard } from "@/components/ui/MetricCard";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { EmptyState } from "@/components/ui/EmptyState";
import { contextoDaTela } from "@/lib/atendimento/contexto";
import { ehDaTriagem, veTudo } from "@/lib/atendimento/acesso";
import { nomesDosContatos } from "@/lib/atendimento/dados";
import { HISTORICO_POR_PAGINA, PERIODOS, duracaoLegivel, historicoDoAtendimento, inicioDoPeriodo, metricasDoAtendimento, periodoValido, resumir, type LinhaDoGrupo } from "@/lib/atendimento/metricas";
import { Pagination } from "@/components/shared/Pagination";
import { ROTULO_DA_SITUACAO, type Situacao } from "@/lib/atendimento/regras";
import { getPrisma } from "@/lib/prisma";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { formatInstantDateTime } from "@/lib/format";
import { AvaliacaoDaEquipe } from "@/components/atendimento/AvaliacaoDaEquipe";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

export const dynamic = "force-dynamic";

/** O período sem `?dias=` na URL. */
const PERIODO_PADRAO = periodoValido(undefined);

const UMA_CASA = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nota = (n: number | null) => (n === null ? "—" : UMA_CASA.format(n));

/**
 * As métricas e o histórico do Atendimento (12/11/2026): para a triagem (a
 * Controladoria) e para quem foi escolhido para ver todos os atendimentos.
 * Os números são dos atendimentos ABERTOS no período; os tempos são medianas.
 *
 * No pé, a Avaliação da equipe (04/12/2026, MEL-1060): a nota de cada atendente
 * dada ao encerrar, que era a tela Conversas da Controladoria. Ela não segue o
 * período: são as últimas 1.000 notas, como era lá.
 */
export default async function MetricasDoAtendimentoPage({ searchParams }: { searchParams: Promise<{ dias?: string; pagina?: string }> }) {
  const c = await contextoDaTela();
  if (!c || !(ehDaTriagem(c.ctx, c.cfg) || veTudo(c.ctx, c.cfg))) notFound();
  const tenantId = c.ctx.tenantId;
  const params = await searchParams;
  const dias = periodoValido(params.dias);
  const desde = inicioDoPeriodo(dias);
  const paginaPedida = Number(params.pagina) >= 1 ? Math.trunc(Number(params.pagina)) : 1;

  // Os números contam todos os atendimentos do período (18/12/2026, MEL-1480:
  // antes, só os 5.000 mais recentes); o histórico vem de 50 em 50, pela URL.
  const [{ ciclos }, maps, agora] = await Promise.all([
    metricasDoAtendimento(tenantId, desde),
    getSectorMaps(tenantId),
    getPrisma().atendimentoCiclo.groupBy({ by: ["situacao"], where: { tenantId, situacao: { not: "ENCERRADO" } }, _count: { _all: true } }),
  ]);
  const r = resumir(ciclos);
  const totalDePaginas = Math.max(1, Math.ceil(r.total / HISTORICO_POR_PAGINA));
  const pagina = Math.min(paginaPedida, totalDePaginas);
  const historico = r.total > 0 ? await historicoDoAtendimento(tenantId, desde, pagina) : [];
  const idsDeGente = new Set<string>();
  for (const x of ciclos) for (const id of [x.assignedToId, x.encerradoPorId]) if (id) idsDeGente.add(id);
  const [gente, nomeDe] = await Promise.all([
    getPrisma().user.findMany({ where: { tenantId, id: { in: [...idsDeGente] } }, select: { id: true, name: true } }),
    nomesDosContatos(tenantId, historico.map((x) => x.conversa.contato)),
  ]);
  const hrefDaPagina = (p: number) => {
    const q = new URLSearchParams();
    if (dias !== PERIODO_PADRAO) q.set("dias", String(dias));
    if (p > 1) q.set("pagina", String(p));
    const texto = q.toString();
    return `/atendimento/metricas${texto ? `?${texto}` : ""}#historico`;
  };
  const pessoa = new Map(gente.map((u) => [u.id, u.name]));
  const setor = (code: string | null) => (code ? sectorLabel(maps.labels, code) : `Só a triagem (${sectorLabel(maps.labels, c.cfg.triagem)})`);
  const agoraEm = (s: Situacao) => agora.find((a) => a.situacao === s)?._count._all ?? 0;

  return (
    <PageContainer>
      <PageHeader
        title="Métricas do Atendimento"
        action={
          <Button href="/atendimento" variant="secondary" size="sm">
            Voltar ao Atendimento
          </Button>
        }
      />

      {/* O período era uma fileira de abas (02/12/2026, MEL-976, decisão 56):
          aba troca a tela; período é filtro. Segue em ?dias= na URL; sem ele,
          vale o padrão (30 dias). */}
      <FiltrosDaTela
        campos={[
          {
            chave: "dias",
            rotulo: "Período",
            padrao: String(PERIODO_PADRAO),
            sempreVisivel: true,
            opcoes: PERIODOS.map((p) => ({ value: String(p), label: `Últimos ${p} dias` })),
          },
        ]}
      />

      <section aria-label="Agora" className="mt-5">
        <h2 className="text-card-title font-semibold text-fg mb-2">Agora</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <MetricCard label="Na triagem" value={agoraEm("TRIAGEM")} tom={agoraEm("TRIAGEM") ? "atencao" : "neutro"} />
          <MetricCard label="Sem responsável no setor" value={agoraEm("NO_SETOR")} tom={agoraEm("NO_SETOR") ? "atencao" : "neutro"} />
          <MetricCard label="Em atendimento" value={agoraEm("EM_ATENDIMENTO")} />
          <MetricCard label="Aguardando o cliente" value={agoraEm("AGUARDANDO_CLIENTE")} />
        </div>
      </section>

      <section aria-label={`Últimos ${dias} dias`} className="mt-6">
        <h2 className="text-card-title font-semibold text-fg mb-2">Últimos {dias} dias</h2>
        {r.total === 0 ? (
          <EmptyState title="Nenhum atendimento no período" description="Quando os clientes escreverem, os números aparecem aqui." />
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <MetricCard label="Atendimentos" value={r.total} detalhe={`${r.encerrados} encerrados, ${r.emAberto} em aberto`} />
              <MetricCard label="Primeira resposta" value={duracaoLegivel(r.primeiraResposta)} detalhe={`${r.respondidos} de ${r.total} respondidos`} />
              <MetricCard label="Até encerrar" value={duracaoLegivel(r.ateEncerrar)} detalhe={`${r.encerrados} encerrados`} />
              <MetricCard
                label="Nota do cliente"
                value={r.nota.media === null ? "—" : `${nota(r.nota.media)} de 5`}
                tom={r.nota.media === null ? "neutro" : r.nota.media >= 4 ? "ok" : r.nota.media >= 3 ? "atencao" : "critico"}
                detalhe={`${r.nota.quantas} ${r.nota.quantas === 1 ? "nota" : "notas"} de ${r.nota.pedidas} ${r.nota.pedidas === 1 ? "pedida" : "pedidas"}`}
              />
              <MetricCard
                label="Notas 1 a 5"
                value={r.nota.distribuicao.join(" · ")}
                detalhe="Quantas de cada nota, da 1 à 5"
              />
            </div>

            <div className="grid gap-5 xl:grid-cols-2 mt-5">
              <Tabela titulo="Por setor" primeira="Setor" linhas={r.porSetor} nome={setor} />
              <Tabela titulo="Por pessoa" primeira="Quem encerrou (ou está com a conversa)" linhas={r.porPessoa} nome={(id) => (id ? (pessoa.get(id) ?? "Pessoa desativada") : "—")} />
            </div>

            {r.desfechos.length > 0 && (
              <section className="mt-5">
                <h3 className="text-ui font-semibold text-fg mb-2">Desfechos</h3>
                <TabelaPadrao>
                  <table className="w-full min-w-[360px]">
                    <thead>
                      <tr>
                        <th className="px-4">Desfecho</th>
                        <th className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>Atendimentos</th>
                        <th className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>Do total encerrado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.desfechos.map((d) => (
                        <tr key={d.texto} className="border-b border-border">
                          <td className="px-4 text-fg">
                            <TextoDaCelula>{d.texto}</TextoDaCelula>
                          </td>
                          <td className="px-4">{d.n}</td>
                          <td className="px-4 text-fg-secondary">{Math.round((d.n / Math.max(1, r.encerrados)) * 100)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TabelaPadrao>
              </section>
            )}

            <section id="historico" className="mt-5 scroll-mt-6">
              <h3 className="text-ui font-semibold text-fg mb-2">Histórico</h3>
              <p className="text-micro text-fg-muted mb-2">Os atendimentos do período, do mais recente para trás.</p>
              <TabelaPadrao>
                <table className="w-full min-w-[900px]">
                  <thead>
                    <tr>
                      <th className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>Chegou</th>
                      <th className="px-4">Cliente</th>
                      <th className="px-4">Setor</th>
                      <th className="px-4">Quem atendeu</th>
                      <th className="px-4">Situação</th>
                      <th className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>1ª resposta</th>
                      <th className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>Duração</th>
                      <th className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>Nota</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historico.map((x) => {
                      const n = nomeDe(x.conversa.contato);
                      const quem = x.encerradoPorId ?? x.assignedToId;
                      const primeira = x.primeiraResposta ? (x.primeiraResposta.getTime() - x.abertoEm.getTime()) / 60_000 : null;
                      const duracao = x.encerradoEm ? (x.encerradoEm.getTime() - x.abertoEm.getTime()) / 60_000 : null;
                      return (
                        <tr key={x.id} className="border-b border-border">
                          <td className={`px-4 text-fg-secondary ${COLUNA_PELO_CONTEUDO}`}>{formatInstantDateTime(x.abertoEm, { dateStyle: "short", timeStyle: "short" })}</td>
                          <td className="px-4">
                            <TextoDaCelula>
                              <Link href={`/atendimento/${x.id}`} className="font-medium text-fg hover:text-brand hover:underline">
                                {n.titulo}
                              </Link>
                            </TextoDaCelula>
                          </td>
                          <td className="px-4 text-fg-secondary">{x.sectorCode ? sectorLabel(maps.labels, x.sectorCode) : "Triagem"}</td>
                          <td className="px-4 text-fg-secondary">{quem ? (pessoa.get(quem) ?? "—") : "—"}</td>
                          <td className="px-4 text-fg-secondary">
                            <TextoDaCelula>{x.situacao === "ENCERRADO" ? (x.desfechoTexto ?? "Encerrado") : ROTULO_DA_SITUACAO[x.situacao]}</TextoDaCelula>
                          </td>
                          <td className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>{duracaoLegivel(primeira)}</td>
                          <td className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>{duracaoLegivel(duracao)}</td>
                          <td className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>{x.nota ?? (x.notaPedidaEm ? "sem resposta" : "—")}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TabelaPadrao>
              <Pagination
                page={pagina}
                totalPages={totalDePaginas}
                total={r.total}
                rotulo={r.total === 1 ? "atendimento" : "atendimentos"}
                rotuloDaNavegacao="Páginas do histórico"
                buildHref={hrefDaPagina}
              />
            </section>
          </>
        )}
      </section>

      <section id="avaliacao-da-equipe" aria-labelledby="titulo-avaliacao-da-equipe" className="mt-8 scroll-mt-6">
        <h2 id="titulo-avaliacao-da-equipe" className="text-card-title font-semibold text-fg mb-3">
          Avaliação da equipe
        </h2>
        <AvaliacaoDaEquipe tenantId={tenantId} role={c.ctx.role} />
      </section>
    </PageContainer>
  );
}

function Tabela({ titulo, primeira, linhas, nome }: { titulo: string; primeira: string; linhas: LinhaDoGrupo[]; nome: (chave: string | null) => string }) {
  return (
    <section>
      <h3 className="text-ui font-semibold text-fg mb-2">{titulo}</h3>
      {linhas.length === 0 ? (
        <VazioDeSecao>Nada no período.</VazioDeSecao>
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-[520px]">
            <thead>
              <tr>
                <th className="px-4">{primeira}</th>
                <th className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>Atendimentos</th>
                <th className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>1ª resposta</th>
                <th className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>Até encerrar</th>
                <th className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>Nota</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.chave ?? "-"} className="border-b border-border">
                  <td className="px-4 text-fg">
                    <TextoDaCelula>{nome(l.chave)}</TextoDaCelula>
                  </td>
                  <td className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>
                    {l.total}
                    <span className="text-fg-muted"> ({l.encerrados} enc.)</span>
                  </td>
                  <td className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>{duracaoLegivel(l.primeiraResposta)}</td>
                  <td className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>{duracaoLegivel(l.ateEncerrar)}</td>
                  <td className={`px-4 ${COLUNA_PELO_CONTEUDO}`}>{l.notaMedia === null ? "—" : `${nota(l.notaMedia)} (${l.notas})`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
    </section>
  );
}
