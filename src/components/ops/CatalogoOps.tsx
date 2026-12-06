"use client";

import { useImperativeHandle, useState } from "react";
import { AppWindow, ExternalLink, FileText, FolderGit2, Globe, Pencil, Plus, Search } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoComSugestoes } from "@/components/ui/CampoComSugestoes";
import { CampoForm } from "@/components/ui/CampoForm";
import { Checkbox } from "@/components/ui/Checkbox";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { TextoRecolhivel } from "@/components/ui/TextoRecolhivel";
import { useToast } from "@/components/ui/Toast";
import type { CatalogoOps as Catalogo, ItemDoCatalogo } from "@/lib/ops/catalogo";
import { lerRepositorio } from "@/lib/ops/regras";
import { CartaoPequeno, GRADE_DE_CARTOES } from "./CartaoPequeno";

// Sites e Apps do Ops Center (28/10/2026). O cadastro é o que a triagem dos
// chamados lê para apontar "isso já existe" e quem responde por ele, então a
// descrição pede o que o item faz, nas palavras de quem vai pedir.
//
// Abas da tela do Orquestrador desde 06/12/2026 (MEL-1144): o catálogo é lido
// pela tela (a contagem vai na aba), o "Novo site/app" fica no cabeçalho dela
// (`ref.novo()`) e o cartão é o pequeno, com a descrição no "Ver detalhes".

