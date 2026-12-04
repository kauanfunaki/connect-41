import Link from "next/link";
import { ArrowUpRight, CalendarRange, ChevronLeft, ChevronRight } from "lucide-react";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { MODULO_TECH_INTERNO, PESO_DO_TAMANHO, ROTA_TECH_INTERNO, SITUACOES, enderecoDoItem, hojeEmSaoPaulo, periodoDeConclusaoEntre } from "@/lib/tech-interno/regras";
import { CORES_DA_SITUACAO } from "@/lib/tech-interno/cores";
import { NOME_DO_PERIODO_DO_RESUMO, PERIODOS_DO_RESUMO, PERIODO_PADRAO_DO_RESUMO, deslocarPeriodo, resumoPorSistema, type ItemParaResumo, type PeriodoDoResumo } from "@/lib/tech-interno/resumo";
import { agrupamentoDoRitmo, ritmoDoPeriodo, type AgrupamentoDoRitmo, type GrupoDoRitmo } from "@/lib/tech-interno/ritmo";
import { cartoesDeEntrega, cartoesDoFluxo, lerTelaDoResumo } from "@/lib/tech-interno/resumoPorPessoa";
import { carregarResumo } from "@/lib/tech-interno/resumoServidor";
import { formatInstantDate } from "@/lib/format";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { ColunasPareadas, LinhasDeSituacao, type Segmento } from "@/components/shared/Graficos";
import { BotaoDeExportar } from "@/components/shared/BotaoDeExportar";
import { BotaoDaDica } from "@/components/ui/BotaoDaDica";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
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

const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const diaMesDe = (d: Date) => formatInstantDate(d).slice(0, 5);
const quem = (i: ItemParaResumo) => i.assigneeName ?? "Sem responsável";

/** Quantos itens cada coluna do período mostra; o resto, pelo link da lista. */
const NA_COLUNA = 3;

