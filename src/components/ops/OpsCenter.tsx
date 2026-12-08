"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Activity, AlertTriangle, AppWindow, Bot, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock, Copy, FileText, FolderInput, FolderOutput, Globe, History, MoreHorizontal, OctagonAlert, Pencil, Plus, PowerOff, Search, UserRound, X, XCircle } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { Card } from "@/components/ui/Card";
import { Aviso } from "@/components/ui/Aviso";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoComSugestoes } from "@/components/ui/CampoComSugestoes";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais, type ItemDeTotal } from "@/components/ui/FaixaDeTotais";
import { IconButton } from "@/components/ui/IconButton";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CampoData } from "@/components/ui/CampoData";
import { Checkbox } from "@/components/ui/Checkbox";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { formatInstantDateTime } from "@/lib/format";
import { Textarea } from "@/components/ui/Textarea";
import { TextoRecolhivel } from "@/components/ui/TextoRecolhivel";
import { Select } from "@/components/ui/Select";
import { Modal } from "@/components/ui/Modal";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { atividade, caminhoDoEvento, lerRepositorio, ROTULOS_OPS } from "@/lib/ops/regras";
import { hrefDoOps, recorteDosRobos, sinalCurto, visaoDoOps, type RecorteDosRobos, type VisaoDoOps } from "@/lib/ops/tela";
import type { CatalogoOps as Catalogo } from "@/lib/ops/catalogo";
import type { EventoOps, PainelOps, WatcherOps } from "@/lib/ops/tipos";
import styles from "./OpsCenter.module.css";
import { CartaoPequeno, GRADE_DE_CARTOES } from "./CartaoPequeno";
import { CatalogoOps, type AcoesDoCatalogo } from "./CatalogoOps";

const COR: Record<EventoOps["status"], TomDoSelo> = { SUCCESS: "sucesso", ERROR: "perigo", WARNING: "atencao" };
const data = (iso: string | null) => iso ? formatInstantDateTime(new Date(iso)) : "—";
const nomeArquivo = (p: string) => p.split(/[\\/]/).pop() || p;
const numero = (n: number) => Number(n).toLocaleString("pt-BR");
type Situacao = "online" | "unstable" | "offline";
const SITUACOES: Record<Situacao, { label: string; cor: string }> = {
  online: { label: "Online", cor: "text-success-fg" },
  unstable: { label: "Instável", cor: "text-warning-fg" },
  offline: { label: "Offline", cor: "text-danger" },
};
function situacao(w: WatcherOps, agora: number): Situacao {
  const sinal = atividade(w.lastHeartbeatAt, w.isActive, agora);
  if (sinal !== "Em execução") return "offline";
  return w.instabilityReportedAt ? "unstable" : "online";
}
/**
 * A legenda embaixo dos cartões (Notion 07/12, ponto 14): era um parágrafo
 * corrido ("Offline indica…, Instável indica…"). Agora um item por coisa, como
 * a legenda dos gráficos (`shared/Graficos`): a marca, o nome e a frase curta.
 */
const LEGENDA_DAS_SITUACOES: { situacao: Situacao; frase: string }[] = [
  { situacao: "online", frase: "sinal nos últimos 3 minutos" },
  { situacao: "unstable", frase: "comunica, mas tem instabilidade sinalizada" },
  { situacao: "offline", frase: "desativado ou sem sinal há 3 minutos ou mais" },
];

function LegendaDosRobos() {
  return (
    <ul aria-label="Legenda dos cartões" className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-fs-2">
      {LEGENDA_DAS_SITUACOES.map(({ situacao: s, frase }) => (
        <li key={s} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={`size-2 shrink-0 rounded-full bg-current ${SITUACOES[s].cor}`} />
          <span className="font-semibold text-fg">{SITUACOES[s].label}</span>
          <span className="text-fg-secondary">{frase}</span>
        </li>
      ))}
      <li className="inline-flex items-center gap-1.5">
        <MoreHorizontal size={14} aria-hidden className="shrink-0 text-fg-muted" />
        <span className="text-fg-secondary">copia as pastas de entrada e de saída</span>
      </li>
      <li className="inline-flex items-center gap-1.5">
        <Clock size={13} aria-hidden className="shrink-0 text-fg-muted" />
        <span className="text-fg-secondary">contadores do dia no horário de Brasília</span>
      </li>
    </ul>
  );
}

const emBranco = { slug: "", name: "", ownerId: "", description: "", client: "", folderInput: "", folderOutput: "", repository: "", isActive: true };
type Formulario = typeof emBranco;
async function gravar(url: string, method: string, body: unknown) {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Não foi possível salvar. Atualize e tente novamente.");
  return result as { token?: string | null };
}

/**
 * O Orquestrador numa tela só (06/12/2026, MEL-1144, alternativa A do tema 12
 * dos Ajustes Connect): o cabeçalho "Orquestrador" com o Histórico num botão
 * secundário, as abas Robôs, Sites e Apps com a contagem e, na aba Robôs, a
 * faixa de números que é o próprio recorte — clicar em Online ou Offline
 * mostra só esses (`?situacao=`), como pede a D8 da varredura (MEL-1083). Os
 * cartões são os pequenos, de três linhas (`CartaoPequeno`); o resto do robô
 * vai para o "⋯" e o "Ver detalhes". Era uma janela no menu com três itens e
 * um cabeçalho por visão, com o segmento Todos/Online/Offline na barra.
 */
