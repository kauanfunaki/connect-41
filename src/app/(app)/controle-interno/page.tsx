import Link from "next/link";
import { redirect } from "next/navigation";
import { ClipboardList } from "lucide-react";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { CascoDaTabela } from "@/components/shared/CascoDaTabela";
import { BotaoDeExportar } from "@/components/shared/BotaoDeExportar";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao } from "@/components/shared/ListaResponsiva";
import { formatCalendarDate, formatInstantDate } from "@/lib/format";
import { FiltrosDosItens } from "@/components/tech-interno/FiltrosDosItens";
import { listarFiltrosSalvos } from "@/lib/tech-interno/filtrosSalvosServidor";
import { VisoesDoControle, AcoesDoControle, enderecoDaVisao, opcoesDeResponsavel } from "@/components/tech-interno/NavegacaoTech";
import { VisoesTech } from "@/components/tech-interno/VisoesTech";
import { SituacaoTech } from "@/components/tech-interno/SituacaoTech";
import { listarItens, opcoesTech } from "@/lib/tech-interno/servidor";
import { LembrarDaLista } from "@/components/tech-interno/VoltaDaLista";
import { MODULO_TECH_INTERNO, ROTA_TECH_INTERNO, TIPOS, SITUACOES, SITUACAO_EM_CURSO, PRIORIDADES, EM_ABERTO, PERIODOS_DE_CONCLUSAO, hojeEmSaoPaulo, filtrosDaLista, intervaloDeConclusao, rotuloDoPr, enderecoDoItem, nomeDoSistema, LINK_DO_ITEM } from "@/lib/tech-interno/regras";
import { setoresDoModulo } from "@/lib/modules";
import { Prioridade } from "@/components/ui/Prioridade";
import { nivelDoControleInterno } from "@/lib/prioridade";

export const dynamic = "force-dynamic";