// As quatro listas do fim do Resumo viraram quatro colunas (04/12/2026,
// MEL-1051, alternativa C dos Ajustes Gerais 2): a contagem, os três itens mais
// recentes e o link para a lista com o mesmo recorte. Abertas, as listas
// recolhidas de antes (melhoria-822) viravam dezenas de linhas iguais. A cor da
// situação no topo, como as colunas do Kanban.
function ColunaDoPeriodo({ id, titulo, situacao, quantos, itens, ver, vazio }: {
  id: string; titulo: string; situacao: keyof typeof SITUACOES; quantos: number;
  itens: { item: ItemParaResumo; detalhe: string }[]; ver: { href: string; texto: string }; vazio: string;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} className="flex min-w-0 flex-col gap-2.5 rounded-lg border border-t-4 border-border bg-surface p-4 shadow-xs" style={{ borderTopColor: CORES_DA_SITUACAO[situacao].fundo }}>
      <header className="flex items-center gap-2">
        <h3 id={`${id}-titulo`} className="text-ui font-semibold text-fg">{titulo}</h3>
        <span className="ml-auto font-display text-metric font-semibold leading-none text-fg tabular-nums">{quantos}</span>
      </header>
      {itens.length === 0 ? <p className="border-t border-border pt-2.5 text-helper text-fg-muted">{vazio}</p> : (
        <ul className="flex flex-col">
          {itens.map(({ item, detalhe }) => (
            <li key={item.id} className="flex min-w-0 flex-col gap-0.5 border-t border-border py-2">
              <Link href={enderecoDoItem(item)} className="truncate text-ui font-medium text-fg underline-offset-2 hover:text-brand hover:underline" title={item.title}>{item.title}</Link>
              <span className="truncate text-micro text-fg-muted">{detalhe}</span>
            </li>
          ))}
        </ul>
      )}
      {quantos > 0 && (
        <Link href={ver.href} className="mt-auto inline-flex items-center gap-1 self-start text-fs-2 font-semibold text-brand underline-offset-2 hover:underline">
          {ver.texto}<ArrowUpRight size={13} aria-hidden />
        </Link>
      )}
    </section>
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
  const doPeriodo = periodoDeConclusaoEntre(r.primeiroDia, r.ultimoDia);
  const daLista = new URLSearchParams({ concluido: doPeriodo, responsavel: pessoaId ?? "todos" });
  const naLista = (situacao?: string) => {
    const q = new URLSearchParams({ responsavel: pessoaId ?? "todos" });
    if (situacao) q.set("situacao", situacao);
    return `${ROTA_TECH_INTERNO}?${q}`;
  };
  // Cada lista do período na lista do Controle interno (MEL-1051), com a mesma
  // pessoa e, no gráfico, o sistema: os concluídos pelo "Concluído em", os
  // planejados pelo filtro novo "planejado", os em andamento no Kanban (são
  // duas situações, Em andamento e Em validação) e os cancelados pela situação.
  const recorte = (lista: "concluidos" | "emAndamento" | "planejados" | "cancelados", sistema?: string | null) => {
    const q = new URLSearchParams({ responsavel: pessoaId ?? "todos" });
    if (lista === "concluidos") q.set("concluido", doPeriodo);
    if (lista === "planejados") q.set("planejado", doPeriodo);
    if (lista === "emAndamento") q.set("visao", "kanban");
    if (lista === "cancelados") q.set("situacao", "CANCELED");
    if (sistema) q.set("sistema", sistema);
    return `${ROTA_TECH_INTERNO}?${q}`;
  };
  const nomeDoPeriodo = `${NOME_DO_PERIODO_DO_RESUMO[periodo]} de ${r.rotulo}`;
  const porSistema = resumoPorSistema(r);
  const segmentos = (s: (typeof porSistema)[number]): Segmento[] => [
    { chave: "concluidos", rotulo: "Concluídos", valor: s.concluidos, tom: "ok", href: recorte("concluidos", s.chave) },
    { chave: "emAndamento", rotulo: "Em andamento", valor: s.emAndamento, tom: "atencao", href: recorte("emAndamento", s.chave) },
    { chave: "planejados", rotulo: "Planejados", valor: s.planejados, tom: "proximo", href: recorte("planejados", s.chave) },
    { chave: "cancelados", rotulo: "Cancelados", valor: s.cancelados, tom: "neutro", href: recorte("cancelados", s.chave) },
  ];

  return (
    <PageContainer>
      {/* O topo (04/12/2026, MEL-1051, alternativa C dos Ajustes Gerais 2): a
          trilha leva de volta ao Controle interno — saiu o botão "Controle
          interno" —, o título é curto e o período ganha uma barra própria, no
          desenho da barra da lista, com o período em destaque à esquerda e o
          Filtros (Período e Pessoa) à direita. */}
      <Breadcrumb className="mb-2" items={[{ label: "Controle interno", href: ROTA_TECH_INTERNO }, { label: "Resumo" }]} />
      <PageHeader
        title="Resumo"
        action={
          <BotaoDeExportar
            href={`${ROTA_TECH_INTERNO}/exportar?${daLista}`}
            descricoes={{ xlsx: "Os concluídos do período, numa Tabela do Excel.", csv: "Os concluídos do período, separados por ponto e vírgula." }}
            pdf={{ href: `${RESUMO}/pdf?${consulta(periodo, dataIso, pessoaId)}`, titulo: "PDF do resumo", descricao: "Os números e as listas do período, para enviar." }}
          />
        }
      />

      <div className="mb-5 flex min-h-[52px] flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border bg-surface px-4 py-2.5 shadow-xs">
        <nav aria-label="Outro período" className="flex min-w-0 items-center gap-1">
          <Button href={href(periodo, deslocarPeriodo(periodo, dataIso, -1))} variant="ghost" size="sm" aria-label={`${NOME_DO_PERIODO_DO_RESUMO[periodo]} anterior`}>
            <ChevronLeft size={14} aria-hidden />
          </Button>
          <span className="min-w-0 px-1 text-center font-display text-section font-semibold text-fg" aria-live="polite">{nomeDoPeriodo}</span>
          <Button href={href(periodo, deslocarPeriodo(periodo, dataIso, 1))} variant="ghost" size="sm" aria-label={`${NOME_DO_PERIODO_DO_RESUMO[periodo]} seguinte`}>
            <ChevronRight size={14} aria-hidden />
          </Button>
          {!contemHoje && <Button href={href(periodo, hoje)} variant="ghost" size="sm">Hoje</Button>}
        </nav>
        {/* Período é filtro (02/12/2026, MEL-976, decisão 56), em ?periodo=;
            desde 04/12/2026 a Pessoa também mora no Filtros, em ?pessoa=. */}
        <FiltrosDaTela
          naBarra
          className="ml-auto"
          campos={[
            {
              chave: "periodo",
              rotulo: "Período",
              padrao: PERIODO_PADRAO_DO_RESUMO,
              sempreVisivel: true,
              opcoes: PERIODOS_DO_RESUMO.map((p) => ({ value: p.chave, label: p.rotulo })),
            },
            { chave: "pessoa", rotulo: "Pessoa", vazioLabel: "Todas", sempreVisivel: true, opcoes: d.pessoas.map((p) => ({ value: p.id, label: p.name })) },
          ]}
        />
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
        <>
          {/* O período por sistema (MEL-1051, a alternativa B somada à C): uma
              barra por sistema, nas cores do gráfico; cada parte abre a lista
              com aquele sistema e aquele recorte. */}
          <section aria-labelledby="por-sistema" className="mb-5">
            <Titulo id="por-sistema" apoio="Clique numa parte da barra para ver os itens na lista.">O período por sistema</Titulo>
            <Card className="p-5">
              <LinhasDeSituacao
                titulo={`O período por sistema — ${nomeDoPeriodo}`}
                linhas={porSistema.map((s) => ({ chave: s.chave ?? s.nome, rotulo: s.nome, segmentos: segmentos(s) }))}
              />
            </Card>
          </section>

          <section aria-labelledby="itens-do-periodo">
            <Titulo id="itens-do-periodo" apoio={`Os ${NA_COLUNA} mais recentes de cada um.`}>Itens do período</Titulo>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <ColunaDoPeriodo id="concluidos" titulo="Concluídos" situacao="DONE" quantos={r.concluidos.length} vazio="Nenhum item concluído neste período."
                itens={r.concluidos.slice(0, NA_COLUNA).map((i) => ({ item: i, detalhe: `${i.systemName ?? "Sem sistema"} · ${quem(i)} · ${diaMesDe(i.em)}` }))}
                ver={{ href: recorte("concluidos"), texto: r.concluidos.length === 1 ? "Ver na lista" : `Ver os ${r.concluidos.length} na lista` }} />
              <ColunaDoPeriodo id="em-andamento" titulo="Em andamento" situacao="IN_PROGRESS" quantos={r.emAndamento.length} vazio="Nenhum item em andamento."
                itens={r.emAndamento.slice(0, NA_COLUNA).map((i) => ({ item: i, detalhe: `${SITUACOES[i.status]} · ${quem(i)}${i.dueDate ? ` · prazo ${diaMes(i.dueDate)}` : ""}` }))}
                ver={{ href: recorte("emAndamento"), texto: "Ver no Kanban" }} />
              <ColunaDoPeriodo id="planejados" titulo="Planejados" situacao="PENDING" quantos={r.planejados.length} vazio="Nenhum item pendente entrou ou vence neste período."
                itens={r.planejados.slice(0, NA_COLUNA).map((i) => ({ item: i, detalhe: `${i.dueDate ? `prazo ${diaMes(i.dueDate)}` : `entrou em ${diaMesDe(i.createdAt)}`} · ${quem(i)}` }))}
                ver={{ href: recorte("planejados"), texto: r.planejados.length === 1 ? "Ver na lista" : `Ver os ${r.planejados.length} na lista` }} />
              <ColunaDoPeriodo id="cancelados" titulo="Cancelados" situacao="CANCELED" quantos={r.cancelados.length} vazio="Nenhum item cancelado neste período."
                itens={r.cancelados.slice(0, NA_COLUNA).map((i) => ({ item: i, detalhe: `${i.systemName ?? "Sem sistema"} · ${quem(i)} · ${diaMesDe(i.em)}` }))}
                ver={{ href: recorte("cancelados"), texto: "Ver os cancelados na lista" }} />
            </div>
          </section>
        </>
      )}
    </PageContainer>
  );
}