type Tipo = "sites" | "apps";
/** O que a tela chama daqui: o "Novo site/app" do cabeçalho. */
export type AcoesDoCatalogo = { novo: () => void };
const TEXTOS = {
  sites: { singular: "site", novo: "Novo site", vazio: "Nenhum site cadastrado", icone: Globe, endpoint: "/api/ops/sites" },
  apps: { singular: "app", novo: "Novo app", vazio: "Nenhum app cadastrado", icone: AppWindow, endpoint: "/api/ops/apps" },
};
const emBranco = { name: "", url: "", repository: "", ownerId: "", description: "", isActive: true };
const semProtocolo = (url: string) => url.replace(/^https?:\/\//, "");

export function CatalogoOps({ tipo, podeGerir, catalogo, erro, carregar, ref }: {
  tipo: Tipo; podeGerir: boolean;
  /** O catálogo lido pela tela (null enquanto carrega). */
  catalogo: Catalogo | null; erro: string; carregar: () => Promise<void>;
  ref?: React.Ref<AcoesDoCatalogo>;
}) {
  const toast = useToast(), t = TEXTOS[tipo], Icone = t.icone;
  const [busca, setBusca] = useState("");
  const [edicao, setEdicao] = useState<ItemDoCatalogo | "novo" | null>(null), [form, setForm] = useState(emBranco);
  const [ocupado, setOcupado] = useState(false), [erroAcao, setErroAcao] = useState(""), [erroRepo, setErroRepo] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);

  function editar(item: ItemDoCatalogo | "novo") {
    setErroAcao(""); setErroRepo(""); setEdicao(item);
    setForm(item === "novo" ? emBranco : { name: item.name, url: item.url ?? "", repository: item.repository ?? "", ownerId: item.ownerId ?? "", description: item.description ?? "", isActive: item.isActive });
  }
  async function salvar() {
    // O repositório do site é texto livre (03/12/2026, funcionalidade-1015): o
    // endereço colado vira "dono/nome"; o que não for repositório para aqui.
    const repositorio = tipo === "sites" && form.repository.trim() ? lerRepositorio(form.repository) : form.repository;
    if (repositorio === null) { setErroRepo("Informe o repositório como dono/nome (ex.: kauanfunaki/connect-41)."); return; }
    setOcupado(true); setErroAcao(""); setErroRepo("");
    try {
      const novo = edicao === "novo", corpo = { name: form.name, url: form.url, ownerId: form.ownerId, description: form.description, isActive: form.isActive, repository: repositorio, ...(!novo && edicao ? { version: edicao.version } : {}) };
      const r = await fetch(novo ? t.endpoint : `${t.endpoint}/${edicao!.id}`, { method: novo ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(15000) });
      const json = await r.json(); if (!r.ok) throw new Error(json.error || "Não foi possível salvar.");
      setEdicao(null); toast.success(tipo === "sites" ? "Site salvo." : "App salvo."); await carregar();
    } catch (e) { setErroAcao(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setOcupado(false); }
  }

  useImperativeHandle(ref, () => ({ novo: () => editar("novo") }));

  const itens = catalogo?.[tipo] ?? [];
  const termo = busca.toLocaleLowerCase("pt-BR").trim();
  const visiveis = itens.filter(i => !termo || [i.name, i.description, i.ownerName, i.url, i.repository].some(v => v?.toLocaleLowerCase("pt-BR").includes(termo)));
  const mudar = (campo: keyof typeof emBranco, valor: string | boolean) => setForm(f => ({ ...f, [campo]: valor }));
  const detalhe = itens.find(i => i.id === aberto) ?? null;

  return <section aria-label={tipo === "sites" ? "Sites" : "Apps"}>
    {/* A barra da aba: a busca e a contagem; o "Novo" foi para o cabeçalho (06/12/2026). */}
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <label className="block min-w-48 flex-1 sm:max-w-sm"><span className="sr-only">Buscar {t.singular}</span><Input compact type="search" icon={<Search size={16} />} value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por nome, descrição ou responsável…" /></label>
      <span className="text-helper text-fg-muted" role="status">{catalogo ? `${visiveis.length} de ${itens.length}` : ""}</span>
    </div>
    {erro && <Aviso className="mb-4">{erro} <Button variant="link" onClick={() => void carregar()}>Tentar novamente</Button></Aviso>}
    {!catalogo ? (!erro && <Card className="p-8 text-center text-fg-secondary" role="status">Carregando…</Card>)
      : !itens.length ? <Card><EmptyState icon={<Icone />} title={t.vazio} description={`Cadastre o ${t.singular} com uma descrição do que ele faz: é ela que a triagem dos chamados usa para avisar que algo já existe.`} action={podeGerir ? <Button variant="secondary" onClick={() => editar("novo")}><Plus size={14} /> {t.novo}</Button> : undefined} /></Card>
      : !visiveis.length ? <Card><EmptyState icon={<Search />} title="Nada encontrado" description="Tente outra busca." action={<Button variant="secondary" onClick={() => setBusca("")}>Limpar busca</Button>} /></Card>
      : <div className={GRADE_DE_CARTOES}>{visiveis.map(i => <CartaoPequeno key={i.id} className={i.isActive ? "" : "opacity-70"}
          marca={<Icone size={14} className="text-brand" />} rotuloDaMarca={i.isActive ? undefined : "Desativado"} titulo={i.name} responsavel={i.ownerName}
          menu={<MenuDeMaisAcoes rotulo={`Ações de ${i.name}`} sempreMenu width={200}>{({ close }) => <>
            <ItemDoMenu icone={<FileText />} onClick={() => { close(); setAberto(i.id); }}>Ver detalhes</ItemDoMenu>
            {podeGerir && <ItemDoMenu icone={<Pencil />} onClick={() => { close(); editar(i); }}>Editar {t.singular}</ItemDoMenu>}
          </>}</MenuDeMaisAcoes>}
          linha3={<span className="flex min-w-0 items-center gap-1.5">
            {!i.isActive && <span aria-hidden className="shrink-0">Desativado ·</span>}
            {i.url ? <a href={i.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-1 text-brand hover:underline"><ExternalLink size={12} aria-hidden className="shrink-0" /><span className="truncate">{semProtocolo(i.url)}</span></a>
              : i.repository ? <a href={`https://github.com/${i.repository}`} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-1 hover:text-brand hover:underline"><FolderGit2 size={12} aria-hidden className="shrink-0" /><span className="truncate">{i.repository}</span></a>
              : <span>Sem endereço</span>}
          </span>} />)}</div>}

    {/* O que saiu do cartão (06/12/2026): a descrição, o endereço e o repositório. */}
    <Modal open={!!detalhe} onClose={() => setAberto(null)} title={detalhe?.name ?? ""} maxWidth="max-w-xl">
      {detalhe && <div className="mt-3 space-y-4 text-ui text-fg-secondary">
        <p className="text-helper text-fg-muted">{detalhe.isActive ? `${t.singular === "site" ? "Site" : "App"} ativo` : "Desativado"} · {detalhe.ownerName ? `Responsável: ${detalhe.ownerName}` : "Sem responsável"}</p>
        <TextoRecolhivel texto={detalhe.description || "Sem descrição cadastrada."} />
        {(detalhe.url || detalhe.repository) && <div className="space-y-1.5 text-helper">
          {detalhe.url && <a href={detalhe.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-1.5 text-brand hover:underline"><ExternalLink size={13} aria-hidden className="shrink-0" /><span className="truncate">{semProtocolo(detalhe.url)}</span></a>}
          {detalhe.repository && <a href={`https://github.com/${detalhe.repository}`} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-1.5 text-fg-secondary hover:text-brand hover:underline"><FolderGit2 size={13} aria-hidden className="shrink-0" /><span className="truncate">{detalhe.repository}</span></a>}
        </div>}
        {podeGerir && <div className="flex justify-end"><Button variant="secondary" onClick={() => { setAberto(null); editar(detalhe); }}><Pencil size={14} /> Editar {t.singular}</Button></div>}
      </div>}
    </Modal>

    <Modal open={!!edicao} onClose={() => { if (!ocupado) setEdicao(null); }} title={edicao === "novo" ? t.novo : `Editar ${t.singular}`} maxWidth="max-w-xl">
      <form className="mt-3 space-y-4" onSubmit={e => { e.preventDefault(); void salvar(); }}>
        <CampoForm label="Nome" htmlFor="catalogo-nome" required><Input id="catalogo-nome" required maxLength={120} value={form.name} onChange={e => mudar("name", e.target.value)} /></CampoForm>
        {tipo === "apps" && <CampoForm label="Repositório no GitHub" htmlFor="catalogo-repo" helper={catalogo?.repositorios.length ? "Os repositórios selecionados na integração do GitHub." : "Nenhum repositório selecionado na integração do GitHub."}>
          <Select id="catalogo-repo" value={form.repository} onChange={e => mudar("repository", e.target.value)}><option value="">Sem repositório</option>{form.repository && !catalogo?.repositorios.includes(form.repository) && <option value={form.repository}>{form.repository}</option>}{catalogo?.repositorios.map(r => <option key={r} value={r}>{r}</option>)}</Select>
        </CampoForm>}
        <CampoForm label={tipo === "sites" ? "Endereço" : "Endereço do app"} htmlFor="catalogo-url" required={tipo === "sites"} helper={tipo === "apps" ? "Opcional: onde o app está no ar." : undefined}><Input id="catalogo-url" type="url" required={tipo === "sites"} maxLength={500} placeholder="https://" value={form.url} onChange={e => mudar("url", e.target.value)} /></CampoForm>
        {tipo === "sites" && <CampoForm label="Repositório no GitHub" htmlFor="catalogo-repo" error={erroRepo || undefined}>
          <CampoComSugestoes id="catalogo-repo" maxLength={300} placeholder="dono/nome" sugestoes={catalogo?.repositorios ?? []} value={form.repository} onChange={e => { mudar("repository", e.target.value); setErroRepo(""); }} />
        </CampoForm>}
        <CampoForm label="Responsável" htmlFor="catalogo-dono"><Select id="catalogo-dono" value={form.ownerId} onChange={e => mudar("ownerId", e.target.value)}><option value="">Sem responsável</option>{form.ownerId && !catalogo?.owners.some(u => u.id === form.ownerId) && <option value={form.ownerId}>Responsável indisponível, selecione outro</option>}{catalogo?.owners.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></CampoForm>
        <CampoForm label="O que faz" htmlFor="catalogo-descricao" helper="Escreva como alguém de outro setor pediria: a triagem dos chamados compara os pedidos com este texto."><Textarea id="catalogo-descricao" rows={4} maxLength={2000} value={form.description} onChange={e => mudar("description", e.target.value)} /></CampoForm>
        <Checkbox label="Ativo" checked={form.isActive} onChange={e => mudar("isActive", e.target.checked)} />
        {erroAcao && <p role="alert" className="text-ui text-danger">{erroAcao}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="secondary" disabled={ocupado} onClick={() => setEdicao(null)}>Cancelar</Button><Button type="submit" loading={ocupado}>Salvar {t.singular}</Button></div>
      </form>
    </Modal>
  </section>;
}
