"use client";

import { useState } from "react";
import { AppWindow, ExternalLink, FileText, FolderGit2, Globe, Pencil, Plus, Search } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { TextoRecolhivel } from "@/components/ui/TextoRecolhivel";
import type { CatalogoOps as Catalogo, ItemDoCatalogo } from "@/lib/ops/catalogo";
import { CartaoPequeno, GRADE_DE_CARTOES } from "./CartaoPequeno";

// Sites e Apps do Ops Center (28/10/2026). O cadastro é o que a triagem dos
// chamados lê para apontar "isso já existe" e quem responde por ele, então a
// descrição pede o que o item faz, nas palavras de quem vai pedir.
//
// Abas da tela do Orquestrador desde 06/12/2026 (MEL-1144): o catálogo é lido
// pela tela (a contagem vai na aba), o "Novo site/app" fica no cabeçalho dela
// e o cartão é o pequeno, com a descrição no "Ver detalhes".
//
// Cadastrar e editar abrem a janela única do Orquestrador, a mesma do robô
// (`CadastroNoOrquestrador`, 08/12/2026, MEL-1209), que mora na tela.

type Tipo = "sites" | "apps";
const TEXTOS = {
  sites: { singular: "site", novo: "Novo site", vazio: "Nenhum site cadastrado", icone: Globe, endpoint: "/api/ops/sites" },
  apps: { singular: "app", novo: "Novo app", vazio: "Nenhum app cadastrado", icone: AppWindow, endpoint: "/api/ops/apps" },
};
const semProtocolo = (url: string) => url.replace(/^https?:\/\//, "");

export function CatalogoOps({ tipo, podeGerir, catalogo, erro, carregar, onEditar }: {
  tipo: Tipo; podeGerir: boolean;
  /** O catálogo lido pela tela (null enquanto carrega). */
  catalogo: Catalogo | null; erro: string; carregar: () => Promise<void>;
  /** Abre a janela de cadastro: o item, na edição; null, no novo. */
  onEditar: (item: ItemDoCatalogo | null) => void;
}) {
  const t = TEXTOS[tipo], Icone = t.icone;
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);

  const editar = (item: ItemDoCatalogo | "novo") => onEditar(item === "novo" ? null : item);

  const itens = catalogo?.[tipo] ?? [];
  const termo = busca.toLocaleLowerCase("pt-BR").trim();
  const visiveis = itens.filter(i => !termo || [i.name, i.description, i.ownerName, i.url, i.repository].some(v => v?.toLocaleLowerCase("pt-BR").includes(termo)));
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

  </section>;
}