export default async function ControleInternoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_TECH_INTERNO);
  const params = await searchParams;
  // Abre nos itens da pessoa logada (02/12/2026, melhoria-943): sem o
  // parâmetro vale "Comigo", e "todos" tira o filtro (`filtrosDaLista`).
  const filtros = filtrosDaLista(params);
  // A Agenda do controle interno saiu (lote C de 03/11/2026): os prazos dos
  // itens estão na Agenda geral, filtrada no setor do Tech.
  const setorDoTech = (await setoresDoModulo(ctx.tenantId!, MODULO_TECH_INTERNO))?.[0] ?? "tech";
  const agendaHref = `/agenda?view=mes&setor=${encodeURIComponent(setorDoTech)}`;
  if (filtros.view === "agenda") redirect(agendaHref);
  const view = filtros.view === "kanban" ? "kanban" : "lista";
  const [lista, opcoes, podeEditar, filtrosSalvos] = await Promise.all([
    listarItens(ctx, filtros), opcoesTech(ctx), podeNoModulo(ctx, MODULO_TECH_INTERNO, "agir"), listarFiltrosSalvos(ctx),
  ]);
  const hrefPagina = (page: number) => {
    const q = new URLSearchParams(); for (const [k, v] of Object.entries(params)) if (typeof v === "string" && k !== "pagina") q.set(k, v);
    q.set("page", String(page)); return `${ROTA_TECH_INTERNO}?${q}`;
  };
  const hoje = hojeEmSaoPaulo();
  // O recorte que está à vista, para o "Voltar para a lista" do item. Fica na
  // aba do navegador (`LembrarDaLista`), não mais no endereço do item (10/11/2026).
  const atual = new URLSearchParams(); for (const [k, v] of Object.entries(params)) if (typeof v === "string" && k !== "voltar") atual.set(k, v);
  const voltar = atual.toString() ? `${ROTA_TECH_INTERNO}?${atual}` : ROTA_TECH_INTERNO;
  const hrefVisao = (view: string, month = filtros.month) => {
    const propria = enderecoDaVisao(view); if (propria) return propria;
    const q = new URLSearchParams(); for (const [k, v] of Object.entries(params)) if (typeof v === "string" && k !== "page" && k !== "pagina") q.set(k, v);
    q.set("visao", view); q.set("mes", month); return `${ROTA_TECH_INTERNO}?${q}`;
  };
  // O "Ver todos na lista" de cada coluna do Kanban: os mesmos filtros, com a situação da coluna.
  const verTodos = Object.fromEntries((Object.keys(SITUACOES) as (keyof typeof SITUACOES)[]).map(s => {
    const q = new URLSearchParams(); for (const [k, v] of Object.entries(params)) if (typeof v === "string" && !["page", "pagina", "visao", "situacao"].includes(k)) q.set(k, v);
    q.set("visao", "lista"); q.set("situacao", s); return [s, `${ROTA_TECH_INTERNO}?${q}`];
  })) as Record<keyof typeof SITUACOES, string>;
  const prazoDoItem =(item: typeof lista.items[number]) => {
    const atrasado = item.dueDate && item.dueDate.toISOString().slice(0, 10) < hoje && (EM_ABERTO as readonly string[]).includes(item.status);
    return <span className={atrasado ? "text-danger font-medium" : ""}>{item.dueDate ? formatCalendarDate(item.dueDate) : "Sem prazo"}{atrasado ? " · Atrasado" : ""}</span>;
  };
  const nomeSistema = (item: typeof lista.items[number]) => nomeDoSistema(item, true);
  // A aba Entregas saiu (02/12/2026, melhoria-956): o período de conclusão é
  // filtro e o PR é coluna. "Concluído em" aparece quando a lista pode ter
  // concluídos — com o período, ou com a situação Concluído ou Todos.
  const conclusao = filtros.completed ? intervaloDeConclusao(filtros.completed) : null;
  // Os planejados de um período (04/12/2026, MEL-1051): só chegam pelo "Ver na
  // lista" do Resumo, e o campo só aparece com eles, para a etiqueta dizer as datas.
  const planejado = filtros.planned ? intervaloDeConclusao(filtros.planned) : null;
  // Os cancelados de um período (10/12/2026, BUG-1301): como os planejados, só
  // chegam pelo "Ver na lista" do Resumo, e o campo só aparece com eles.
  const cancelamento = filtros.canceled ? intervaloDeConclusao(filtros.canceled) : null;
  const comConclusao = !!conclusao || filtros.status === "DONE" || filtros.status === "ALL";
  const colunas = ["Título", "Tipo", "Prioridade", "Sistema", "Situação", "Responsável", "Data de abertura", "Prazo", ...(comConclusao ? ["Concluído em"] : []), "PR"];
  const doPr = (item: typeof lista.items[number]) => item.prUrl
    ? <a href={item.prUrl} target="_blank" rel="noreferrer" title={item.prUrl} className="relative z-10 rounded-sm text-fg-secondary underline-offset-2 hover:text-brand hover:underline">{rotuloDoPr(item.prUrl)}<span className="sr-only"> (abre o PR em outra aba)</span></a>
    : <span className="text-fg-muted">—</span>;
  // O Exportar leva os filtros da tela, sem a página e a visão.
  const exportar = new URLSearchParams(); for (const [k, v] of Object.entries(params)) if (typeof v === "string" && !["page", "pagina", "visao", "mes", "voltar"].includes(k)) exportar.set(k, v);
  // O Kanban ocupa a altura da tela, sem rolagem de lado (lote C de 03/11/2026).
  return <PageContainer className={view === "kanban" ? "h-full flex flex-col" : ""}>
    <LembrarDaLista endereco={voltar} dosItens />
    <PageHeader title="Controle interno"
      action={<AcoesDoControle podeEditar={podeEditar} novoHref={`${ROTA_TECH_INTERNO}/novo`} visao={{ ativa: view, lista: hrefVisao("lista"), kanban: hrefVisao("kanban") }} />} />
    <div className="flex-shrink-0"><VisoesDoControle ativa={view} href={v => hrefVisao(v)} /></div>
    <CascoDaTabela className={view === "kanban" ? "flex min-h-0 flex-1 flex-col" : ""} buscaAEsquerda contagem={`${lista.total} ${lista.total === 1 ? "item" : "itens"}`} busca={<DebouncedSearchInput key={filtros.q} paramName="q" placeholder="Buscar título ou descrição" />} filtros={<FiltrosDosItens salvos={filtrosSalvos} campos={[
      { chave: "situacao", rotulo: "Situação", vazioLabel: view === "kanban" || conclusao || cancelamento ? "Todas" : "Em aberto", opcoes: [...Object.entries(SITUACOES).map(([value, label]) => ({ value, label })), { value: SITUACAO_EM_CURSO, label: "Em andamento ou validação" }, ...(view !== "kanban" || filtros.status === "ALL" ? [{ value: "ALL", label: "Todos" }] : [])] },
      { chave: "tipo", rotulo: "Tipo", opcoes: Object.entries(TIPOS).map(([value, label]) => ({ value, label })) },
      { chave: "prioridade", rotulo: "Prioridade", opcoes: PRIORIDADES.map((label, i) => ({ value: String(i), label })) },
      { chave: "sistema", rotulo: "Sistema", opcoes: [{ value: "NONE", label: "Sem sistema" }, { value: "NEW", label: "Novo sistema" }, ...opcoes.sistemas.map(s => ({ value: s.chave, label: `${s.nome}${s.ativo ? "" : " (inativo)"}` }))] },
      // "Comigo" é o padrão (sem o parâmetro, ou "me" de um filtro salvo): a etiqueta fica sempre à vista (04/12/2026).
      { chave: "responsavel", rotulo: "Responsável", padrao: "me", sempreVisivel: true, opcoes: opcoesDeResponsavel(opcoes.users) },
      { chave: "atrasados", rotulo: "Prazo", vazioLabel: "Todos", opcoes: [{ value: "1", label: "Atrasados" }] },
      // O período do Resumo ("AAAA-MM-DD_AAAA-MM-DD") entra como opção, para a etiqueta dizer as datas.
      { chave: "concluido", rotulo: "Concluído em", vazioLabel: "Qualquer data", opcoes: [...PERIODOS_DE_CONCLUSAO.map(p => ({ value: p.chave, label: p.rotulo })), ...(conclusao && !PERIODOS_DE_CONCLUSAO.some(p => p.chave === filtros.completed) ? [{ value: filtros.completed!, label: conclusao.rotulo }] : [])] },
      ...(planejado ? [{ chave: "planejado", rotulo: "Planejados", vazioLabel: "Qualquer data", opcoes: [{ value: filtros.planned!, label: planejado.rotulo }] }] : []),
      ...(cancelamento ? [{ chave: "cancelado", rotulo: "Cancelado em", vazioLabel: "Qualquer data", opcoes: [{ value: filtros.canceled!, label: cancelamento.rotulo }] }] : []),
    ]} />} acoes={view === "lista" ? <BotaoDeExportar href={`${ROTA_TECH_INTERNO}/exportar${exportar.size ? `?${exportar}` : ""}`} descricoes={{ xlsx: "A lista filtrada, todas as páginas, numa Tabela do Excel.", csv: "A lista filtrada, separada por ponto e vírgula." }} /> : undefined}>
      {view === "kanban" ? <div className="min-h-0 flex-1 rounded-lg border border-border bg-surface"><VisoesTech today={hoje} canEdit={podeEditar} totais={lista.porSituacao ?? {}} verTodos={verTodos} items={lista.items.map(item => ({ id: item.id, endereco: enderecoDoItem(item), title: item.title, type: item.type, status: item.status, priority: item.priority, version: item.version, dueDate: item.dueDate?.toISOString().slice(0, 10) ?? null, assignee: item.assignee?.name ?? null, system: nomeSistema(item), prUrl: item.prUrl, commitSha: item.commitSha }))} /></div> : !lista.items.length ? <EmptyState icon={<ClipboardList />} title="Nenhum item neste recorte" description="Cadastre uma pendência ou ajuste os filtros para encontrar outros itens." /> : <>
        <CartoesNoCelular>{lista.items.map(item => <Cartao key={item.id} className="relative cursor-pointer hover:bg-surface-hover">
          <TopoDoCartao nome={<Link className={`text-fg hover:text-brand ${LINK_DO_ITEM}`} href={enderecoDoItem(item)}>{item.title}</Link>} />
          {/* A prioridade pelo `ui/Prioridade` (05/12/2026, MEL-1067); no cartão a Média, o padrão, fica de fora. */}
          <InfoDoCartao><span className="inline-flex flex-wrap items-center gap-x-3">{TIPOS[item.type]}{nivelDoControleInterno(item.priority) !== "media" && <Prioridade nivel={nivelDoControleInterno(item.priority)} />}</span></InfoDoCartao><InfoDoCartao>{nomeSistema(item)}</InfoDoCartao>
          <InfoDoCartao>{item.assignee?.name ?? "Sem responsável"} · {prazoDoItem(item)}</InfoDoCartao>
          <InfoDoCartao>Aberto em {formatInstantDate(item.createdAt)}{item.completedAt && ` · Concluído em ${formatInstantDate(item.completedAt)}`}</InfoDoCartao>
          {item.prUrl && <InfoDoCartao>PR {doPr(item)}</InfoDoCartao>}
          <PeDoCartao><SituacaoTech key={`${item.id}:${item.version}`} forma="selo" id={item.id} titulo={item.title} status={item.status} version={item.version} podeEditar={podeEditar} prUrl={item.prUrl} commitSha={item.commitSha} /></PeDoCartao>
        </Cartao>)}</CartoesNoCelular>
        <TabelaNoDesktop padrao><table className="w-full text-ui"><thead><tr>{colunas.map(label => <th key={label} className="text-left px-4 py-3 font-medium text-fg-secondary">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-border">{lista.items.map(item => <tr key={item.id} className="relative cursor-pointer hover:bg-surface-hover">
            <td className="px-4 py-3 min-w-48 max-w-xs break-words"><Link href={enderecoDoItem(item)} className={`font-medium text-fg hover:text-brand ${LINK_DO_ITEM}`}>{item.title}</Link></td>
            <td className="px-4 py-3">{TIPOS[item.type]}</td><td className="px-4 py-3"><Prioridade nivel={nivelDoControleInterno(item.priority)} /></td>
            <td className="px-4 py-3 break-words max-w-48">{nomeSistema(item)}</td><td className="relative h-12 w-44 min-w-40 !p-0"><SituacaoTech key={`${item.id}:${item.version}`} id={item.id} titulo={item.title} status={item.status} version={item.version} podeEditar={podeEditar} prUrl={item.prUrl} commitSha={item.commitSha} /></td>
            <td className="px-4 py-3">{item.assignee?.name ?? "Sem responsável"}</td>
            <td className="px-4 py-3 whitespace-nowrap tabular-nums">{formatInstantDate(item.createdAt)}</td><td className="px-4 py-3 whitespace-nowrap">{prazoDoItem(item)}</td>
            {comConclusao && <td className="px-4 py-3 whitespace-nowrap tabular-nums">{item.completedAt ? formatInstantDate(item.completedAt) : <span className="text-fg-muted">—</span>}</td>}
            <td className="px-4 py-3 whitespace-nowrap">{doPr(item)}</td>
          </tr>)}</tbody>
        </table></TabelaNoDesktop>
      </>}
    </CascoDaTabela>
    {view === "lista" && lista.pages > 1 && <nav aria-label="Paginação" className="flex flex-wrap justify-end items-center gap-3 mt-4 text-helper">
      {lista.page > 1 && <Button variant="secondary" size="sm" href={hrefPagina(lista.page - 1)}>Anterior</Button>}
      <span>Página {lista.page} de {lista.pages}</span>{lista.page < lista.pages && <Button variant="secondary" size="sm" href={hrefPagina(lista.page + 1)}>Próxima</Button>}
    </nav>}
  </PageContainer>;
}