export function OpsCenter({ podeGerir, podeAgir }: { podeGerir: boolean; podeAgir: boolean }) {
  const params = useSearchParams(), toast = useToast();
  const [painel, setPainel] = useState<PainelOps | null>(null);
  const [watcher, setWatcher] = useState(params.get("watcher") ?? "");
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [dia, setDia] = useState(params.get("date") ?? "");
  const [minhas, setMinhas] = useState(params.get("mine") === "1");
  // A visão vem do endereço e não muda aqui dentro: as abas e o Histórico são
  // links, e a página remonta a tela quando a visão muda (`chaveDaTelaDoOps`).
  const [visao] = useState<VisaoDoOps>(() => visaoDoOps(params));
  // O recorte da faixa, lido do endereço a cada navegação (sem remontar).
  const recorte = recorteDosRobos(params);
  const [busca, setBusca] = useState("");
  const [pagina, setPagina] = useState(Math.max(1, Math.min(100000, Number.parseInt(params.get("page") ?? "1", 10) || 1))), [loading, setLoading] = useState(true), [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false), [erroAcao, setErroAcao] = useState(""), [erroRepo, setErroRepo] = useState("");
  const [edicao, setEdicao] = useState<WatcherOps | "novo" | null>(null), [form, setForm] = useState<Formulario>(emBranco);
  const [instabilidade, setInstabilidade] = useState<WatcherOps | null>(null), [nota, setNota] = useState(""), [chamado, setChamado] = useState("");
  const [detalhe, setDetalhe] = useState<EventoOps | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  // Sites e Apps (o catálogo) são lidos aqui: a contagem deles vai nas abas.
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null), [erroCatalogo, setErroCatalogo] = useState("");
  const catalogoRef = useRef<AcoesDoCatalogo>(null);
  const doCatalogo = visao === "sites" || visao === "apps";
  const noHistorico = visao === "history";
  // Aviso de erro fechado no card (28/10/2026): vale para toda a equipe e fica
  // registrado no evento, que continua no histórico.
  async function fecharAviso(e: EventoOps) {
    try { await gravar(`/api/ops/avisos/${encodeURIComponent(e.id)}`, "POST", {}); await atualizar(); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Não foi possível fechar o aviso."); }
  }
  const requisicao = useRef<AbortController | null>(null);
  const query = new URLSearchParams({ page: String(pagina), ...(watcher ? { watcher } : {}), ...(status ? { status } : {}), ...(dia ? { date: dia } : {}), ...(minhas ? { mine: "1" } : {}) }).toString();

  const atualizar = useCallback(async () => {
    requisicao.current?.abort();
    const controller = new AbortController(); requisicao.current = controller;
    const limite = window.setTimeout(() => controller.abort("timeout"), 15000);
    setLoading(true);
    try {
      const response = await fetch(`/api/ops?${query}`, { cache: "no-store", signal: controller.signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível atualizar.");
      if (requisicao.current !== controller) return;
      setPainel(result); setErro("");
    } catch (err) {
      if (requisicao.current === controller && (!controller.signal.aborted || controller.signal.reason === "timeout")) {
        setErro(err instanceof Error && err.name !== "AbortError" ? err.message : "A atualização demorou demais. Tente novamente.");
      }
    } finally { window.clearTimeout(limite); if (requisicao.current === controller) setLoading(false); }
  }, [query]);

  useEffect(() => {
    const inicial = window.setTimeout(() => void atualizar(), 0);
    const intervalo = window.setInterval(() => { if (!document.hidden) void atualizar(); }, 30000);
    const visivel = () => { if (!document.hidden) void atualizar(); };
    document.addEventListener("visibilitychange", visivel);
    return () => { requisicao.current?.abort(); requisicao.current = null; window.clearTimeout(inicial); window.clearInterval(intervalo); document.removeEventListener("visibilitychange", visivel); };
  }, [atualizar]);

  const carregarCatalogo = useCallback(async () => {
    try {
      const r = await fetch("/api/ops/catalogo", { cache: "no-store", signal: AbortSignal.timeout(15000) });
      const json = await r.json(); if (!r.ok) throw new Error(json.error || "Não foi possível carregar.");
      setCatalogo(json); setErroCatalogo("");
    } catch (e) { setErroCatalogo(e instanceof Error ? e.message : "Não foi possível carregar."); }
  }, []);
  useEffect(() => { const t = window.setTimeout(() => void carregarCatalogo(), 0); return () => window.clearTimeout(t); }, [carregarCatalogo]);

  // O recorte fica no endereço para os links do sino abrirem o erro certo.
  useEffect(() => {
    const q = new URLSearchParams(query);
    q.set("view", visao);
    if (visao === "automations" && recorte) q.set("situacao", recorte);
    window.history.replaceState(null, "", `/ops?${q}`);
  }, [query, visao, recorte]);

  async function copiar(texto: string, aviso = "Copiado.") {
    try { await navigator.clipboard.writeText(texto); toast.success(aviso); }
    catch { toast.error("Não foi possível copiar. Selecione e copie o texto manualmente."); }
  }
  function editar(w: WatcherOps | "novo") {
    setErroAcao(""); setErroRepo(""); setEdicao(w);
    setForm(w === "novo" ? emBranco : { slug: w.slug, name: w.name, ownerId: w.ownerId ?? "", description: w.description ?? "", client: w.client ?? "", folderInput: w.folderInput ?? "", folderOutput: w.folderOutput ?? "", repository: w.repository ?? "", isActive: w.isActive });
  }
  function abrirInstabilidade(w: WatcherOps) {
    setInstabilidade(w); setNota(w.instabilityNote ?? ""); setChamado(w.instabilityTicketId ?? ""); setErroAcao("");
  }
  async function agir(fn: () => Promise<void>) {
    setOcupado(true); setErroAcao("");
    try { await fn(); await atualizar(); }
    catch (err) { setErroAcao(err instanceof Error ? err.message : "Não foi possível concluir."); }
    finally { setOcupado(false); }
  }
  const copiarCaminho = (e: EventoOps) => <IconButton size="sm" type="button" aria-label={`Copiar caminho de ${nomeArquivo(e.filenameRenamed || e.filename)}`} title="Copiar caminho"
    onClick={() => void copiar(caminhoDoEvento(e, painel?.watchers.find(w => w.slug === e.watcherSlug)), "Caminho copiado.")}><Copy size={14} /></IconButton>;
  const endpoint = (w: WatcherOps) => `/api/ops/watchers/${encodeURIComponent(w.slug)}`;
  const summary = painel?.summary;
  const totalPaginas = painel ? Math.max(1, Math.ceil(painel.total / painel.pageSize)) : 1;
  const paginaAtual = painel?.page ?? pagina;
  const agora = painel ? new Date(painel.serverTime).getTime() : 0;
  const termo = busca.toLocaleLowerCase("pt-BR").trim();
  // O recorte tem só Online e Offline (03/11/2026): a instável segue com
  // comunicação ativa, então entra em Online, e o cartão já mostra o aviso.
  const buscadas = painel?.watchers.filter(w => !termo || [w.name, w.ownerName, w.description, w.client, w.slug].some(v => v?.toLocaleLowerCase("pt-BR").includes(termo))) ?? [];
  const ligada = (w: WatcherOps) => situacao(w, agora) !== "offline";
  const nOnline = buscadas.filter(ligada).length, nOffline = buscadas.length - nOnline;
  const automacoes = buscadas.filter(w => !recorte || (recorte === "online") === ligada(w));
  const comErroHoje = painel?.watchers.filter(w => w.errorToday > 0).length ?? 0;
  const robo = painel?.watchers.find(w => w.slug === aberto) ?? null;
  const atualizarCampo = (key: keyof Formulario, value: string | boolean) => setForm(f => ({ ...f, [key]: value }));
  // Os cartões Online e Offline da faixa são o recorte (06/12/2026, MEL-1144):
  // o ligado ganha a marca e `aria-current`; clicar nele de novo volta a todos.
  const cartaoDoRecorte = (r: RecorteDosRobos, rotulo: string): Pick<ItemDeTotal, "href" | "ativo" | "detalhe"> => ({
    href: hrefDoOps({ situacao: recorte === r ? null : r, minhas }),
    ativo: recorte === r,
    detalhe: recorte === r ? "mostrando só estes · clique para ver todos" : `mostrar só os ${rotulo}`,
  });
  // Em Robôs fica ao lado da busca; no Histórico, junto dos filtros dele.
  const botaoMinhas = <Button type="button" size="sm" variant="secondary" aria-pressed={minhas} onClick={() => { setMinhas(!minhas); setWatcher(""); setPagina(1); }} title={minhas ? "Mostrar todas as automações" : "Mostrar só as automações sob sua responsabilidade"}
    className={minhas ? "border-brand/40 bg-brand-subtle text-brand" : ""}>
    {minhas ? <Check size={14} aria-hidden /> : <UserRound size={14} aria-hidden />}Minhas
  </Button>;
  const botoesDePasta = (w: WatcherOps) => <div className="grid grid-cols-2 gap-2">
    <Button size="sm" variant="secondary" title={w.folderInput ? `Copiar caminho: ${w.folderInput}` : "Pasta de entrada não configurada"} disabled={!w.folderInput} onClick={() => void copiar(w.folderInput!, "Caminho copiado.")}><FolderInput size={14} /> Entrada</Button>
    <Button size="sm" variant="secondary" title={w.folderOutput ? `Copiar caminho: ${w.folderOutput}` : "Pasta de saída não configurada"} disabled={!w.folderOutput} onClick={() => void copiar(w.folderOutput!, "Caminho copiado.")}><FolderOutput size={14} /> Saída</Button>
  </div>;

  const acoes = noHistorico ? undefined : <div className="flex flex-wrap gap-2">
    {visao === "automations" && <Button variant="secondary" href={hrefDoOps({ visao: "history", minhas })}><History size={14} aria-hidden /> Histórico</Button>}
    {visao === "automations" && podeGerir && <Button onClick={() => editar("novo")}><Plus size={14} aria-hidden /> Novo robô</Button>}
    {doCatalogo && podeGerir && <Button onClick={() => catalogoRef.current?.novo()}><Plus size={14} aria-hidden /> {visao === "sites" ? "Novo site" : "Novo app"}</Button>}
  </div>;

  return <PageContainer>
    {/* Uma tela, um cabeçalho (06/12/2026, MEL-1144). O Histórico abre por um
        botão e tem o "voltar" para o Orquestrador, sem as abas. */}
    <PageHeader title={noHistorico ? "Histórico dos robôs" : "Orquestrador"} voltar={noHistorico ? { rotulo: "Orquestrador", href: hrefDoOps({ minhas }) } : undefined} action={acoes} />
    {!noHistorico && <AbasDeLink aria-label="Partes do Orquestrador" ativa={visao} abas={[
      { chave: "automations", rotulo: "Robôs", href: hrefDoOps({ minhas }), icone: <Bot size={14} aria-hidden />, contagem: painel?.watchers.length },
      { chave: "sites", rotulo: "Sites", href: hrefDoOps({ visao: "sites" }), icone: <Globe size={14} aria-hidden />, contagem: catalogo?.sites.length },
      { chave: "apps", rotulo: "Apps", href: hrefDoOps({ visao: "apps" }), icone: <AppWindow size={14} aria-hidden />, contagem: catalogo?.apps.length },
    ]} />}

    {doCatalogo && <CatalogoOps key={visao} ref={catalogoRef} tipo={visao} podeGerir={podeGerir} catalogo={catalogo} erro={erroCatalogo} carregar={carregarCatalogo} />}

    {visao === "automations" && <FaixaDeTotais itens={[
      { rotulo: "Online", valor: painel ? numero(nOnline) : "—", icone: <Activity />, tom: nOnline ? "text-success-fg" : undefined, ...cartaoDoRecorte("online", "online") },
      { rotulo: "Offline", valor: painel ? numero(nOffline) : "—", icone: <PowerOff />, tom: nOffline ? "text-danger" : undefined, ...cartaoDoRecorte("offline", "offline") },
      { rotulo: "Com erro hoje", valor: painel ? numero(comErroHoje) : "—", icone: <OctagonAlert />, tom: comErroHoje ? "text-danger" : undefined, detalhe: summary ? `${numero(summary.error)} ${summary.error === 1 ? "erro" : "erros"} no dia` : undefined },
      { rotulo: "Processados hoje", valor: summary ? numero(summary.total) : "—", icone: <FileText /> },
    ]} />}
    {!doCatalogo && erro && <Aviso className="mb-5">{erro} {painel && "Os dados abaixo são da última atualização recebida."} <Button variant="link" onClick={() => void atualizar()}>Tentar novamente</Button></Aviso>}
    {!doCatalogo && !painel && !erro && <Card className="p-8 text-center text-fg-secondary" role="status">Carregando automações e resultados…</Card>}

    {visao === "automations" && painel && <section aria-label="Robôs">
      {/* A barra: a busca e o "Minhas" (era "Minhas automações"), a contagem e,
          com um recorte ligado, o "Ver todos". O segmento Todos/Online/Offline
          que ficava aqui virou a faixa de cima (06/12/2026). */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="block min-w-48 flex-1 sm:max-w-sm"><span className="sr-only">Buscar automação</span><Input compact type="search" icon={<Search size={16} />} value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por nome ou responsável…" /></label>
        {botaoMinhas}
        <span className="text-helper text-fg-muted tabular-nums" role="status">{numero(automacoes.length)} de {numero(painel.watchers.length)}{recorte ? ` · só ${recorte === "online" ? "online" : "offline"}` : ""}</span>
        {recorte && <Button variant="link" href={hrefDoOps({ minhas })} scroll={false}>Ver todos</Button>}
      </div>
      {!painel.watchers.length ? <Card><EmptyState icon={<Activity />} title={minhas ? "Nenhuma automação atribuída a você" : "Nenhuma automação cadastrada"} description={minhas ? "O gestor pode definir o dono de cada automação no cadastro." : "Cadastre a automação e configure o envio de atividade e resultados para começar."}
          action={podeGerir && !minhas ? <Button variant="secondary" onClick={() => editar("novo")}><Plus size={14} /> Nova automação</Button> : undefined} /></Card> :
        !automacoes.length ? <Card><EmptyState icon={<Search />} title="Nenhuma automação encontrada" description="Tente ajustar sua busca ou o recorte de situação."
          action={<Button variant="secondary" href={hrefDoOps({ minhas })} scroll={false} onClick={() => setBusca("")}>Limpar busca e recorte</Button>} /></Card> :
        <div className={GRADE_DE_CARTOES}>{automacoes.map(w => {
          const estado = situacao(w, agora), sinal = SITUACOES[estado];
          return <CartaoPequeno key={w.slug} className={w.instabilityReportedAt ? "border-warning/50" : ""}
            marca={<span className={`size-2 rounded-full bg-current ${sinal.cor} ${estado !== "offline" ? styles.statusDot : ""}`} />}
            rotuloDaMarca={sinal.label} titulo={w.name} responsavel={w.ownerName}
            menu={<MenuDeMaisAcoes rotulo={`Ações de ${w.name}`} sempreMenu width={232}>{({ close }) => <>
              <ItemDoMenu icone={<FileText />} onClick={() => { close(); setAberto(w.slug); }}>Ver detalhes</ItemDoMenu>
              <ItemDoMenu icone={<FolderInput />} disabled={!w.folderInput} onClick={() => { close(); void copiar(w.folderInput!, "Caminho copiado."); }}>Copiar pasta de entrada</ItemDoMenu>
              <ItemDoMenu icone={<FolderOutput />} disabled={!w.folderOutput} onClick={() => { close(); void copiar(w.folderOutput!, "Caminho copiado."); }}>Copiar pasta de saída</ItemDoMenu>
              {podeGerir && <ItemDoMenu icone={<Pencil />} onClick={() => { close(); editar(w); }}>Editar automação</ItemDoMenu>}
              {podeGerir && <ItemDoMenu icone={<AlertTriangle />} onClick={() => { close(); abrirInstabilidade(w); }}>{w.instabilityReportedAt ? "Revisar instabilidade" : "Sinalizar instabilidade"}</ItemDoMenu>}
            </>}</MenuDeMaisAcoes>}
            linha3={<span className="flex flex-wrap items-center gap-x-1.5">
              <span className="inline-flex items-center gap-1"><CheckCircle2 size={12} aria-hidden className="shrink-0 text-success-fg" /><span className="sr-only">Sucessos hoje:</span>{numero(w.successToday)}</span>
              <span aria-hidden>·</span>
              <span className={`inline-flex items-center gap-1 ${w.errorToday ? "font-semibold text-danger" : ""}`}><XCircle size={12} aria-hidden className="shrink-0 text-danger" /><span className="sr-only">Erros hoje:</span>{numero(w.errorToday)}</span>
              <span aria-hidden>·</span>
              <span title={`Último sinal: ${data(w.lastHeartbeatAt)}`}><span className="sr-only">Último sinal:</span>{sinalCurto(w.lastHeartbeatAt, agora)}</span>
            </span>} />;
        })}</div>}
      <LegendaDosRobos />
    </section>}

    {noHistorico && painel && <section aria-labelledby="ops-historico">
      <Card className="overflow-hidden">
        <h2 id="ops-historico" className="sr-only">Histórico de processamento</h2>
        <div className="grid gap-3 border-b border-border p-4 sm:grid-cols-2 lg:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
          <CampoForm label="Automação" htmlFor="ops-filtro-automacao"><Select id="ops-filtro-automacao" compact value={watcher} onChange={e => { setWatcher(e.target.value); setPagina(1); }}><option value="">Todas as automações</option>{painel.watchers.map(w => <option key={w.slug} value={w.slug}>{w.name}</option>)}</Select></CampoForm>
          <CampoForm label="Resultado" htmlFor="ops-filtro-resultado"><Select id="ops-filtro-resultado" compact value={status} onChange={e => { setStatus(e.target.value); setPagina(1); }}><option value="">Todos os resultados</option><option value="SUCCESS">Sucesso</option><option value="ERROR">Erro</option><option value="WARNING">Aviso</option></Select></CampoForm>
          <CampoForm label="Data do processamento" htmlFor="ops-filtro-data"><CampoData id="ops-filtro-data" compact value={dia} onChange={value => { setDia(value); setPagina(1); }} /></CampoForm>
          <div className="flex items-end gap-2">{botaoMinhas}<Button variant="ghost" size="sm" onClick={() => { setWatcher(""); setStatus(""); setDia(""); setPagina(1); setMinhas(false); }}>Limpar filtros</Button></div>
        </div>
        {/* Na tabela padrão do app (`.c41-tabela`: cabeçalho, centro, fio azul
            na linha), e "Ver detalhes" como botão — era uma tabela própria
            alinhada à esquerda e um link de texto (auditoria de UX, 30/10/2026). */}
        <div className="c41-tabela hidden overflow-x-auto md:block" tabIndex={0} role="region" aria-label="Eventos de processamento"><table className="w-full text-ui">
          <thead><tr>{["Data e hora", "Automação", "Arquivo", "Resultado", "Cliente", "Ações"].map(t => <th key={t} scope="col" className="whitespace-nowrap">{t}</th>)}</tr></thead>
          <tbody>{painel.events.map(e => <tr key={e.id} className="border-b border-border-soft"><td className="whitespace-nowrap text-fg-secondary tabular-nums">{data(e.processedAt)}</td><td className="text-fg">{e.watcherName}</td><td className="max-w-72"><span className="flex min-w-0 items-center gap-1"><span className="min-w-0 truncate text-fg" title={caminhoDoEvento(e, painel.watchers.find(w => w.slug === e.watcherSlug))}>{nomeArquivo(e.filenameRenamed || e.filename)}</span>{copiarCaminho(e)}</span></td><td><Selo tom={COR[e.status]}>{ROTULOS_OPS[e.status]}</Selo></td><td className="text-fg-secondary">{e.client || "—"}</td><td><Button variant="secondary" size="xs" onClick={() => setDetalhe(e)}>Ver detalhes</Button></td></tr>)}</tbody>
        </table></div>
        <div className="divide-y divide-border md:hidden">{painel.events.map(e => <article key={e.id} className="min-w-0 p-4">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="break-words text-ui font-semibold text-fg">{e.watcherName}</h3><p className="mt-1 text-helper text-fg-muted">{data(e.processedAt)}</p></div><Selo tom={COR[e.status]}>{ROTULOS_OPS[e.status]}</Selo></div>
          <div className="mt-3 flex w-full min-w-0 items-center gap-2 rounded-md bg-surface-2 py-1 pl-2.5 pr-1 text-ui text-fg" title={caminhoDoEvento(e, painel.watchers.find(w => w.slug === e.watcherSlug))}><FileText size={14} className="shrink-0 text-fg-muted" /><span className="min-w-0 flex-1 truncate">{nomeArquivo(e.filenameRenamed || e.filename)}</span>{copiarCaminho(e)}</div>
          <div className="mt-3 flex items-center justify-between gap-3 text-helper"><span className="min-w-0 break-words text-fg-secondary">{e.client || "Sem cliente informado"}</span><Button variant="link" className="shrink-0" onClick={() => setDetalhe(e)}>Ver detalhes</Button></div>
        </article>)}</div>
        {!painel.events.length && <EmptyState icon={<History />} title="Nenhum evento encontrado" description="Nenhum processamento neste recorte. Ajuste os filtros ou aguarde o próximo envio das automações." />}
        {totalPaginas > 1 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-4 text-helper text-fg-secondary"><span>{painel.total} eventos · página {paginaAtual} de {totalPaginas}</span><div className="flex gap-2"><Button size="sm" variant="secondary" aria-label="Página anterior" disabled={loading || paginaAtual <= 1} onClick={() => setPagina(paginaAtual - 1)}><ChevronLeft size={15} /> Anterior</Button><Button size="sm" variant="secondary" aria-label="Próxima página" disabled={loading || paginaAtual >= totalPaginas} onClick={() => setPagina(paginaAtual + 1)}>Próxima <ChevronRight size={15} /></Button></div></div>}
      </Card>
    </section>}

    {/* O que saiu do cartão grande (06/12/2026, MEL-1144): nada some, só muda de
        lugar — descrição, cliente, os números do dia, o último evento (com o
        "fechar aviso"), a instabilidade e as pastas. */}
    <Modal open={!!robo} onClose={() => setAberto(null)} title={robo?.name ?? ""} maxWidth="max-w-xl">
      {robo && <div className="mt-3 space-y-4 text-ui text-fg-secondary">
        <p className={`flex flex-wrap items-center gap-2 text-helper font-semibold ${SITUACOES[situacao(robo, agora)].cor}`}><span aria-hidden className="size-2 shrink-0 rounded-full bg-current" />{SITUACOES[situacao(robo, agora)].label}<span className="font-normal text-fg-muted">· {robo.client || robo.slug} · {robo.ownerName ? `Responsável: ${robo.ownerName}` : "Sem responsável"}</span></p>
        <TextoRecolhivel texto={robo.description || "Sem descrição cadastrada."} />
        <div className="grid grid-cols-2 divide-x divide-border rounded-lg bg-surface-2 py-3">
          <div className="min-w-0 px-3"><p className="mb-1.5 flex items-center gap-1.5 text-helper text-fg-secondary"><CheckCircle2 size={14} className="shrink-0 text-success-fg" /> Sucessos</p><strong className="text-section-title font-semibold tabular-nums text-fg">{numero(robo.successToday)}</strong><span className="ml-1 text-helper text-fg-muted">hoje</span></div>
          <div className="min-w-0 px-3"><p className="mb-1.5 flex items-center gap-1.5 text-helper text-fg-secondary"><XCircle size={14} className="shrink-0 text-danger" /> Erros</p><strong className={`text-section-title font-semibold tabular-nums ${robo.errorToday ? "text-danger" : "text-fg"}`}>{numero(robo.errorToday)}</strong><span className="ml-1 text-helper text-fg-muted">hoje</span></div>
        </div>
        <p className="text-helper text-fg-muted">{numero(robo.totalToday)} processados hoje · último sinal: {data(robo.lastHeartbeatAt)}</p>
        {robo.lastEvent && !robo.lastEvent.dismissedAt && <div className="relative">
          <button type="button" className={`block w-full rounded-md border border-border p-2.5 text-left text-helper transition-colors hover:bg-surface-hover ${robo.lastEvent.status !== "SUCCESS" && podeAgir ? "pr-10" : ""}`} onClick={() => { const e = robo.lastEvent; setAberto(null); setDetalhe(e); }}><span className="flex flex-wrap items-center gap-2"><Selo tom={COR[robo.lastEvent.status]}>{ROTULOS_OPS[robo.lastEvent.status]}</Selo><span className="text-fg-muted">{data(robo.lastEvent.processedAt)}</span></span><span className="mt-2 block truncate text-fg" title={robo.lastEvent.filename}>{nomeArquivo(robo.lastEvent.filenameRenamed || robo.lastEvent.filename)}</span></button>
          {robo.lastEvent.status !== "SUCCESS" && podeAgir && <IconButton size="sm" type="button" className="absolute right-1.5 top-1.5" aria-label={`Fechar aviso de ${ROTULOS_OPS[robo.lastEvent.status].toLocaleLowerCase("pt-BR")} de ${robo.name}`} title="Fechar aviso para toda a equipe" onClick={() => void fecharAviso(robo.lastEvent!)}><X size={14} /></IconButton>}
        </div>}
        {robo.instabilityReportedAt && <div className="rounded-md bg-warning-bg p-3 text-helper text-warning-fg"><p className="mb-1 font-semibold">Instabilidade sinalizada</p><p className="whitespace-pre-wrap break-words">{robo.instabilityNote}</p><p className="mt-2 break-words">{robo.instabilityReportedByName} · {data(robo.instabilityReportedAt)}</p>{robo.instabilityTicketId && <Button variant="link" href={`/chamados/${encodeURIComponent(robo.instabilityTicketId)}`} className="mt-2">Ver chamado</Button>}</div>}
        {botoesDePasta(robo)}
        {podeGerir && <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
          <Button variant="secondary" size="sm" onClick={() => { setAberto(null); abrirInstabilidade(robo); }}><AlertTriangle size={13} /> {robo.instabilityReportedAt ? "Revisar instabilidade" : "Sinalizar instabilidade"}</Button>
          <Button variant="secondary" size="sm" onClick={() => { setAberto(null); editar(robo); }}><Pencil size={14} /> Editar automação</Button>
        </div>}
      </div>}
    </Modal>

    <Modal open={!!edicao} onClose={() => { if (!ocupado) setEdicao(null); }} title={edicao === "novo" ? "Nova automação" : "Editar automação"} maxWidth="max-w-xl">
      <form className="mt-3 space-y-4" onSubmit={e => { e.preventDefault();
        // O repositório do robô (03/12/2026, funcionalidade-1015): o endereço colado vira "dono/nome".
        const repository = form.repository.trim() ? lerRepositorio(form.repository) : "";
        if (repository === null) { setErroRepo("Informe o repositório como dono/nome (ex.: kauanfunaki/connect-41)."); return; }
        void agir(async () => {
        await gravar(edicao === "novo" ? "/api/ops/watchers" : endpoint(edicao!), edicao === "novo" ? "POST" : "PATCH", { ...form, repository, ...(edicao !== "novo" && edicao ? { version: edicao.version } : {}) });
        setEdicao(null); toast.success("Automação salva.");
      }); }}>
        <div className="grid gap-4 sm:grid-cols-2"><CampoForm label="Nome" htmlFor="ops-nome" required><Input id="ops-nome" required maxLength={120} value={form.name} onChange={e => atualizarCampo("name", e.target.value)} /></CampoForm><CampoForm label="Identificador" htmlFor="ops-identificador" required helper={edicao === "novo" ? "Letras minúsculas, números, - ou _ (sem começar ou terminar com - ou _)." : "O identificador não muda depois do cadastro."}><Input id="ops-identificador" required maxLength={60} pattern="[a-z0-9]+([-_][a-z0-9]+)*" title="Letras minúsculas, números, - ou _" disabled={edicao !== "novo"} value={form.slug} placeholder="ex.: dominio_xls_to_txt" onChange={e => atualizarCampo("slug", e.target.value)} /></CampoForm></div>
        <CampoForm label="Dono da automação" htmlFor="ops-dono" helper="O responsável recebe uma notificação no Connect quando a automação registra um erro."><Select id="ops-dono" value={form.ownerId} onChange={e => atualizarCampo("ownerId", e.target.value)}><option value="">Sem responsável</option>{form.ownerId && !painel?.owners.some(u => u.id === form.ownerId) && <option value={form.ownerId}>Responsável indisponível — selecione outro</option>}{painel?.owners.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></CampoForm>
        <CampoForm label="Cliente ou grupo" htmlFor="ops-cliente"><Input id="ops-cliente" maxLength={120} value={form.client} onChange={e => atualizarCampo("client", e.target.value)} /></CampoForm>
        <CampoForm label="Descrição" htmlFor="ops-descricao"><Textarea id="ops-descricao" maxLength={1000} value={form.description} onChange={e => atualizarCampo("description", e.target.value)} /></CampoForm>
        <CampoForm label="Repositório no GitHub" htmlFor="ops-repositorio" error={erroRepo || undefined}><CampoComSugestoes id="ops-repositorio" maxLength={300} placeholder="dono/nome" sugestoes={painel?.repositorios ?? []} value={form.repository} onChange={e => { atualizarCampo("repository", e.target.value); setErroRepo(""); }} /></CampoForm>
        <CampoForm label="Pasta de entrada" htmlFor="ops-pasta-entrada"><Input id="ops-pasta-entrada" maxLength={1000} value={form.folderInput} onChange={e => atualizarCampo("folderInput", e.target.value)} /></CampoForm>
        <CampoForm label="Pasta de saída" htmlFor="ops-pasta-saida"><Input id="ops-pasta-saida" maxLength={1000} value={form.folderOutput} onChange={e => atualizarCampo("folderOutput", e.target.value)} /></CampoForm>
        <Checkbox label="Recebimento ativo" checked={form.isActive} onChange={e => atualizarCampo("isActive", e.target.checked)} />
        {!form.isActive && <p className="text-helper text-warning-fg">Ao desativar, a chave atual será revogada. O histórico permanece disponível.</p>}
        {erroAcao && <p role="alert" className="text-ui text-danger">{erroAcao}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" disabled={ocupado} onClick={() => setEdicao(null)}>Cancelar</Button><Button type="submit" loading={ocupado}>Salvar automação</Button></div>
      </form>
    </Modal>

    <Modal open={!!instabilidade} onClose={() => { if (!ocupado) setInstabilidade(null); }} title="Instabilidade da automação" maxWidth="max-w-xl">
      {instabilidade && <form className="mt-3 space-y-4" onSubmit={e => { e.preventDefault(); void agir(async () => {
        await gravar(`${endpoint(instabilidade)}/instability`, "POST", { version: instabilidade.version, note: nota, ticketId: chamado });
        const revisao = !!instabilidade.instabilityReportedAt; setInstabilidade(null); toast.success(revisao ? "Instabilidade atualizada." : "Instabilidade sinalizada.");
      }); }}><p className="font-semibold text-fg">{instabilidade.name}</p><CampoForm label="O que aconteceu?" htmlFor="ops-instabilidade-nota" required><Textarea id="ops-instabilidade-nota" required minLength={3} maxLength={2000} value={nota} onChange={e => setNota(e.target.value)} /></CampoForm><CampoForm label="ID do chamado" htmlFor="ops-instabilidade-chamado" helper="Opcional."><Input id="ops-instabilidade-chamado" maxLength={191} value={chamado} onChange={e => setChamado(e.target.value)} placeholder="ID do chamado já aberto no Connect" /></CampoForm><p className="text-helper text-fg-secondary">Você pode <Button variant="link" href="/chamados/novo" target="_blank" rel="noopener noreferrer">abrir um chamado</Button> e vincular o ID aqui.</p>
        {erroAcao && <p role="alert" className="text-ui text-danger">{erroAcao}</p>}
        <div className="flex flex-wrap justify-end gap-2"><Button variant="secondary" type="button" disabled={ocupado} onClick={() => setInstabilidade(null)}>Cancelar</Button>{instabilidade.instabilityReportedAt && <Button type="button" variant="success" disabled={ocupado} onClick={() => void agir(async () => { await gravar(`${endpoint(instabilidade)}/instability`, "DELETE", { version: instabilidade.version }); setInstabilidade(null); toast.success("Sinalização de instabilidade resolvida."); })}>Marcar como resolvida</Button>}<Button type="submit" loading={ocupado}>{instabilidade.instabilityReportedAt ? "Salvar alterações" : "Sinalizar instabilidade"}</Button></div>
      </form>}
    </Modal>

    <Modal open={!!detalhe} onClose={() => setDetalhe(null)} title="Detalhes do processamento" maxWidth="max-w-xl">
      {detalhe && <div className="mt-3 space-y-4 text-ui text-fg-secondary"><Selo tom={COR[detalhe.status]}>{ROTULOS_OPS[detalhe.status]}</Selo><p>{detalhe.watcherName} · {data(detalhe.processedAt)}</p>{detalhe.dismissedAt && <p className="text-helper text-fg-muted">Aviso fechado por {detalhe.dismissedByName} em {data(detalhe.dismissedAt)}.</p>}<CampoForm label="Arquivo original" htmlFor="ops-detalhe-original"><Input id="ops-detalhe-original" readOnly value={detalhe.filename} /></CampoForm>{detalhe.filenameRenamed && <CampoForm label="Arquivo de destino" htmlFor="ops-detalhe-destino"><Input id="ops-detalhe-destino" readOnly value={detalhe.filenameRenamed} /></CampoForm>}<CampoForm label="Resultado" htmlFor="ops-detalhe-resultado"><Textarea id="ops-detalhe-resultado" readOnly rows={6} value={detalhe.errorMessage || "Nenhuma mensagem adicional informada pela automação."} /></CampoForm><Button variant="secondary" onClick={() => void copiar(caminhoDoEvento(detalhe, painel?.watchers.find(w => w.slug === detalhe.watcherSlug)), "Caminho copiado.")}><Copy size={14} /> Copiar caminho do arquivo</Button></div>}
    </Modal>
  </PageContainer>;
}
