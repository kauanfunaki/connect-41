import Link from "next/link";
import { CalendarRange, ChevronLeft, ChevronRight } from "lucide-react";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { MODULO_TECH_INTERNO, PESO_DO_TAMANHO, ROTA_TECH_INTERNO, TIPOS, enderecoDoItem, hojeEmSaoPaulo, periodoDeConclusaoEntre } from "@/lib/tech-interno/regras";
import { NOME_DO_PERIODO_DO_RESUMO, PERIODOS_DO_RESUMO, PERIODO_PADRAO_DO_RESUMO, deslocarPeriodo, type ItemParaResumo, type PeriodoDoResumo } from "@/lib/tech-interno/resumo";
import { agrupamentoDoRitmo, ritmoDoPeriodo, type AgrupamentoDoRitmo, type GrupoDoRitmo } from "@/lib/tech-interno/ritmo";
import { cartoesDeEntrega, cartoesDoFluxo, lerTelaDoResumo } from "@/lib/tech-interno/resumoPorPessoa";
import { carregarResumo } from "@/lib/tech-interno/resumoServidor";
import { formatInstantDate } from "@/lib/format";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { ColunasPareadas } from "@/components/shared/Graficos";
import { BotaoDeExportar } from "@/components/shared/BotaoDeExportar";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { BotaoDaDica } from "@/components/ui/BotaoDaDica";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { Selo } from "@/components/ui/Selo";
import { SeletorDePessoaDoResumo } from "@/components/tech-interno/SeletorDePessoaDoResumo";
import { TabelaPorPessoa } from "@/components/produtividade/TabelaPorPessoa";
import { GithubDaPessoa } from "@/components/produtividade/GithubDaPessoa";

export const dynamic = "force-dynamic";

// O resumo do período do Controle interno (06/11/2026, pedido de 05/11): o que
// foi concluído, o que está em andamento e o que está planejado, no dia, na
// semana, no mês ou no ano. O mesmo resumo que a IA lê pelo MCP e pela API
// (`resumo_do_periodo`).
//
// Desde 02/12/2026 (melhoria-956, P7 alternativa D — "Resumo por pessoa, com o
// GitHub dentro"): o filtro de Pessoa, os números de entrega (pontos, ciclo,
// retrabalho, chamados), o fluxo de agora e a tabela por pessoa, que eram do
// Painel da Produtividade (fora do ar desde 09/11) e da aba Entregas (saiu).
// Com uma pessoa escolhida, o GitHub dela. "Copiar resumo" virou "Exportar":
// a lista dos concluídos em CSV e Excel e o resumo em PDF.

const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

function Linha({ item, detalhe }: { item: ItemParaResumo; detalhe: React.ReactNode }) {
  const contexto = [TIPOS[item.type], item.systemName, item.assigneeName ?? "Sem responsável"].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <Link href={enderecoDoItem(item)} className="text-fg font-medium underline-offset-2 hover:text-brand hover:underline break-words">
          {item.title}
        </Link>
        <p className="text-helper text-fg-secondary">{contexto}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-helper text-fg-secondary sm:justify-end sm:text-right">{detalhe}</div>
    </li>
  );
}

// As quatro listas recolhidas (melhoria-822, 25/11/2026): começam fechadas, com
// a contagem na linha; o gráfico do ritmo é o que se lê primeiro.
function Secao({ id, titulo, vazio, children, quantos }: { id: string; titulo: string; vazio: string; quantos: number; children: React.ReactNode }) {
  return (
    <div id={id} className="scroll-mt-20">
      <BlocoRecolhivel titulo={titulo} resumo={quantos} className="bg-surface shadow-xs">
        {quantos === 0 ? <p className="pb-1 text-ui text-fg-muted">{vazio}</p> : <ul className="divide-y divide-border">{children}</ul>}
      </BlocoRecolhivel>
    </div>
  );
}

function Titulo({ id, children, apoio }: { id: string; children: React.ReactNode; apoio?: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
      <h2 id={id} className="text-section font-semibold text-fg">{children}</h2>
      {apoio && <p className="text-fs-2 text-fg-muted">{apoio}</p>}
    </div>
  );
}

const POR_GRUPO: Record<AgrupamentoDoRitmo, string> = { dia: "por dia", semana: "por semana", mes: "por mês" };

/** O dia, a semana ou o mês por extenso na dica e na tabela acessível. */
function dicaDoGrupo(g: GrupoDoRitmo, agrupamento: AgrupamentoDoRitmo) {
  const nome = agrupamento === "semana" ? `Semana de ${g.descricao}` : g.descricao;
  return g.contemHoje ? `${nome} (${agrupamento === "dia" ? "hoje" : agrupamento === "semana" ? "esta semana" : "este mês"})` : nome;
}

