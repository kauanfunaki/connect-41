"use client";

import { useState } from "react";
import { AppWindow, Bot, Globe } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { FormSection } from "@/components/ui/FormSection";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { FormFooter } from "@/components/ui/FormFooter";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoComSugestoes } from "@/components/ui/CampoComSugestoes";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Switch } from "@/components/ui/Switch";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { identificadorDoNome, lerRepositorio } from "@/lib/ops/regras";
import type { ItemDoCatalogo } from "@/lib/ops/catalogo";
import type { WatcherOps } from "@/lib/ops/tipos";

export type TipoDoCadastro = "robo" | "site" | "app";
/** O que abre a janela: o tipo e, na edição, o registro. */
export type Cadastro =
  | { tipo: "robo"; item: WatcherOps | null }
  | { tipo: "site" | "app"; item: ItemDoCatalogo | null };

const TIPOS: Record<TipoDoCadastro, { rotulo: string; singular: string; icone: React.ReactNode }> = {
  robo: { rotulo: "Robô", singular: "robô", icone: <Bot /> },
  site: { rotulo: "Site", singular: "site", icone: <Globe /> },
  app: { rotulo: "App", singular: "app", icone: <AppWindow /> },
};

const emBranco = { name: "", slug: "", description: "", ownerId: "", client: "", url: "", repository: "", folderInput: "", folderOutput: "", isActive: true };
type Formulario = typeof emBranco;
const ERRO_DO_REPOSITORIO = "Informe o repositório como dono/nome (ex.: kauanfunaki/connect-41).";

function doRegistro(c: Cadastro): Formulario {
  if (!c.item) return emBranco;
  if (c.tipo === "robo") {
    const w = c.item;
    return { ...emBranco, name: w.name, slug: w.slug, description: w.description ?? "", ownerId: w.ownerId ?? "", client: w.client ?? "", repository: w.repository ?? "", folderInput: w.folderInput ?? "", folderOutput: w.folderOutput ?? "", isActive: w.isActive };
  }
  const i = c.item;
  return { ...emBranco, name: i.name, description: i.description ?? "", ownerId: i.ownerId ?? "", url: i.url ?? "", repository: i.repository ?? "", isActive: i.isActive };
}

async function gravar(url: string, method: string, body: unknown) {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Não foi possível salvar. Atualize e tente novamente.");
}

type Props = {
  /** null: fechada. */
  cadastro: Cadastro | null;
  onClose: () => void;
  owners: { id: string; name: string }[];
  /** Os repositórios da integração do GitHub. */
  repositorios: string[];
  /** Depois de gravar: a tela relê os robôs ou o catálogo. */
  onSalvo: (tipo: TipoDoCadastro) => void | Promise<void>;
};

/**
 * Uma janela só para cadastrar e editar robô, site e app no Orquestrador
 * (08/12/2026, Notion 07/12, ponto 32, alternativa A do tema 11, MEL-1209).
 * Eram duas janelas de campos em fila, todos do mesmo peso, com o
 * identificador técnico logo no início.
 *
 * O tipo é escolhido em cartões no topo (na edição, fica o do registro). Os
 * campos vêm em seções: "O que é" (o identificador do robô sai do nome e só
 * se troca se quiser), "Quem cuida" e "Onde roda", recolhida com o resumo na
 * linha. O "Recebendo" (ou "Ativo") fica no rodapé, e o botão diz o que cria.
 * As validações e os endpoints são os de antes.
 */
export function CadastroNoOrquestrador({ cadastro, ...resto }: Props) {
  if (!cadastro) return null;
  return <JanelaDoCadastro key={cadastro.item ? `${cadastro.tipo}:${"slug" in cadastro.item ? cadastro.item.slug : cadastro.item.id}` : "novo"} cadastro={cadastro} {...resto} />;
}

