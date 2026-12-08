"use client";

import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar, CheckCircle2, ChevronDown, Flag, FolderKanban, LayoutTemplate, Paperclip, Plus, Repeat, Sparkles, Tag as TagIcon,
  Trash2, Users, Video, X,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Dropdown, DropdownItem } from "@/components/ui/Dropdown";
import { ItemDoMenu, Popover } from "@/components/ui/Popover";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CampoData } from "@/components/ui/CampoData";
import { CampoDataHora } from "@/components/ui/CampoDataHora";
import { CampoForm } from "@/components/ui/CampoForm";
import { Aviso } from "@/components/ui/Aviso";
import { EtiquetaColorida } from "@/components/ui/EtiquetaColorida";
import { RichTextEditor } from "@/components/ui/RichTextEditor";
import { useToast } from "@/components/ui/Toast";
import type { Opcao } from "@/components/shared/SearchableSelect";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { AssigneeToggleList } from "@/components/kanban/AssigneeToggleList";
import { TagToggleList } from "@/components/kanban/TagToggleList";
import { SeletorDeCapa } from "@/components/kanban/SeletorDeCapa";
import { uploadComProgresso } from "@/lib/uploadComProgresso";
import { OPCOES_DE_PRIORIDADE, ROTULO_DA_PRIORIDADE } from "@/lib/kanban/camposDaTarefa";
import { BandeiraDaPrioridade, Prioridade } from "@/components/ui/Prioridade";
import { nivelDaTarefa } from "@/lib/prioridade";
import {
  ABAS_DA_NOVA_TAREFA, FREQUENCIAS, ROTULO_DA_ABA, ROTULO_DA_FREQUENCIA,
  type AbaDaNovaTarefa, type DadosDoModelo, type Frequencia, type ProvedorDaReuniao,
} from "@/lib/kanban/novaTarefa";
import type { CorDaCapa } from "@/lib/kanban/capa";
import type { ContextoDaNovaTarefa, ModeloNaTela } from "@/lib/kanban/novaTarefaServidor";
import type { ResultadoDaNovaTarefa } from "@/app/(app)/kanban/nova-tarefa-actions";

type Acoes = {
  criar: (pipelineId: string, entrada: unknown) => Promise<ResultadoDaNovaTarefa>;
  escreverComCeci: (pipelineId: string, titulo: string) => Promise<{ ok: true; html: string } | { error: string }>;
  salvarModelo: (pipelineId: string, nome: string, entrada: unknown) => Promise<{ ok: true; modelo: ModeloNaTela } | { error: string }>;
  excluirModelo: (id: string) => Promise<{ ok: true } | { error: string }>;
  buscarEntidades: (tipo: "COMPANY" | "PERSON", termo: string, incluir: string[]) => Promise<{ opcoes: Opcao[]; incluidas: Opcao[] }>;
};

type Props = { contexto: ContextoDaNovaTarefa; acoes: Acoes };

const ICONE_DA_ABA: Record<AbaDaNovaTarefa, typeof CheckCircle2> = { TAREFA: CheckCircle2, REUNIAO: Video, RECORRENTE: Repeat };
const ROTULO_DO_PROVEDOR: Record<ProvedorDaReuniao, string> = { GOOGLE: "Google Meet", MICROSOFT: "Microsoft Teams" };

/** Chip da fileira (Status, Responsável…), no desenho da P3: 28px, borda forte. */
function classeDoChip(preenchido: boolean) {
  return `inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border px-2.5 text-button-sm font-medium transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus-ring ${
    preenchido ? "border-brand/40 bg-brand-subtle text-fg" : "border-border-strong text-fg-secondary hover:bg-surface-hover"
  }`;
}

