"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Activity, AlertTriangle, Bot, Check, CheckCircle2, ChevronLeft, ChevronRight, Copy, FileText, FolderInput, FolderOutput, History, Pencil, Plus, Search, UserRound, X, XCircle } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Aviso } from "@/components/ui/Aviso";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoComSugestoes } from "@/components/ui/CampoComSugestoes";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { IconButton } from "@/components/ui/IconButton";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CampoData } from "@/components/ui/CampoData";
import { Checkbox } from "@/components/ui/Checkbox";
import { formatInstantDateTime } from "@/lib/format";
import { Textarea } from "@/components/ui/Textarea";
import { TextoRecolhivel } from "@/components/ui/TextoRecolhivel";
import { Select } from "@/components/ui/Select";
import { Modal } from "@/components/ui/Modal";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Tabs } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";
import { atividade, caminhoDoEvento, lerRepositorio, ROTULOS_OPS } from "@/lib/ops/regras";
import type { EventoOps, PainelOps, WatcherOps } from "@/lib/ops/tipos";
import styles from "./OpsCenter.module.css";
import { CatalogoOps } from "./CatalogoOps";

const TITULOS = { automations: "Robôs", sites: "Sites", apps: "Apps", history: "Robôs" } as const;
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
const iniciais = (nome: string) => nome.trim().split(/\s+/).filter(Boolean).map(p => p[0]).filter((_, i, partes) => i === 0 || i === partes.length - 1).join("").toLocaleUpperCase("pt-BR");
const emBranco = { slug: "", name: "", ownerId: "", description: "", client: "", folderInput: "", folderOutput: "", repository: "", isActive: true };
type Formulario = typeof emBranco;
async function gravar(url: string, method: string, body: unknown) {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Não foi possível salvar. Atualize e tente novamente.");
  return result as { token?: string | null };
}