function JanelaDoCadastro({ cadastro, onClose, owners, repositorios, onSalvo }: Props & { cadastro: Cadastro }) {
  const toast = useToast();
  const editando = !!cadastro.item;
  const [tipo, setTipo] = useState<TipoDoCadastro>(cadastro.tipo);
  const [form, setForm] = useState<Formulario>(() => doRegistro(cadastro));
  // O identificador acompanha o nome até a pessoa pedir para trocar.
  const [trocandoId, setTrocandoId] = useState(false);
  const [ondeAberto, setOndeAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false), [erroAcao, setErroAcao] = useState(""), [erroRepo, setErroRepo] = useState(""), [erroId, setErroId] = useState("");
  const t = TIPOS[tipo];
  const robo = tipo === "robo";
  const mudar = (campo: keyof Formulario, valor: string | boolean) => setForm(f => ({ ...f, [campo]: valor }));
  const identificador = editando || trocandoId ? form.slug : identificadorDoNome(form.name);

  async function salvar() {
    setErroAcao(""); setErroRepo(""); setErroId("");
    // O repositório colado como endereço vira "dono/nome" (03/12/2026,
    // funcionalidade-1015) — no robô e no site; o do app vem da lista.
    const repositorio = tipo !== "app" && form.repository.trim() ? lerRepositorio(form.repository) : form.repository;
    if (repositorio === null) { setErroRepo(ERRO_DO_REPOSITORIO); setOndeAberto(true); return; }
    if (robo && !editando && !identificador) { setTrocandoId(true); setErroId("O nome não tem letra nem número: escreva o identificador."); return; }
    setOcupado(true);
    try {
      if (robo) {
        const corpo = { slug: identificador, name: form.name, ownerId: form.ownerId, description: form.description, client: form.client, folderInput: form.folderInput, folderOutput: form.folderOutput, repository: repositorio, isActive: form.isActive };
        const item = cadastro.tipo === "robo" ? cadastro.item : null;
        if (item) await gravar(`/api/ops/watchers/${encodeURIComponent(item.slug)}`, "PATCH", { ...corpo, version: item.version });
        else await gravar("/api/ops/watchers", "POST", corpo);
        toast.success("Automação salva.");
      } else {
        const endpoint = tipo === "site" ? "/api/ops/sites" : "/api/ops/apps";
        const corpo = { name: form.name, url: form.url, ownerId: form.ownerId, description: form.description, isActive: form.isActive, repository: repositorio };
        const item = cadastro.tipo !== "robo" ? cadastro.item : null;
        if (item) await gravar(`${endpoint}/${item.id}`, "PATCH", { ...corpo, version: item.version });
        else await gravar(endpoint, "POST", corpo);
        toast.success(tipo === "site" ? "Site salvo." : "App salvo.");
      }
      onClose();
      await onSalvo(tipo);
    } catch (e) { setErroAcao(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setOcupado(false); }
  }

  const pastas = [form.folderInput, form.folderOutput].filter(p => p.trim()).length;
  const resumoDeOnde = robo
    ? [form.repository.trim() || null, pastas ? `${pastas} ${pastas === 1 ? "pasta" : "pastas"}` : null].filter(Boolean).join(" · ") || "repositório e pastas"
    : form.repository.trim() || "repositório";

  return (
    <Modal open onClose={() => { if (!ocupado) onClose(); }} title={editando ? `Editar ${t.singular}` : "Cadastrar no Orquestrador"} maxWidth="max-w-xl">
      <form className="mt-3" onSubmit={e => { e.preventDefault(); void salvar(); }}>
        <RadioGroup<TipoDoCadastro> aria-label="O que cadastrar" valor={tipo} onChange={setTipo} colunas="sm:grid-cols-3" className="mb-5"
          opcoes={(Object.keys(TIPOS) as TipoDoCadastro[]).map(v => ({ valor: v, rotulo: TIPOS[v].rotulo, icone: TIPOS[v].icone, disabled: editando && v !== cadastro.tipo }))} />

        <FormSection title="O que é">
          <div>
            <CampoForm label="Nome" htmlFor="cadastro-ops-nome" required>
              <Input id="cadastro-ops-nome" required maxLength={120} value={form.name} onChange={e => { mudar("name", e.target.value); setErroId(""); }} />
            </CampoForm>
            {robo && !trocandoId && (
              <p className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-helper text-fg-muted">
                <span>Identificador:</span>
                <span className="min-w-0 truncate font-mono text-fg-secondary">{identificador || "sai do nome"}</span>
                {editando ? <span>· não muda depois do cadastro</span>
                  : <>· <Button variant="link" onClick={() => { setForm(f => ({ ...f, slug: identificadorDoNome(f.name) })); setTrocandoId(true); }}>trocar</Button></>}
              </p>
            )}
          </div>
          {robo && trocandoId && (
            <CampoForm label="Identificador" htmlFor="cadastro-ops-identificador" required error={erroId || undefined} helper="Letras minúsculas, números, - ou _ (sem começar ou terminar com - ou _).">
              <Input id="cadastro-ops-identificador" required maxLength={60} pattern="[a-z0-9]+([-_][a-z0-9]+)*" title="Letras minúsculas, números, - ou _" className="font-mono"
                value={form.slug} placeholder="ex.: dominio_xls_to_txt" onChange={e => { mudar("slug", e.target.value); setErroId(""); }} />
            </CampoForm>
          )}
          {!robo && (
            <CampoForm label={tipo === "site" ? "Endereço" : "Endereço do app"} htmlFor="cadastro-ops-url" required={tipo === "site"} helper={tipo === "app" ? "Opcional: onde o app está no ar." : undefined}>
              <Input id="cadastro-ops-url" type="url" required={tipo === "site"} maxLength={500} placeholder="https://" value={form.url} onChange={e => mudar("url", e.target.value)} />
            </CampoForm>
          )}
          <CampoForm label="O que faz" htmlFor="cadastro-ops-descricao" dica={robo ? undefined : "A triagem dos chamados compara os pedidos com este texto."}>
            <Textarea id="cadastro-ops-descricao" rows={3} maxLength={robo ? 1000 : 2000} placeholder="Escreva como alguém de outro setor pediria" value={form.description} onChange={e => mudar("description", e.target.value)} />
          </CampoForm>
        </FormSection>

        <FormSection title="Quem cuida">
          <div className={`grid gap-4 ${robo ? "sm:grid-cols-2" : ""}`}>
            <CampoForm label="Dono" htmlFor="cadastro-ops-dono" dica={robo ? "Recebe uma notificação no Connect quando a automação registra um erro." : undefined}>
              <Select id="cadastro-ops-dono" value={form.ownerId} onChange={e => mudar("ownerId", e.target.value)}>
                <option value="">Sem responsável</option>
                {form.ownerId && !owners.some(u => u.id === form.ownerId) && <option value={form.ownerId}>Responsável indisponível, selecione outro</option>}
                {owners.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
              </Select>
            </CampoForm>
            {robo && (
              <CampoForm label="Cliente ou grupo" htmlFor="cadastro-ops-cliente">
                <Input id="cadastro-ops-cliente" maxLength={120} value={form.client} onChange={e => mudar("client", e.target.value)} />
              </CampoForm>
            )}
          </div>
        </FormSection>

        <BlocoRecolhivel titulo="Onde roda" resumo={<span className="block max-w-56 truncate sm:max-w-72">{resumoDeOnde}</span>} aberto={ondeAberto} onAbertoChange={setOndeAberto} className="bg-surface-2" classeDoConteudo="space-y-4 px-4 pb-4">
          {tipo === "app" ? (
            <CampoForm label="Repositório no GitHub" htmlFor="cadastro-ops-repositorio" helper={repositorios.length ? "Os repositórios selecionados na integração do GitHub." : "Nenhum repositório selecionado na integração do GitHub."}>
              <Select id="cadastro-ops-repositorio" value={form.repository} onChange={e => mudar("repository", e.target.value)}>
                <option value="">Sem repositório</option>
                {form.repository && !repositorios.includes(form.repository) && <option value={form.repository}>{form.repository}</option>}
                {repositorios.map(r => <option key={r} value={r}>{r}</option>)}
              </Select>
            </CampoForm>
          ) : (
            <CampoForm label="Repositório no GitHub" htmlFor="cadastro-ops-repositorio" error={erroRepo || undefined}>
              <CampoComSugestoes id="cadastro-ops-repositorio" maxLength={300} placeholder="dono/nome" sugestoes={repositorios} value={form.repository} onChange={e => { mudar("repository", e.target.value); setErroRepo(""); }} />
            </CampoForm>
          )}
          {robo && (
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoForm label="Pasta de entrada" htmlFor="cadastro-ops-pasta-entrada"><Input id="cadastro-ops-pasta-entrada" maxLength={1000} value={form.folderInput} onChange={e => mudar("folderInput", e.target.value)} /></CampoForm>
              <CampoForm label="Pasta de saída" htmlFor="cadastro-ops-pasta-saida"><Input id="cadastro-ops-pasta-saida" maxLength={1000} value={form.folderOutput} onChange={e => mudar("folderOutput", e.target.value)} /></CampoForm>
            </div>
          )}
        </BlocoRecolhivel>

        {robo && !form.isActive && <p className="mt-4 text-helper text-warning-fg">Ao desligar o recebimento, a chave atual será revogada. O histórico permanece disponível.</p>}
        <div className="mt-5">
          <FormFooter pending={ocupado} onCancel={onClose} erro={erroAcao || undefined}
            submitLabel={editando ? "Salvar alterações" : `Cadastrar ${t.singular}`}
            esquerda={<Switch checked={form.isActive} onCheckedChange={v => mudar("isActive", v)} rotulo={robo ? "Recebendo" : "Ativo"} />} />
        </div>
      </form>
    </Modal>
  );
}