function dataCurta(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

/**
 * "+ Nova tarefa" do topo do quadro, em modal no modelo do ClickUp
 * (02/12/2026, funcionalidade-954, escolha P3-C: A). Abas Tarefa · Reunião ·
 * Recorrente; o quadro no alto; nome grande; descrição com "Escrever com a
 * Ceci"; os chips de Status, Responsável, Vencimento, Prioridade e Etiquetas;
 * a seção Campos (empresa, capa, estimativa); e o rodapé com Modelos, anexo e
 * "Criar tarefa ▾". Antes, o botão do topo abria só o campo em linha. Desde
 * 07/12/2026 o "+ Adicionar atividade" do pé da coluna do Kanban também abre
 * esta janela (`BotaoNovaTarefaNaColuna`); o campo em linha ficou na Lista.
 */
export function BotaoNovaTarefa({ contexto, acoes, size }: Props & { size?: "sm" | "md" }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button type="button" variant="primary" size={size} onClick={() => setAberto(true)}>
        <Plus size={14} aria-hidden /> Nova tarefa
      </Button>
      {aberto && <NovaTarefaModal contexto={contexto} acoes={acoes} onFechar={() => setAberto(false)} />}
    </>
  );
}

/**
 * O "+ Adicionar atividade" do pé da coluna do quadro (07/12/2026, Notion
 * 07/12, ponto 1): abre a mesma janela do "+ Nova tarefa" do topo, já com a
 * coluna escolhida. Antes abria o campo em linha (`NovaTarefaEmLinha`), que
 * continua na visão Lista e no quadro de quem não tem o contexto da Nova tarefa.
 * Alinhado à esquerda do pé, como o texto da coluna.
 */
export function BotaoNovaTarefaNaColuna({ contexto, acoes, stageId, nomeDaColuna }: Props & { stageId: string; nomeDaColuna: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        onClick={() => setAberto(true)}
        aria-label={`Adicionar atividade em ${nomeDaColuna}`}
        className="-ml-2.5"
      >
        <Plus size={11} aria-hidden /> Adicionar atividade
      </Button>
      {aberto && <NovaTarefaModal contexto={contexto} acoes={acoes} colunaInicial={stageId} onFechar={() => setAberto(false)} />}
    </>
  );
}

/**
 * O "Modelo" do pé da coluna do quadro (04/12/2026, MEL-1048, ao lado do
 * "Adicionar atividade", como na alternativa C do quadro compacto): a lista dos
 * modelos do setor; escolher um abre a Nova tarefa já com ele e nesta coluna.
 * Sem modelo salvo, o menu diz onde se cria o primeiro e abre a Nova tarefa em
 * branco na coluna.
 */
export function BotaoModeloDaColuna({ contexto, acoes, stageId, nomeDaColuna }: Props & { stageId: string; nomeDaColuna: string }) {
  const [aberto, setAberto] = useState<{ modelo: DadosDoModelo | null } | null>(null);
  return (
    <>
      <Popover
        align="right"
        width={240}
        aria-label={`Modelos para ${nomeDaColuna}`}
        trigger={({ open, toggle }) => (
          // Só o ícone (05/12/2026, MEL-1121): o nome vai no aria-label e na dica.
          <IconButton
            type="button"
            variant="ghost"
            size="sm"
            onClick={toggle}
            aria-expanded={open}
            aria-haspopup="menu"
            aria-label={`Criar com um modelo em ${nomeDaColuna}`}
            title="Criar com um modelo do setor"
          >
            <LayoutTemplate size={14} aria-hidden />
          </IconButton>
        )}
      >
        {({ close }) => (
          <div className="flex flex-col gap-0.5">
            <p className="c41-rotulo px-2 pt-1 pb-1">Modelos do setor</p>
            {contexto.modelos.length === 0 ? (
              <p className="px-2 py-1.5 text-fs-2 text-fg-muted">Nenhum ainda. Preencha a Nova tarefa e use “Salvar como modelo”.</p>
            ) : (
              contexto.modelos.map((m) => (
                <ItemDoMenu
                  key={m.id}
                  onClick={() => {
                    close();
                    setAberto({ modelo: m.dados });
                  }}
                >
                  {m.nome}
                </ItemDoMenu>
              ))
            )}
            <div className="my-1 border-t border-border" />
            <ItemDoMenu
              icone={<Plus />}
              onClick={() => {
                close();
                setAberto({ modelo: null });
              }}
            >
              Nova tarefa em branco
            </ItemDoMenu>
          </div>
        )}
      </Popover>
      {aberto && (
        <NovaTarefaModal contexto={contexto} acoes={acoes} colunaInicial={stageId} modeloInicial={aberto.modelo} onFechar={() => setAberto(null)} />
      )}
    </>
  );
}