export function OpsCenter({ podeGerir, podeAgir }: { podeGerir: boolean; podeAgir: boolean }) {
  const params = useSearchParams(), toast = useToast();
  const [painel, setPainel] = useState<PainelOps | null>(null);
  const [watcher, setWatcher] = useState(params.get("watcher") ?? "");
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [dia, setDia] = useState(params.get("date") ?? "");
  const [minhas, setMinhas] = useState(params.get("mine") === "1");
  // Robôs, Sites e Apps se escolhem pelo submenu do Ops Center no menu lateral
  // (28/10/2026); o Histórico continua dentro de Robôs, na alternância da página.
  const [visao, setVisao] = useState<"automations" | "history" | "sites" | "apps">(() => {
    const inicial = params.get("view");
    if (inicial === "automations" || inicial === "history" || inicial === "sites" || inicial === "apps") return inicial;
    return params.has("watcher") || params.has("status") || params.has("date") || Number(params.get("page")) > 1 ? "history" : "automations";
  });
  const [busca, setBusca] = useState("");
  const [filtroSituacao, setFiltroSituacao] = useState<"all" | "online" | "offline">("all");
  const [pagina, setPagina] = useState(Math.max(1, Math.min(100000, Number.parseInt(params.get("page") ?? "1", 10) || 1))), [loading, setLoading] = useState(true), [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false), [erroAcao, setErroAcao] = useState(""), [erroRepo, setErroRepo] = useState("");
  const [edicao, setEdicao] = useState<WatcherOps | "novo" | null>(null), [form, setForm] = useState<Formulario>(emBranco);
  const [instabilidade, setInstabilidade] = useState<WatcherOps | null>(null), [nota, setNota] = useState(""), [chamado, setChamado] = useState("");
  const [detalhe, setDetalhe] = useState<EventoOps | null>(null);
  const doCatalogo = visao === "sites" || visao === "apps";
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

  // O recorte fica no endereço para os links do sino abrirem o erro certo.
  useEffect(() => { window.history.replaceState(null, "", `/ops?${query}&view=${visao}`); }, [query, visao]);

  async function copiar(texto: string, aviso = "Copiado.") {
    try { await navigator.clipboard.writeText(texto); toast.success(aviso); }
    catch { toast.error("Não foi possível copiar. Selecione e copie o texto manualmente."); }
  }
  function editar(w: WatcherOps | "novo") {
    setErroAcao(""); setErroRepo(""); setEdicao(w);
    setForm(w === "novo" ? emBranco : { slug: w.slug, name: w.name, ownerId: w.ownerId ?? "", description: w.description ?? "", client: w.client ?? "", folderInput: w.folderInput ?? "", folderOutput: w.folderOutput ?? "", repository: w.repository ?? "", isActive: w.isActive });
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
  const online = painel?.watchers.filter(w => atividade(w.lastHeartbeatAt, w.isActive, agora) === "Em execução").length ?? 0;
  const termo = busca.toLocaleLowerCase("pt-BR").trim();
  // O filtro tem só Online e Offline (03/11/2026): a instável segue com
  // comunicação ativa, então entra em Online, e o cartão já mostra o aviso.
  const buscadas = painel?.watchers.filter(w => !termo || [w.name, w.ownerName, w.description, w.client, w.slug].some(v => v?.toLocaleLowerCase("pt-BR").includes(termo))) ?? [];
  const ligada = (w: WatcherOps) => situacao(w, agora) !== "offline";
  const automacoes = buscadas.filter(w => filtroSituacao === "all" || (filtroSituacao === "online") === ligada(w));
  const atualizarCampo = (key: keyof Formulario, value: string | boolean) => setForm(f => ({ ...f, [key]: value }));
  // Em Robôs fica ao lado da busca; no Histórico, junto dos filtros dele.
  const botaoMinhas = <button type="button" aria-pressed={minhas} onClick={() => { setMinhas(!minhas); setWatcher(""); setPagina(1); }} title={minhas ? "Mostrar todas as automações" : "Mostrar só as automações sob sua responsabilidade"}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-helper font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${minhas ? "border-brand/40 bg-brand/10 text-brand" : "border-border-strong text-fg-secondary hover:bg-surface-hover hover:text-fg"}`}>
            {minhas ? <Check size={14} aria-hidden /> : <UserRound size={14} aria-hidden />}Minhas automações
          </button>;
  const botoesDePasta = (w: WatcherOps) => <div className="grid grid-cols-2 gap-2">
    <Button size="sm" variant="secondary" title={w.folderInput ? `Copiar caminho: ${w.folderInput}` : "Pasta de entrada não configurada"} disabled={!w.folderInput} onClick={() => void copiar(w.folderInput!, "Caminho copiado.")}><FolderInput size={14} /> Entrada</Button>
    <Button size="sm" variant="secondary" title={w.folderOutput ? `Copiar caminho: ${w.folderOutput}` : "Pasta de saída não configurada"} disabled={!w.folderOutput} onClick={() => void copiar(w.folderOutput!, "Caminho copiado.")}><FolderOutput size={14} /> Saída</Button>
  </div>;

  return <PageContainer>
    {/* Cabeçalho enxuto (26/10/2026): sem subtítulo, sem "Atualizado em" e sem a
        linha de sucessos/avisos/taxa — os números do dia ficam na faixa abaixo. */}
    <PageHeader title={TITULOS[visao]} action={<div className="flex flex-wrap gap-2">
      {podeGerir && !doCatalogo && <Button size="sm" onClick={() => editar("novo")}><Plus size={14} /> Novo robô</Button>}
    </div>} />
    {/* O resumo saiu da ação do cabeçalho para a faixa de números do app: lá ele
        pedia largura fixa (`100vw-3rem`) para caber no celular (26/10/2026). */}
    {!doCatalogo && <FaixaDeTotais destaque={false} itens={[
      { rotulo: "Online agora", valor: painel ? numero(online) : "—", detalhe: painel ? `de ${numero(painel.watchers.length)} automações` : undefined },
      { rotulo: "Processados hoje", valor: summary ? numero(summary.total) : "—" },
      { rotulo: "Com erro", valor: summary ? numero(summary.error) : "—", tom: summary?.error ? "text-danger" : undefined },
    ]} />}

    {doCatalogo && <CatalogoOps key={visao} tipo={visao} podeGerir={podeGerir} />}
    {!doCatalogo && erro && <Aviso className="mb-5">{erro} {painel && "Os dados abaixo são da última atualização recebida."} <Button variant="link" onClick={() => void atualizar()}>Tentar novamente</Button></Aviso>}
    {!doCatalogo && !painel && !erro && <Card className="p-8 text-center text-fg-secondary" role="status">Carregando automações e resultados…</Card>}
    {/* "Minhas automações" virou um filtro ao lado da busca (26/10/2026). As
        abas Robôs e Histórico são as do app (`Tabs`, 03/11/2026), como GitHub
        e Chamados, no lugar das pílulas dentro do bloco. */}
    {!doCatalogo && painel && <Tabs className="mb-4" active={visao} onChange={v => setVisao(v as typeof visao)} tabs={[
      { key: "automations", label: "Robôs", icon: <Activity size={14} aria-hidden /> },
      { key: "history", label: "Histórico", icon: <History size={14} aria-hidden /> },
    ]} />}
    {!doCatalogo && painel && <div className="rounded-xl border border-border bg-surface-2/60 p-3 sm:p-4">
      {/* Busca e "Minhas automações" à esquerda, como a busca e o "Atribuídos
          a mim" de Chamados; o status à direita (03/11/2026). */}
      {visao === "automations" && <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <label className="block min-w-48 flex-1 lg:max-w-sm"><span className="sr-only">Buscar automação</span><Input compact type="search" icon={<Search size={16} />} value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por nome ou responsável…" /></label>
          {botaoMinhas}
        </div>
        <div className="max-w-full shrink-0 overflow-x-auto">
          <SegmentedControl label="Filtrar automações por status" active={filtroSituacao} onChange={setFiltroSituacao} className="bg-surface" items={[
            { key: "all", label: "Todos", icon: <Bot size={14} aria-hidden />, contagem: buscadas.length },
            { key: "online", label: "Online", icon: <span aria-hidden className="size-2 rounded-full bg-current text-success-fg" />, contagem: buscadas.filter(ligada).length, tone: "success" },
            { key: "offline", label: "Offline", icon: <span aria-hidden className="size-2 rounded-full bg-current text-danger" />, contagem: buscadas.filter(w => !ligada(w)).length, tone: "danger" },
          ]} />
        </div>
      </div>}
      {visao === "automations" ? <section aria-label="Robôs">
        <span className="sr-only" role="status">{numero(automacoes.length)} de {numero(painel.watchers.length)} automações</span>
        {!painel.watchers.length ? <Card><EmptyState icon={<Activity />} title={minhas ? "Nenhuma automação atribuída a você" : "Nenhuma automação cadastrada"} description={minhas ? "O gestor pode definir o dono de cada automação no cadastro." : "Cadastre a automação e configure o envio de atividade e resultados para começar."}
            action={podeGerir && !minhas ? <Button onClick={() => editar("novo")}><Plus size={14} /> Nova automação</Button> : undefined} /></Card> :
          !automacoes.length ? <Card><EmptyState icon={<Search />} title="Nenhuma automação encontrada" description="Tente ajustar sua busca ou o filtro de status."
            action={<Button variant="secondary" onClick={() => { setBusca(""); setFiltroSituacao("all"); }}>Limpar busca e status</Button>} /></Card> :
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{automacoes.map(w => {
            const estado = situacao(w, agora), sinal = SITUACOES[estado];
            return <Card role="article" key={w.slug} className={`flex min-w-0 flex-col p-5 transition-[border-color,box-shadow] hover:border-brand/30 hover:shadow-md ${w.instabilityReportedAt ? "border-warning/50" : ""}`}>
              <div className="mb-5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className={`mb-2 flex items-center gap-2 text-helper font-semibold ${sinal.cor}`}><span aria-hidden className={`h-2 w-2 shrink-0 rounded-full bg-current ${estado === "online" || estado === "unstable" ? styles.statusDot : ""}`} />{sinal.label}</p>
                  <h3 className="break-words text-section-title font-semibold leading-snug text-fg">{w.name}</h3>
                  <p className="mt-1 break-words text-helper text-fg-muted">{w.client || w.slug}</p>
                </div>
                {podeGerir && <Button size="icon" variant="secondary" aria-label={`Editar ${w.name}`} title="Editar automação" onClick={() => editar(w)}><Pencil size={15} /></Button>}
              </div>
              <div className="mb-4 flex items-center gap-2.5">
                <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-subtle text-helper font-semibold text-brand">{w.ownerName ? iniciais(w.ownerName) : <UserRound size={16} />}</span>
                <div className="min-w-0"><p className="text-helper text-fg-muted">Responsável</p><p className="break-words text-ui font-medium text-fg-secondary">{w.ownerName || "Sem responsável"}</p></div>
              </div>
              <TextoRecolhivel className="min-h-10 flex-1" texto={w.description || "Sem descrição cadastrada."} />
              <div className="my-4 grid grid-cols-2 divide-x divide-border rounded-lg bg-surface-2 py-3">
                <div className="min-w-0 px-3"><p className="mb-1.5 flex items-center gap-1.5 text-helper text-fg-secondary"><CheckCircle2 size={14} className="shrink-0 text-success-fg" /> Sucessos</p><strong className="text-section-title font-semibold tabular-nums text-fg">{numero(w.successToday)}</strong><span className="ml-1 text-helper text-fg-muted">hoje</span></div>
                <div className="min-w-0 px-3"><p className="mb-1.5 flex items-center gap-1.5 text-helper text-fg-secondary"><XCircle size={14} className="shrink-0 text-danger" /> Erros</p><strong className={`text-section-title font-semibold tabular-nums ${w.errorToday ? "text-danger" : "text-fg"}`}>{numero(w.errorToday)}</strong><span className="ml-1 text-helper text-fg-muted">hoje</span></div>
              </div>
              <p className="mb-2 text-helper text-fg-muted">{numero(w.totalToday)} processados hoje · último sinal: {data(w.lastHeartbeatAt)}</p>
              {w.lastEvent && !w.lastEvent.dismissedAt && <div className="relative mb-3">
                <button type="button" className={`block w-full rounded-md border border-border p-2.5 text-left text-helper transition-colors hover:bg-surface-hover ${w.lastEvent.status !== "SUCCESS" && podeAgir ? "pr-10" : ""}`} onClick={() => setDetalhe(w.lastEvent)}><span className="flex flex-wrap items-center gap-2"><Selo tom={COR[w.lastEvent.status]}>{ROTULOS_OPS[w.lastEvent.status]}</Selo><span className="text-fg-muted">{data(w.lastEvent.processedAt)}</span></span><span className="mt-2 block truncate text-fg" title={w.lastEvent.filename}>{nomeArquivo(w.lastEvent.filenameRenamed || w.lastEvent.filename)}</span></button>
                {w.lastEvent.status !== "SUCCESS" && podeAgir && <IconButton size="sm" type="button" className="absolute right-1.5 top-1.5" aria-label={`Fechar aviso de ${ROTULOS_OPS[w.lastEvent.status].toLocaleLowerCase("pt-BR")} de ${w.name}`} title="Fechar aviso para toda a equipe" onClick={() => void fecharAviso(w.lastEvent!)}><X size={14} /></IconButton>}
              </div>}
              {w.instabilityReportedAt && <div className="mb-3 rounded-md bg-warning-bg p-3 text-helper text-warning-fg"><p className="mb-1 font-semibold">Instabilidade sinalizada</p><p className="whitespace-pre-wrap break-words">{w.instabilityNote}</p><p className="mt-2 break-words">{w.instabilityReportedByName} · {data(w.instabilityReportedAt)}</p>{w.instabilityTicketId && <Button variant="link" href={`/chamados/${encodeURIComponent(w.instabilityTicketId)}`} className="mt-2">Ver chamado</Button>}</div>}
              <div className="mt-auto pt-1">{botoesDePasta(w)}</div>
              {podeGerir && <div className="mt-3 border-t border-border pt-3">
                <Button size="xs" variant="ghost" onClick={() => { setInstabilidade(w); setNota(w.instabilityNote ?? ""); setChamado(w.instabilityTicketId ?? ""); setErroAcao(""); }}><AlertTriangle size={13} /> {w.instabilityReportedAt ? "Revisar instabilidade" : "Sinalizar instabilidade"}</Button>
              </div>}
            </Card>;
          })}</div>}
        <p className="mt-4 text-helper leading-relaxed text-fg-muted">Offline indica recebimento desativado, nenhum sinal recebido ou ausência de sinal há pelo menos 3 minutos. Instável indica uma sinalização em aberto com comunicação ativa. Entrada e Saída copiam os caminhos para abrir no Explorador de Arquivos. Contadores do dia no horário de Brasília.</p>
      </section> :

      <section aria-labelledby="ops-historico">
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
    </div>}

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
