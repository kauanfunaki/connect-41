"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Plus, Search, Trash2 } from "lucide-react";
import { SlideOver } from "@/components/ui/SlideOver";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { Checkbox } from "@/components/ui/Checkbox";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { FormFooter } from "@/components/ui/FormFooter";
import { Selo } from "@/components/ui/Selo";
import { EmptyState } from "@/components/ui/EmptyState";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { SeletorDePessoas } from "./SeletorDePessoas";
import type { CategoriaDaTela } from "./CamposDoChamado";
import { categoria as salvarCategoria } from "@/app/(app)/chamados/actions";
import { A_CLASSIFICAR, caminhoDaCategoria } from "@/lib/chamados/catalogo";
import {
  agruparCategorias, chaveDoGrupo, chaveNova, daListaPadrao, filhaDaListaPadrao, filtrarGrupos, gruposEscolhiveis, modoDaAprovacao, opcoesDoTexto,
  problemaDaCategoria, resumoDaAprovacao, resumoDasPerguntas, resumoDoGrupo, somaDoGrupo, ROTULOS_DA_APROVACAO, TIPOS_DE_CAMPO,
  type CampoDaCategoria, type ModoDaAprovacao,
} from "@/lib/chamados/configuracaoDaTela";

type Pessoa = { id: string; name: string };
/** Os limites de `categoriaSchema` (regras.ts). */
const MAXIMO_DE_PERGUNTAS = 30, MAXIMO_DE_ANEXOS = 5;

/**
 * A aba Categorias (02/12/2026, melhoria-964): a tabela agrupada pelo grupo,
 * com o que a IA pergunta, a aprovação, os chamados dos últimos 90 dias e a
 * situação. "Nova categoria" e o clique na linha abrem o mesmo painel. Até
 * aqui nenhuma tela criava categoria: a lista nascia só do código.
 *
 * Grupos recolhíveis desde 04/12/2026 (Ajustes Gerais 2, ponto 13, MEL-1070):
 * a linha do grupo abre e fecha pela seta, com quantas categorias tem e a soma
 * dos chamados; os grupos começam fechados (regra de 08/10), com "Abrir todos"
 * e a busca no alto. A busca abre os grupos em que achou alguma coisa.
 */