function NovaTarefaModal({
  contexto,
  acoes,
  onFechar,
  colunaInicial,
  modeloInicial = null,
}: Props & { onFechar: () => void; colunaInicial?: string; modeloInicial?: DadosDoModelo | null }) {
  const router = useRouter();
  const toast = useToast();
  const uid = useId();
  const primeira = colunaInicial && contexto.colunas.some((c) => c.id === colunaInicial) ? colunaInicial : (contexto.colunas[0]?.id ?? "");
  // O modelo escolhido no pé da coluna já entra preenchido (04/12/2026), como o
  // `aplicarModelo` faz pelo menu do rodapé.
  const m = modeloInicial;

  const [aba, setAba] = useState<AbaDaNovaTarefa>(m?.aba ?? "TAREFA");
  const [titulo, setTitulo] = useState(m?.titulo ?? "");
  const [descricao, setDescricao] = useState(m?.descricao ?? "");
  // Trocar o conteúdo do editor (rascunho da Ceci, modelo) é montar de novo.
  const [versaoDoEditor, setVersaoDoEditor] = useState(0);
  const [stageId, setStageId] = useState(primeira);
  const [responsaveis, setResponsaveis] = useState<string[]>(() => (m ? m.responsaveis.filter((id) => contexto.usuarios.some((u) => u.id === id)) : []));
  const [etiquetas, setEtiquetas] = useState<string[]>(() => (m ? m.etiquetas.filter((id) => contexto.etiquetas.some((t) => t.id === id)) : []));
  const [vencimento, setVencimento] = useState("");
  const [prioridade, setPrioridade] = useState(m?.prioridade ?? 0);
  const nivelDaPrioridade = nivelDaTarefa(prioridade);
  const [entidadeId, setEntidadeId] = useState("");
  const [capa, setCapa] = useState<CorDaCapa | null>(m?.capa ?? null);
  const [estimativa, setEstimativa] = useState(m?.estimativaMin != null ? String(m.estimativaMin) : "");
  const [frequencia, setFrequencia] = useState<Frequencia>(m?.frequencia ?? "MONTHLY");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [provedor, setProvedor] = useState<ProvedorDaReuniao | "">(contexto.reuniao.provedores[0] ?? "");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [modelos, setModelos] = useState(contexto.modelos);
  const [nomeDoModelo, setNomeDoModelo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [criando, startCriar] = useTransition();
  const [escrevendo, startCeci] = useTransition();
  const [mexendoNoModelo, startModelo] = useTransition();
  const arquivoRef = useRef<HTMLInputElement>(null);

  const coluna = contexto.colunas.find((c) => c.id === stageId);
  const nomesDosResponsaveis = contexto.usuarios.filter((u) => responsaveis.includes(u.id)).map((u) => u.name);
  const etiquetasEscolhidas = contexto.etiquetas.filter((t) => etiquetas.includes(t.id));
  const rotuloDaEntidade = contexto.entityType === "COMPANY" ? "Empresa" : "Colaborador";
  const reuniaoBloqueada = aba === "REUNIAO" && (!contexto.reuniao.pode || contexto.reuniao.provedores.length === 0);

  function entrada() {
    const minutos = Number.parseInt(estimativa, 10);
    return {
      aba, titulo, descricao, stageId, responsaveis, etiquetas,
      vencimento: vencimento || null, prioridade, entidadeId: entidadeId || null, capa,
      estimativaMin: Number.isFinite(minutos) ? minutos : null,
      frequencia: aba === "RECORRENTE" ? frequencia : null,
      reuniao: aba === "REUNIAO" ? { inicio, fim, provedor } : null,
    };
  }

  function limpar() {
    setTitulo(""); setDescricao(""); setVersaoDoEditor((v) => v + 1); setResponsaveis([]); setEtiquetas([]);
    setVencimento(""); setPrioridade(0); setEntidadeId(""); setCapa(null); setEstimativa(""); setInicio(""); setFim("");
    setArquivos([]); setErro(null);
    requestAnimationFrame(() => document.getElementById("nova-tarefa-nome")?.focus());
  }

  function aplicarModelo(m: DadosDoModelo) {
    setAba(m.aba);
    setTitulo(m.titulo);
    setDescricao(m.descricao);
    setVersaoDoEditor((v) => v + 1);
    // Quem saiu do setor e etiqueta apagada ficam de fora.
    setResponsaveis(m.responsaveis.filter((id) => contexto.usuarios.some((u) => u.id === id)));
    setEtiquetas(m.etiquetas.filter((id) => contexto.etiquetas.some((t) => t.id === id)));
    setPrioridade(m.prioridade);
    setCapa(m.capa);
    setEstimativa(m.estimativaMin != null ? String(m.estimativaMin) : "");
    if (m.frequencia) setFrequencia(m.frequencia);
  }

  async function enviarAnexos(itemId: string): Promise<number> {
    let falhas = 0;
    for (const arquivo of arquivos) {
      const form = new FormData();
      form.set("entityType", "PIPELINE_ITEM");
      form.set("entityId", itemId);
      form.set("category", "OUTRO");
      form.set("file", arquivo);
      const r = await uploadComProgresso("/api/documents", form, () => {});
      if (!r.ok) falhas++;
    }
    return falhas;
  }

  function criar(depois: "fechar" | "abrir" | "outra") {
    setErro(null);
    startCriar(async () => {
      let r: ResultadoDaNovaTarefa;
      try {
        r = await acoes.criar(contexto.pipelineId, entrada());
      } catch {
        setErro("Não deu para falar com o servidor. A tarefa não foi criada.");
        return;
      }
      if ("error" in r) {
        setErro(r.error);
        return;
      }
      const falhas = arquivos.length > 0 ? await enviarAnexos(r.itemId) : 0;
      if (r.aviso) toast.error(r.aviso);
      if (falhas > 0) toast.error(`A tarefa ${r.numero} foi criada, mas ${falhas === 1 ? "um anexo não subiu" : `${falhas} anexos não subiram`}. Anexe de novo na tarefa.`);
      toast.show(`Tarefa ${r.numero} criada.`, "success", depois === "abrir" ? undefined : { aoClicar: () => router.push(r.href), rotuloDoClique: "Abrir" });
      if (depois === "outra") {
        limpar();
        router.refresh();
        return;
      }
      onFechar();
      if (depois === "abrir") router.push(r.href);
      else router.refresh();
    });
  }

  function escreverComCeci() {
    startCeci(async () => {
      try {
        const r = await acoes.escreverComCeci(contexto.pipelineId, titulo);
        if ("error" in r) {
          toast.error(r.error);
          return;
        }
        setDescricao(r.html);
        setVersaoDoEditor((v) => v + 1);
      } catch {
        toast.error("A Ceci não respondeu agora. Tente de novo.");
      }
    });
  }

  function salvarModelo(fechar: () => void) {
    startModelo(async () => {
      const r = await acoes.salvarModelo(contexto.pipelineId, nomeDoModelo, entrada());
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      setModelos((atual) => [...atual, r.modelo].sort((a, b) => a.nome.localeCompare(b.nome)));
      setNomeDoModelo("");
      fechar();
      toast.success(`Modelo "${r.modelo.nome}" salvo para o setor.`);
    });
  }

  function excluirModelo(m: ModeloNaTela) {
    startModelo(async () => {
      const r = await acoes.excluirModelo(m.id);
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      setModelos((atual) => atual.filter((x) => x.id !== m.id));
      toast.success(`Modelo "${m.nome}" excluído.`);
    });
  }

  const abas = (
    <div role="tablist" aria-label="O que criar" className="flex items-end gap-1 -mb-2">
      {ABAS_DA_NOVA_TAREFA.map((a) => {
        const Icone = ICONE_DA_ABA[a];
        const ativa = aba === a;
        return (
          <button
            key={a}
            type="button"
            role="tab"
            aria-selected={ativa}
            onClick={() => setAba(a)}
            className={`relative inline-flex h-10 items-center gap-1.5 px-3 text-ui font-medium transition-colors ${
              ativa ? "text-brand after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded after:bg-brand" : "text-fg-secondary hover:text-fg"
            }`}
          >
            <Icone size={14} aria-hidden /> {ROTULO_DA_ABA[a]}
          </button>
        );
      })}
    </div>
  );

  return (
    <Modal open onClose={onFechar} aria-label="Nova tarefa" aoLadoDoTitulo={abas} maxWidth="max-w-[760px]">
      <div className="-mx-5 mb-4 border-t border-border" />
      <div className="flex flex-col gap-4">
        {/* O quadro onde a tarefa nasce. */}
        <div className="flex flex-wrap gap-2">
          <span className={classeDoChip(false)}>
            <FolderKanban size={13} aria-hidden /> {contexto.trilha.join(" › ")}
          </span>
        </div>

        {/* O campo-título do item novo (o `grande`, como no Controle interno). */}
        <Input
          id="nova-tarefa-nome"
          grande
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          placeholder="Nome da tarefa"
          aria-label="Nome da tarefa"
          maxLength={200}
          autoFocus
        />

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-label font-medium text-fg">Descrição</span>
            {contexto.ceciLigada && (
              <Button type="button" variant="ghost" size="xs" onClick={escreverComCeci} disabled={escrevendo} className="text-brand">
                <Sparkles size={12} aria-hidden /> {escrevendo ? "A Ceci está escrevendo…" : "Escrever com a Ceci"}
              </Button>
            )}
          </div>
          <RichTextEditor key={versaoDoEditor} defaultValue={descricao} onChange={setDescricao} />
        </div>

        {aba === "RECORRENTE" && (
          <label className="flex flex-wrap items-center gap-2 text-ui text-fg-secondary">
            <Repeat size={14} aria-hidden /> Repete
            <Select compact aria-label="Frequência" value={frequencia} onChange={(e) => setFrequencia(e.target.value as Frequencia)} className="w-40">
              {FREQUENCIAS.map((f) => (
                <option key={f} value={f}>{ROTULO_DA_FREQUENCIA[f]}</option>
              ))}
            </Select>
            <span className="text-fs-2 text-fg-muted">a partir do vencimento.</span>
          </label>
        )}

        {aba === "REUNIAO" &&
          (!contexto.reuniao.pode ? (
            <Aviso>Só quem coordena o setor agenda reunião. Crie como tarefa e peça a reunião na tarefa.</Aviso>
          ) : contexto.reuniao.provedores.length === 0 ? (
            <Aviso>Para agendar, conecte sua conta Google ou Microsoft em Configurações › Integrações.</Aviso>
          ) : (
            // No CampoForm (02/12/2026, melhoria-977): eram <label> à mão em volta do controle.
            <div key={versaoDoEditor} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <CampoForm label="Início" htmlFor={`${uid}-inicio`}>
                <CampoDataHora id={`${uid}-inicio`} defaultValue={inicio} onChange={setInicio} />
              </CampoForm>
              <CampoForm label="Fim" htmlFor={`${uid}-fim`}>
                <CampoDataHora id={`${uid}-fim`} defaultValue={fim} onChange={setFim} />
              </CampoForm>
              <CampoForm label="Onde" htmlFor={`${uid}-onde`}>
                <Select id={`${uid}-onde`} value={provedor} onChange={(e) => setProvedor(e.target.value as ProvedorDaReuniao)}>
                  {contexto.reuniao.provedores.map((p) => (
                    <option key={p} value={p}>{ROTULO_DO_PROVEDOR[p]}</option>
                  ))}
                </Select>
              </CampoForm>
              <p className="sm:col-span-3 text-fs-2 text-fg-muted">Os responsáveis entram como participantes.</p>
            </div>
          ))}

        {/* Os chips, como no ClickUp: o que se preenche no dia a dia, à vista. */}
        <div className="flex flex-wrap gap-1.5">
          <Dropdown
            width={220}
            trigger={({ open, toggle }) => (
              <button
                type="button"
                onClick={toggle}
                aria-expanded={open}
                aria-label={`Situação: ${coluna?.name ?? ""}. Trocar`}
                className="inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-micro font-semibold uppercase tracking-[0.04em] text-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                style={{ background: coluna?.color ?? "var(--c41-fg-muted)" }}
              >
                {coluna?.name ?? "Situação"} <ChevronDown size={11} aria-hidden />
              </button>
            )}
          >
            {({ close }) =>
              contexto.colunas.map((c) => (
                <DropdownItem key={c.id} onClick={() => { setStageId(c.id); close(); }}>
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="size-2 rounded-full" style={{ background: c.color ?? "var(--c41-fg-muted)" }} />
                    {c.name}
                  </span>
                </DropdownItem>
              ))
            }
          </Dropdown>

          <Dropdown
            width={260}
            trigger={({ open, toggle }) => (
              <button type="button" onClick={toggle} aria-expanded={open} className={classeDoChip(responsaveis.length > 0)}>
                <Users size={13} aria-hidden />
                <span className="truncate max-w-[14rem]">{nomesDosResponsaveis.length > 0 ? nomesDosResponsaveis.join(", ") : "Responsável"}</span>
              </button>
            )}
          >
            <AssigneeToggleList
              allUsers={contexto.usuarios}
              selectedIds={responsaveis}
              toggleAction={async (id, marcado) => setResponsaveis((a) => (marcado ? [...a, id] : a.filter((x) => x !== id)))}
            />
          </Dropdown>

          <Dropdown
            width={240}
            trigger={({ open, toggle }) => (
              <button type="button" onClick={toggle} aria-expanded={open} className={classeDoChip(!!vencimento)}>
                <Calendar size={13} aria-hidden /> {vencimento ? dataCurta(vencimento) : "Vencimento"}
              </button>
            )}
          >
            <CampoData value={vencimento} onChange={setVencimento} aria-label="Vencimento" />
          </Dropdown>

          <Dropdown
            width={180}
            trigger={({ open, toggle }) => (
              <button type="button" onClick={toggle} aria-expanded={open} className={classeDoChip(prioridade > 0)}>
                {/* A bandeira do nível pelo `ui/Prioridade` (05/12/2026, MEL-1067); sem
                    prioridade, a bandeira neutra dos outros chips. */}
                {nivelDaPrioridade ? <BandeiraDaPrioridade nivel={nivelDaPrioridade} /> : <Flag size={13} aria-hidden />}
                {prioridade > 0 ? ROTULO_DA_PRIORIDADE[prioridade] : "Prioridade"}
              </button>
            )}
          >
            {({ close }) =>
              OPCOES_DE_PRIORIDADE.map((p) => (
                <DropdownItem key={p} onClick={() => { setPrioridade(p); close(); }}>
                  <Prioridade nivel={nivelDaTarefa(p)} />
                </DropdownItem>
              ))
            }
          </Dropdown>

          {contexto.etiquetas.length > 0 && (
            <Dropdown
              width={260}
              trigger={({ open, toggle }) => (
                <button type="button" onClick={toggle} aria-expanded={open} className={classeDoChip(etiquetas.length > 0)}>
                  <TagIcon size={13} aria-hidden />
                  {etiquetasEscolhidas.length > 0 ? (
                    <span className="flex flex-wrap gap-1">
                      {etiquetasEscolhidas.map((t) => (
                        <EtiquetaColorida key={t.id} cor={t.color}>{t.name}</EtiquetaColorida>
                      ))}
                    </span>
                  ) : (
                    "Etiquetas"
                  )}
                </button>
              )}
            >
              <TagToggleList
                allTags={contexto.etiquetas}
                selectedIds={etiquetas}
                toggleAction={async (id, marcado) => setEtiquetas((a) => (marcado ? [...a, id] : a.filter((x) => x !== id)))}
              />
            </Dropdown>
          )}
        </div>

        {/* Campos: o que nem toda tarefa usa. Rótulo à esquerda, como os campos
            do cartão (`TaskFieldsPanel`); os controles são os compactos, de
            13px como o rótulo (02/12/2026, melhoria-977) — eram de 14px ao
            lado de um rótulo de 13px, e o rótulo passou a apontar para eles. */}
        <div>
          <p className="c41-rotulo mb-1">Campos</p>
          <div className="flex flex-col">
            <div className="flex min-h-9 items-center gap-3 py-1">
              <label htmlFor={`${uid}-entidade`} className="w-32 flex-shrink-0 text-fs-3 text-fg-muted">{rotuloDaEntidade}</label>
              <div className="min-w-0 flex-1 sm:max-w-[320px]">
                <EscolhaComBusca
                  id={`${uid}-entidade`}
                  compact
                  name="entidadeId"
                  opcoes={[]}
                  buscar={(termo, incluir) => acoes.buscarEntidades(contexto.entityType, termo, incluir)}
                  onChange={(v) => setEntidadeId(v)}
                  avatar
                  vazioLabel="Nenhuma"
                  placeholder={contexto.entityType === "COMPANY" ? "Digite o nome ou o CNPJ…" : "Digite o nome…"}
                  lembrarRecentes={contexto.entityType === "COMPANY" ? "empresas" : undefined}
                />
              </div>
            </div>
            <div className="flex min-h-9 items-center gap-3 py-1">
              <span className="w-32 flex-shrink-0 text-fs-3 text-fg-muted">Capa</span>
              <SeletorDeCapa
                valor={capa}
                onEscolher={async (cor) => setCapa(cor)}
                rotulo="Capa"
                textoSemCor="Sem capa"
                aria-label="Capa do cartão no Kanban"
              />
            </div>
            <div className="flex min-h-9 items-center gap-3 py-1">
              <label htmlFor={`${uid}-estimativa`} className="w-32 flex-shrink-0 text-fs-3 text-fg-muted">Estimativa</label>
              <div className="flex items-center gap-2">
                <Input
                  id={`${uid}-estimativa`}
                  compact
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={estimativa}
                  onChange={(e) => setEstimativa(e.target.value)}
                  aria-label="Estimativa em minutos"
                  placeholder="Vazio"
                  className="w-28"
                />
                <span className="text-fs-2 text-fg-muted">min</span>
              </div>
            </div>
          </div>
        </div>

        {arquivos.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Anexos que sobem com a tarefa">
            {arquivos.map((a, i) => (
              <li key={`${a.name}-${i}`} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-2.5 text-fs-2 text-fg-secondary">
                <Paperclip size={12} aria-hidden /> <span className="max-w-[12rem] truncate">{a.name}</span>
                <button type="button" aria-label={`Tirar ${a.name}`} onClick={() => setArquivos((l) => l.filter((_, j) => j !== i))} className="text-fg-muted hover:text-fg">
                  <X size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {erro && <Aviso tom="perigo">{erro}</Aviso>}
      </div>

      {/* O rodapé: Modelos à esquerda; anexo e "Criar tarefa ▾" à direita. */}
      <div className="-mx-5 -mb-5 mt-5 flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
        <Dropdown
          width={280}
          trigger={({ open, toggle }) => (
            <Button type="button" variant="ghost" size="sm" onClick={toggle} aria-expanded={open}>
              <LayoutTemplate size={14} aria-hidden /> Modelos <ChevronDown size={12} aria-hidden />
            </Button>
          )}
        >
          {({ close }) => (
            <div className="flex flex-col gap-1">
              {modelos.length === 0 ? (
                <p className="px-2 py-1.5 text-fs-2 text-fg-muted">O setor ainda não tem modelos. Preencha a tarefa e salve abaixo.</p>
              ) : (
                modelos.map((m) => (
                  <div key={m.id} className="flex items-center gap-1">
                    <DropdownItem onClick={() => { aplicarModelo(m.dados); close(); }}>{m.nome}</DropdownItem>
                    {m.podeExcluir && (
                      <IconButton size="sm" aria-label={`Excluir o modelo ${m.nome}`} disabled={mexendoNoModelo} onClick={() => excluirModelo(m)}>
                        <Trash2 size={13} />
                      </IconButton>
                    )}
                  </div>
                ))
              )}
              <div className="mt-1 border-t border-border pt-2">
                <p className="c41-rotulo px-1 pb-1">Salvar como modelo</p>
                <div className="flex items-center gap-1.5">
                  <Input
                    value={nomeDoModelo}
                    onChange={(e) => setNomeDoModelo(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        salvarModelo(close);
                      }
                    }}
                    placeholder="Nome do modelo"
                    aria-label="Nome do modelo"
                    maxLength={80}
                  />
                  <Button type="button" variant="secondary" size="md" disabled={mexendoNoModelo || !nomeDoModelo.trim()} onClick={() => salvarModelo(close)}>
                    Salvar
                  </Button>
                </div>
                <p className="px-1 pt-1 text-fs-1 text-fg-muted">Vale para todos os quadros do setor; datas e empresa não entram.</p>
              </div>
            </div>
          )}
        </Dropdown>

        <div className="ml-auto flex items-center gap-2">
          <input
            ref={arquivoRef}
            type="file"
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const novos = Array.from(e.target.files ?? []);
              setArquivos((l) => [...l, ...novos]);
              e.target.value = "";
            }}
          />
          <IconButton aria-label="Anexar arquivo" onClick={() => arquivoRef.current?.click()}>
            <Paperclip size={16} />
          </IconButton>
          <div className="inline-flex">
            <Button type="button" variant="primary" size="sm" className="rounded-r-none" disabled={criando || reuniaoBloqueada} onClick={() => criar("fechar")}>
              {criando ? "Criando…" : "Criar tarefa"}
            </Button>
            <Dropdown
              align="right"
              width={200}
              trigger={({ open, toggle }) => (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  className="rounded-l-none border-l border-white/30 px-2"
                  onClick={toggle}
                  aria-expanded={open}
                  aria-label="Mais jeitos de criar"
                  disabled={criando || reuniaoBloqueada}
                >
                  <ChevronDown size={14} aria-hidden />
                </Button>
              )}
            >
              {({ close }) => (
                <>
                  <DropdownItem onClick={() => { close(); criar("abrir"); }}>Criar e abrir</DropdownItem>
                  <DropdownItem onClick={() => { close(); criar("outra"); }}>Criar e fazer outra</DropdownItem>
                </>
              )}
            </Dropdown>
          </div>
        </div>
      </div>
    </Modal>
  );
}