export default async function ResumoTechPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_TECH_INTERNO), params = await searchParams;
  const hoje = hojeEmSaoPaulo();
  const tela = lerTelaDoResumo(params, hoje, ctx.userId);
  const { periodo, dataIso } = tela;
  const d = await carregarResumo(ctx, periodo, dataIso, tela.pessoa);
  const r = d.resumo, pessoaId = d.pessoa?.id ?? null;

  const RESUMO = `${ROTA_TECH_INTERNO}/resumo`;
  // A semana é o padrão e não vai na URL (MEL-976): o "Filtros" lê a ausência
  // do `periodo` como "Semana", e um `?periodo=semana` escrito apareceria como
  // filtro ligado.
  const consulta = (p: PeriodoDoResumo, data: string, pessoa: string | null) => {
    const q = new URLSearchParams();
    if (p !== PERIODO_PADRAO_DO_RESUMO) q.set("periodo", p);
    if (data !== hoje) q.set("data", data);
    if (pessoa) q.set("pessoa", pessoa);
    return q.toString();
  };
  const href = (p: PeriodoDoResumo, data: string, pessoa = pessoaId) => `${RESUMO}?${consulta(p, data, pessoa)}`;
  const contemHoje = r.primeiroDia <= hoje && hoje <= r.ultimoDia;
  const nada = !r.concluidos.length && !r.emAndamento.length && !r.planejados.length && !r.cancelados.length;
  const agrupamento = agrupamentoDoRitmo(periodo);
  const ritmo = ritmoDoPeriodo(periodo, r, r, hoje);
  // O Exportar: a lista dos concluídos no período (o filtro "Concluído em" da
  // lista, com a mesma pessoa) e o PDF deste resumo.
  const daLista = new URLSearchParams({ concluido: periodoDeConclusaoEntre(r.primeiroDia, r.ultimoDia), responsavel: pessoaId ?? "todos" });
  const naLista = (situacao?: string) => {
    const q = new URLSearchParams({ responsavel: pessoaId ?? "todos" });
    if (situacao) q.set("situacao", situacao);
    return `${ROTA_TECH_INTERNO}?${q}`;
  };
  const nomeDoPeriodo = `${NOME_DO_PERIODO_DO_RESUMO[periodo]} de ${r.rotulo}`;

  return (
    <PageContainer>
      <PageHeader
        title="Resumo do Controle interno"
        action={
          <div className="flex flex-wrap gap-2">
            <BotaoDeExportar
              href={`${ROTA_TECH_INTERNO}/exportar?${daLista}`}
              descricoes={{ xlsx: "Os concluídos do período, numa Tabela do Excel.", csv: "Os concluídos do período, separados por ponto e vírgula." }}
              pdf={{ href: `${RESUMO}/pdf?${consulta(periodo, dataIso, pessoaId)}`, titulo: "PDF do resumo", descricao: "Os números e as listas do período, para enviar." }}
            />
            <Button href={ROTA_TECH_INTERNO} variant="secondary" size="sm">Controle interno</Button>
          </div>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        {/* Dia, Semana, Mês e Ano eram uma fileira de botões (02/12/2026,
            MEL-976, decisão 56): período é filtro. Segue em ?periodo=; a data
            e a pessoa ficam. */}
        <FiltrosDaTela
          campos={[
            {
              chave: "periodo",
              rotulo: "Período",
              vazioLabel: NOME_DO_PERIODO_DO_RESUMO[PERIODO_PADRAO_DO_RESUMO],
              sempreVisivel: true,
              opcoes: PERIODOS_DO_RESUMO.filter((p) => p.chave !== PERIODO_PADRAO_DO_RESUMO).map((p) => ({ value: p.chave, label: p.rotulo })),
            },
          ]}
        />
        <nav aria-label="Outro período" className="flex items-center gap-1">
          <Button href={href(periodo, deslocarPeriodo(periodo, dataIso, -1))} variant="ghost" size="sm" aria-label={`${NOME_DO_PERIODO_DO_RESUMO[periodo]} anterior`}>
            <ChevronLeft size={14} aria-hidden />
          </Button>
          <span className="min-w-36 text-center text-ui font-medium text-fg" aria-live="polite">{r.rotulo}</span>
          <Button href={href(periodo, deslocarPeriodo(periodo, dataIso, 1))} variant="ghost" size="sm" aria-label={`${NOME_DO_PERIODO_DO_RESUMO[periodo]} seguinte`}>
            <ChevronRight size={14} aria-hidden />
          </Button>
          {!contemHoje && <Button href={href(periodo, hoje)} variant="ghost" size="sm">Hoje</Button>}
        </nav>
        <SeletorDePessoaDoResumo pessoas={d.pessoas} pessoaId={pessoaId} base={href(periodo, dataIso, null)} />
      </div>

      {/* Os números de entrega do período (do Painel da Produtividade). */}
      <section aria-label={`Números de entrega${d.pessoa ? ` de ${d.pessoa.name}` : " do time"}`}>
        <FaixaDeTotais
          compacta
          className="mb-2"
          itens={cartoesDeEntrega(d.numeros, !!d.pessoa).map((c) => ({ rotulo: c.rotulo, valor: c.valor, detalhe: c.detalhe }))}
        />
        {/* Menos texto (MEL-979): os pesos ficam à vista; quando a entrega pontua e o que é retrabalho foram para o "?". */}
        <p className="mb-5 flex items-center gap-1 text-micro text-fg-muted">
          <span>
            Pontos: P = {PESO_DO_TAMANHO.P}, M = {PESO_DO_TAMANHO.M}, G = {PESO_DO_TAMANHO.G}.
          </span>
          <BotaoDaDica
            rotulo="os pontos"
            dica="Só pontua a entrega que passou por “Em validação” e tem tamanho. Retrabalho são os itens que dizem ter vindo de uma entrega do período."
          />
        </p>
      </section>

      {/* O ritmo do período (melhoria-822): concluídos × entradas, nas colunas
          em degradê da Home. No dia não há o que desenhar. */}
      {agrupamento && ritmo && (
        <Card className="mb-5 p-5">
          <ColunasPareadas
            titulo={`Ritmo: concluídos e entradas ${POR_GRUPO[agrupamento]}`}
            series={["Concluídos", "Entradas"]}
            vazio="Nenhum item concluído nem entrada neste período."
            pares={ritmo.map((g) => ({
              chave: g.primeiroDia,
              rotulo: g.rotulo,
              valores: [g.concluidos, g.entradas] as const,
              dica: dicaDoGrupo(g, agrupamento),
              destaque: g.contemHoje,
            }))}
          />
        </Card>
      )}

      {/* Com uma pessoa, o GitHub dela, como contexto (era a aba Pessoas da Produtividade). */}
      {d.pessoa && d.github !== undefined && <GithubDaPessoa nome={d.pessoa.name} userId={d.pessoa.id} github={d.github} />}

      <section aria-labelledby="fluxo-agora" className="mb-5">
        <Titulo id="fluxo-agora" apoio="A foto de hoje: não depende do período.">Fluxo agora</Titulo>
        <FaixaDeTotais
          compacta
          destaque={false}
          className=""
          itens={cartoesDoFluxo(d.fluxo).map((c) => ({
            rotulo: c.rotulo,
            valor: c.valor,
            detalhe: c.detalhe,
            tom: c.alerta ? "text-warning-fg" : undefined,
            href: c.situacao ? naLista(c.situacao) : undefined,
          }))}
        />
      </section>

      {!d.pessoa && (
        <section aria-labelledby="por-pessoa" className="mb-5">
          <Titulo id="por-pessoa" apoio="Clique no nome para ver o Resumo da pessoa.">Por pessoa</Titulo>
          <TabelaPorPessoa
            pessoas={d.porPessoa}
            github={d.github}
            titulo={`Entregas por pessoa — ${nomeDoPeriodo}`}
            hrefDaPessoa={(id) => href(periodo, dataIso, id)}
            emAndamento={d.fluxo.emAndamentoPorPessoa}
          />
        </section>
      )}

      {nada ? (
        <Card>
          <EmptyState
            icon={<CalendarRange />}
            title="Nada neste período"
            description={d.pessoa ? `Nenhum item de ${d.pessoa.name} foi concluído, cancelado ou planejado aqui, e não há item em andamento.` : "Nenhum item foi concluído, cancelado ou planejado aqui, e não há item em andamento."}
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          <Secao id="concluidos" titulo="Concluídos no período" quantos={r.concluidos.length} vazio="Nenhum item concluído neste período.">
            {r.concluidos.map((i) => (
              <Linha key={i.id} item={i} detalhe={<>
                <span>Concluído em {formatInstantDate(i.em)}</span>
                {i.prUrl && <a href={i.prUrl} target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-brand hover:underline">PR</a>}
              </>} />
            ))}
          </Secao>
          <Secao id="em-andamento" titulo="Em andamento agora" quantos={r.emAndamento.length} vazio="Nenhum item em andamento.">
            {r.emAndamento.map((i) => (
              <Linha key={i.id} item={i} detalhe={<>
                <Selo tom={i.status === "VALIDATION" ? "atencao" : "marca"}>{i.status === "VALIDATION" ? "Em validação" : "Em andamento"}</Selo>
                {!i.mexidoNoPeriodo && <span>sem alteração no período</span>}
                {i.dueDate && <span>prazo {dataBr(i.dueDate)}</span>}
              </>} />
            ))}
          </Secao>
          <Secao id="planejados" titulo="Planejados" quantos={r.planejados.length} vazio="Nenhum item pendente entrou ou vence neste período.">
            {r.planejados.map((i) => (
              <Linha key={i.id} item={i} detalhe={<>
                {i.entrouNoPeriodo && <span>entrou em {formatInstantDate(i.createdAt)}</span>}
                {i.dueDate && <span>prazo {dataBr(i.dueDate)}</span>}
              </>} />
            ))}
          </Secao>
          <Secao id="cancelados" titulo="Cancelados no período" quantos={r.cancelados.length} vazio="Nenhum item cancelado neste período.">
            {r.cancelados.map((i) => <Linha key={i.id} item={i} detalhe={<span>Cancelado em {formatInstantDate(i.em)}</span>} />)}
          </Secao>
        </div>
      )}
    </PageContainer>
  );
}