export function CategoriasDosChamados({ categorias, contagem, pessoas }: { categorias: CategoriaDaTela[]; contagem: Record<string, number>; pessoas: Pessoa[] }) {
  const [painel, setPainel] = useState<{ id: string | null } | null>(null);
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(() => new Set());
  const [busca, setBusca] = useState("");
  const grupos = useMemo(() => agruparCategorias(categorias), [categorias]);
  const achados = useMemo(() => filtrarGrupos(grupos, busca), [grupos, busca]);
  const buscando = busca.trim() !== "";
  const nomes = useMemo(() => new Map(pessoas.map(p => [p.id, p.name])), [pessoas]);
  const emEdicao = painel?.id ? categorias.find(c => c.id === painel.id) ?? null : null;
  const total = grupos.reduce((s, g) => s + g.categorias.length, 0);
  const comGrupo = grupos.filter(g => g.grupo).length;
  const todosAbertos = grupos.length > 0 && grupos.every(g => abertos.has(chaveDoGrupo(g)));
  const fechar = () => setPainel(null);
  const alternar = (chave: string) => setAbertos(a => {
    const n = new Set(a);
    if (n.has(chave)) n.delete(chave); else n.add(chave);
    return n;
  });
  // A busca, a contagem e os botões da lista na barra do casco (lote 4 do
  // design system); a busca sem resultado é o vazio no lugar da tabela.
  return <div className="space-y-3">
    <CascoDaTabela
      busca={<CampoDeBusca aria-label="Buscar categoria" placeholder="Buscar categoria" value={busca} onChange={e => setBusca(e.target.value)} className="max-w-xs" />}
      contagem={`${contarItens(total, "categoria", "categorias")}${comGrupo ? ` em ${contarItens(comGrupo, "grupo", "grupos")}` : ""}`}
      acoes={<>
        {!buscando && <Button variant="ghost" size="sm" onClick={() => setAbertos(todosAbertos ? new Set() : new Set(grupos.map(chaveDoGrupo)))}>{todosAbertos ? "Fechar todos" : "Abrir todos"}</Button>}
        <Button size="sm" onClick={() => setPainel({ id: null })}><Plus size={14} aria-hidden /> Nova categoria</Button>
      </>}
    >
    {achados.length === 0 ? (busca.trim()
      ? <EmptyState icon={<Search />} title={`Nenhuma categoria com “${busca.trim()}”`} description="Tente outra busca." />
      : <EmptyState icon={<Plus />} title="Nenhuma categoria ainda" description="Crie a primeira em Nova categoria." />) : (
    <TabelaPadrao>
      <table className="w-full min-w-190">
        <thead><tr>
          <th className="c41-a-esquerda">Categoria</th><th>O que a IA pergunta</th><th>Aprovação</th><th>Chamados nos últimos 90 dias</th><th>Situação</th>
        </tr></thead>
        {achados.map(g => {
          const chave = chaveDoGrupo(g), aberto = buscando || abertos.has(chave), idDasLinhas = `categorias-do-grupo-${chave}`;
          return <tbody key={chave} id={idDasLinhas}>
          {/* A linha do grupo mantém as colunas (sem célula na largura toda):
              o grupo na primeira, as duas do meio vazias, a soma e a situação
              nas delas. */}
          <tr className="border-b border-border bg-surface-2">
            <th scope="rowgroup" className="c41-a-esquerda py-1.5 font-semibold text-fg">
              {/* A seta abre e fecha o grupo; buscando, todos ficam abertos. */}
              <Button variant="ghost" size="sm" aria-expanded={aberto} aria-controls={idDasLinhas} disabled={buscando} onClick={() => alternar(chave)} className="-ml-2 gap-2 px-2 text-fg disabled:opacity-100">
                <ChevronRight size={15} aria-hidden className={`text-fg-muted transition-transform motion-reduce:transition-none ${aberto ? "rotate-90" : ""}`} />
                <span className="font-semibold">{g.grupo?.name ?? "Sem grupo"}</span>
                <span className="font-normal text-fg-muted">{resumoDoGrupo(g)}</span>
              </Button>
            </th>
            <td />
            <td />
            <td className="tabular-nums font-medium text-fg">{somaDoGrupo(g, contagem)}</td>
            <td>{g.grupo && <Situacao ativa={g.grupo.active} />}</td>
          </tr>
          {aberto && g.categorias.map(c => {
            // "A classificar" é a categoria de contingência da triagem: fica à vista, sem edição.
            const editavel = c.name !== A_CLASSIFICAR;
            const caminho = caminhoDaCategoria(categorias, c.id).split(" › ");
            const nome = g.grupo && caminho.length > 1 ? caminho.slice(1).join(" › ") : c.name;
            const perguntas = resumoDasPerguntas(c.formSchema);
            return <tr key={c.id} onClick={editavel ? () => setPainel({ id: c.id }) : undefined} className={`border-b border-border-soft ${editavel ? "cursor-pointer hover:bg-surface-hover" : ""} ${c.active ? "" : "text-fg-muted"}`.trim()}>
              <td className="c41-a-esquerda">
                {/* Alinhada ao nome do grupo, depois da seta. */}
                <span className="block pl-6">
                  {editavel
                    ? <button type="button" onClick={e => { e.stopPropagation(); setPainel({ id: c.id }); }} className={`text-left font-medium hover:text-brand focus-visible:outline-2 focus-visible:outline-brand ${c.active ? "text-fg" : "text-fg-muted"}`}>{nome}</button>
                    : <span className="font-medium">{nome}</span>}
                </span>
              </td>
              <td><span className="mx-auto block max-w-72 truncate" data-dica={c.formSchema.length > 3 ? c.formSchema.map(f => f.label).join(", ") : undefined}>{perguntas}</span></td>
              <td>{resumoDaAprovacao(c, id => nomes.get(id))}</td>
              <td className="tabular-nums">{contagem[c.id] ?? 0}</td>
              <td><Situacao ativa={c.active} /></td>
            </tr>;
          })}
          </tbody>;
        })}
      </table>
    </TabelaPadrao>
    )}
    </CascoDaTabela>
    <SlideOver open={painel !== null} onClose={fechar} title={emEdicao ? emEdicao.name : "Nova categoria"} width="max-w-lg" fundo="leve">
      {painel && <PainelDaCategoria key={painel.id ?? "nova"} categoria={emEdicao} categorias={categorias} pessoas={pessoas} onFechar={fechar} />}
    </SlideOver>
  </div>;
}

function Situacao({ ativa }: { ativa: boolean }) {
  return <Selo tom={ativa ? "sucesso" : "neutro"}>{ativa ? "Ativa" : "Desligada"}</Selo>;
}

type CampoNoPainel = { id: string; key: string | null; label: string; type: CampoDaCategoria["type"]; required: boolean; opcoes: string; original: CategoriaDaTela["formSchema"][number] | null };
type AnexoNoPainel = { id: string; key: string | null; label: string; required: boolean; original: CategoriaDaTela["requiredAttachments"][number] | null };
let proximo = 0;
const idNovo = () => `novo-${++proximo}`;

/**
 * O painel de criar e editar (02/12/2026, melhoria-964). Mostra nome, grupo,
 * situação, as perguntas da IA, os anexos e a aprovação. O que ele não mostra
 * — o modelo da descrição, o modo de aplicá-lo, o checklist, as regras e a
 * ajuda de cada campo, os formatos do anexo — volta como veio.
 */
function PainelDaCategoria({ categoria, categorias, pessoas, onFechar }: { categoria: CategoriaDaTela | null; categorias: CategoriaDaTela[]; pessoas: Pessoa[]; onFechar: () => void }) {
  const router = useRouter();
  const ids = useId();
  const [nome, setNome] = useState(categoria?.name ?? "");
  const [grupo, setGrupo] = useState(categoria?.parentId ?? "");
  const [ativa, setAtiva] = useState(categoria?.active ?? true);
  const [campos, setCampos] = useState<CampoNoPainel[]>(() => (categoria?.formSchema ?? []).map(f => ({ id: idNovo(), key: f.key, label: f.label, type: f.type, required: f.required, opcoes: f.options.join("; "), original: f })));
  const [anexos, setAnexos] = useState<AnexoNoPainel[]>(() => (categoria?.requiredAttachments ?? []).map(a => ({ id: idNovo(), key: a.key, label: a.label, required: a.required, original: a })));
  const [aprovacao, setAprovacao] = useState<ModoDaAprovacao>(categoria ? modoDaAprovacao(categoria) : "NENHUMA");
  const [aprovadores, setAprovadores] = useState<string[]>(categoria?.requiresApproval && categoria.approvalMode === "SPECIFIC_USERS" ? categoria.approvalUserIds : []);
  const [busy, setBusy] = useState(false), [erro, setErro] = useState("");

  const travado = categoria && daListaPadrao(categoria.name) ? "Da lista padrão: o nome não muda." : undefined;
  const precisaDeGrupo = filhaDaListaPadrao(categoria?.name ?? "");
  const grupos = gruposEscolhiveis(categorias).filter(g => g.id !== categoria?.id);
  // Um pai que não é grupo da lista (árvore mais funda, de antes) continua escolhido.
  const paiForaDaLista = categoria?.parentId && !grupos.some(g => g.id === categoria.parentId) ? categorias.find(c => c.id === categoria.parentId) : null;
  const nomeDaPessoa = (id: string) => pessoas.find(p => p.id === id)?.name ?? "Pessoa sem acesso";
  const mudarCampo = (id: string, parte: Partial<CampoNoPainel>) => setCampos(cs => cs.map(f => f.id === id ? { ...f, ...parte } : f));
  const mudarAnexo = (id: string, parte: Partial<AnexoNoPainel>) => setAnexos(as => as.map(a => a.id === id ? { ...a, ...parte } : a));
  const obrigatorios = anexos.filter(a => a.required).length;

  function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro("");
    const problema = problemaDaCategoria({ name: nome, campos, anexos, aprovacao, aprovadores });
    if (problema) { setErro(problema); return; }
    // Chave nova só para o que é novo: as respostas dos chamados antigos estão gravadas na chave de antes.
    const chavesDosCampos = campos.flatMap(f => f.key ? [f.key] : []), chavesDosAnexos = anexos.flatMap(a => a.key ? [a.key] : []);
    const formSchema = campos.map(f => {
      const key = f.key ?? chaveNova(f.label, chavesDosCampos);
      if (!f.key) chavesDosCampos.push(key);
      return { ...f.original, key, label: f.label.trim(), type: f.type, required: f.required, options: f.type === "select" ? opcoesDoTexto(f.opcoes) : [] };
    });
    const requiredAttachments = anexos.map(a => {
      const key = a.key ?? chaveNova(a.label, chavesDosAnexos);
      if (!a.key) chavesDosAnexos.push(key);
      return { mime: [], ...a.original, key, label: a.label.trim(), required: a.required };
    });
    const dados = {
      ...(categoria ? { id: categoria.id, descriptionTemplate: categoria.descriptionTemplate, templateApplyMode: categoria.templateApplyMode, checklistTemplate: categoria.checklistTemplate } : {}),
      name: nome.trim(), parentId: grupo || null, active: ativa, formSchema, requiredAttachments,
      requiresApproval: aprovacao !== "NENHUMA", approvalMode: aprovacao === "SPECIFIC_USERS" ? "SPECIFIC_USERS" : "REQUESTER_COORDINATOR",
      approvalUserIds: aprovacao === "SPECIFIC_USERS" ? aprovadores : [],
    };
    setBusy(true);
    void salvarCategoria(dados).then(r => { if (!r.ok) setErro(r.error); else { router.refresh(); onFechar(); } }).catch(() => setErro("Falha ao salvar.")).finally(() => setBusy(false));
  }

  return <form onSubmit={salvar} noValidate className="space-y-4">
    <fieldset disabled={busy} className="space-y-4">
      <CampoForm label="Nome" htmlFor={`${ids}-nome`} required travado={travado}>
        <Input id={`${ids}-nome`} value={nome} maxLength={120} readOnly={!!travado} autoFocus={!categoria} onChange={e => setNome(e.target.value)} />
      </CampoForm>
      <CampoForm label="Grupo" htmlFor={`${ids}-grupo`}>
        <Select id={`${ids}-grupo`} value={grupo} onChange={e => setGrupo(e.target.value)}>
          {!precisaDeGrupo && <option value="">Sem grupo</option>}
          {grupos.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          {paiForaDaLista && <option value={paiForaDaLista.id}>{caminhoDaCategoria(categorias, paiForaDaLista.id)}</option>}
        </Select>
      </CampoForm>
      <Switch checked={ativa} onCheckedChange={setAtiva} rotulo="Ativa" />

      <BlocoRecolhivel titulo="O que a IA pergunta" resumo={campos.length ? `${campos.length} ${campos.length === 1 ? "pergunta" : "perguntas"}` : "Nenhuma"} classeDoConteudo="space-y-3 px-4 pb-4">
        {campos.map((f, i) => <div key={f.id} className="space-y-2 rounded-md border border-border-soft p-2.5">
          <div className="flex items-center gap-2">
            <Input compact aria-label={`Pergunta ${i + 1}: rótulo`} placeholder="Rótulo" maxLength={120} value={f.label} onChange={e => mudarCampo(f.id, { label: e.target.value })} />
            <Select compact aria-label={`Pergunta ${i + 1}: tipo`} className="w-32 shrink-0" value={f.type} onChange={e => mudarCampo(f.id, { type: e.target.value as CampoDaCategoria["type"] })}>
              {TIPOS_DE_CAMPO.map(t => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
            </Select>
            <IconButton aria-label={`Retirar a pergunta ${f.label || i + 1}`} onClick={() => setCampos(cs => cs.filter(x => x.id !== f.id))}><Trash2 size={14} /></IconButton>
          </div>
          {f.type === "select" && <Input compact aria-label={`Pergunta ${i + 1}: opções, separadas por ponto e vírgula`} placeholder="Opções: Sim; Não" value={f.opcoes} onChange={e => mudarCampo(f.id, { opcoes: e.target.value })} />}
          <Checkbox id={`${ids}-campo-${f.id}`} label="Obrigatória" checked={f.required} onChange={e => mudarCampo(f.id, { required: e.target.checked })} />
        </div>)}
        <Button type="button" variant="secondary" size="sm" disabled={campos.length >= MAXIMO_DE_PERGUNTAS} onClick={() => setCampos(cs => [...cs, { id: idNovo(), key: null, label: "", type: "text", required: false, opcoes: "", original: null }])}><Plus size={14} aria-hidden /> Adicionar pergunta</Button>
      </BlocoRecolhivel>

      <BlocoRecolhivel titulo="Anexos" resumo={!anexos.length ? "Nenhum" : obrigatorios ? `${obrigatorios} ${obrigatorios === 1 ? "obrigatório" : "obrigatórios"}` : `${anexos.length} opcional${anexos.length === 1 ? "" : "is"}`} classeDoConteudo="space-y-3 px-4 pb-4">
        {anexos.map((a, i) => <div key={a.id} className="flex flex-wrap items-center gap-2">
          <Input compact aria-label={`Anexo ${i + 1}: rótulo`} placeholder="Ex.: Print do erro" maxLength={120} className="w-auto min-w-0 flex-1" value={a.label} onChange={e => mudarAnexo(a.id, { label: e.target.value })} />
          <Checkbox id={`${ids}-anexo-${a.id}`} label="Obrigatório" checked={a.required} onChange={e => mudarAnexo(a.id, { required: e.target.checked })} />
          <IconButton aria-label={`Retirar o anexo ${a.label || i + 1}`} onClick={() => setAnexos(as => as.filter(x => x.id !== a.id))}><Trash2 size={14} /></IconButton>
        </div>)}
        <Button type="button" variant="secondary" size="sm" disabled={anexos.length >= MAXIMO_DE_ANEXOS} onClick={() => setAnexos(as => [...as, { id: idNovo(), key: null, label: "", required: true, original: null }])}><Plus size={14} aria-hidden /> Adicionar anexo</Button>
      </BlocoRecolhivel>

      <BlocoRecolhivel titulo="Aprovação" resumo={resumoDaAprovacao({ requiresApproval: aprovacao !== "NENHUMA", approvalMode: aprovacao, approvalUserIds: aprovadores }, id => pessoas.find(p => p.id === id)?.name)} classeDoConteudo="space-y-3 px-4 pb-4">
        <CampoForm label="Quem aprova" htmlFor={`${ids}-aprovacao`}>
          <Select id={`${ids}-aprovacao`} value={aprovacao} onChange={e => setAprovacao(e.target.value as ModoDaAprovacao)}>
            {(Object.keys(ROTULOS_DA_APROVACAO) as ModoDaAprovacao[]).map(m => <option key={m} value={m}>{ROTULOS_DA_APROVACAO[m]}</option>)}
          </Select>
        </CampoForm>
        {aprovacao === "SPECIFIC_USERS" && <SeletorDePessoas titulo="Aprovadores" selecionados={aprovadores} opcoes={pessoas} nome={nomeDaPessoa} vazio="Ninguém ainda" disabled={busy}
          onAdicionar={id => setAprovadores(a => [...a, id])} onRetirar={id => setAprovadores(a => a.filter(x => x !== id))} />}
      </BlocoRecolhivel>

      {/* O rodapé padrão (02/12/2026, melhoria-977): erro ao lado dos botões e "Salvando…" no envio. */}
      <FormFooter pending={busy} submitLabel={categoria ? "Salvar" : "Criar categoria"} pendingLabel={categoria ? undefined : "Criando…"} onCancel={onFechar} erro={erro || undefined} />
    </fieldset>
  </form>;
}
