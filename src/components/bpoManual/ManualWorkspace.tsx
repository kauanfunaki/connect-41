"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Card } from "@/components/ui/Card";
import { ChevronDown, ChevronRight, Expand, FileText, Folder, ImagePlus, Plus, Share2, Trash2, X } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { RichTextEditor } from "@/components/ui/RichTextEditor";
import { EmptyState } from "@/components/ui/EmptyState";
import { Popover } from "@/components/ui/Popover";
import { useConfirm } from "@/components/ui/useConfirm";
import { formatInstantDate } from "@/lib/format";
import type { ManualPageState } from "@/app/(app)/apoio/manuais/actions";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { CabecalhoDoApoio } from "@/components/apoio/CabecalhoDoApoio";
import { CompartilharComSetores, SeloDoCompartilhamento } from "@/components/apoio/CompartilharComSetores";
import type { OpcaoDeSetor } from "@/components/ui/SeletorDeSetores";
import { apresentarManual } from "@/lib/apresentacao";

export type ManualPageData = {
  id: string;
  title: string;
  content: string | null;
  coverImageUrl: string | null;
  /** Emoji opcional, como o da pasta (02/12/2026, melhoria-951). */
  icon: string | null;
  createdByName: string;
  updatedAt: string; // ISO
};
export type ManualDocumentData = {
  id: string;
  title: string;
  icon: string | null;
  /** O setor dono, quando o manual veio de outro (16/12/2026, FUN-1369): só leitura aqui. */
  deSetor: string | null;
  /** Os outros setores que também leem, na tela do dono. */
  compartilhadoCom: string[];
  pages: ManualPageData[];
};

type Props = {
  canAct: boolean;
  canDelete: boolean;
  /** Compartilhar os manuais do setor com outros (16/12/2026, FUN-1369). */
  podeCompartilhar: boolean;
  outrosSetores: OpcaoDeSetor[];
  rotulosDosSetores: Record<string, string>;
  /** O setor que opera o módulo neste escritório — nem sempre o BPO (05/10/2026). */
  setorRotulo: string;
  documents: ManualDocumentData[];
  renameDocumentAction: (documentId: string, title: string) => Promise<void>;
  deleteDocumentAction: (documentId: string) => Promise<void>;
  updateDocumentIconAction: (documentId: string, icon: string | null) => Promise<void>;
  createPageAction: (documentId: string, title: string) => Promise<{ error: string } | { id: string }>;
  updatePageAction: (pageId: string, prev: ManualPageState, form: FormData) => Promise<ManualPageState>;
  deletePageAction: (pageId: string) => Promise<void>;
  updatePageIconAction: (pageId: string, icon: string | null) => Promise<void>;
  /** O que vai no pé da coluna de pastas — o "+ Nova pasta". */
  rodapeDaArvore?: React.ReactNode;
  /**
   * A fileira de abas do Apoio e se ela traz o seletor de setor (02/12/2026,
   * melhoria-949). O cabeçalho mora aqui, e não na página: o "Nova página"
   * dele abre o campo do título na árvore.
   */
  fileira: React.ReactNode;
  comSeletor: boolean;
  /**
   * A página do `?pagina=` do endereço (03/12/2026, funcionalidade-1016): o
   * link de uma página abre direto nela. Sem ela (ou de outro setor), a
   * primeira página, como antes.
   */
  paginaInicial?: string | null;
  /** O `?setor=` da tela, quando ela o usa: vai junto no Modo Apresentação. */
  setorNoEndereco?: string | null;
};

// Paleta curta de ícones comuns pra manual/procedimento — não é um picker de
// emoji completo (sem lib nova), só o suficiente pra dar identidade visual
// rápida aos documentos na árvore, no espírito do ícone de página do Notion.
const ICON_CHOICES = [
  "📘", "📗", "📙", "📕", "📓", "📒", "🗂️", "🗃️", "📁", "🧾",
  "🧭", "🛠️", "⚙️", "💼", "📊", "✅", "🔔", "📌", "🚀", "🧩",
  "🔒", "👥", "💡", "📞", "🧮", "🖥️", "📅", "🎯", "📬", "💰",
];

// O conteúdo do seletor de ícone. O painel é o `Popover` do app desde
// 08/10/2026 — era um popover feito à mão (`fixed inset-0` para o clique fora
// e `absolute` com `shadow-lg` do Tailwind, fora da escala de sombras), sem Esc.
// Exportado (10/11/2026): as pastas do Repositório de fluxos usam o mesmo seletor.
export function IconPicker({ value, onChange, onClose }: { value: string | null; onChange: (icon: string | null) => void; onClose: () => void }) {
  return (
    <>
      <div className="grid grid-cols-6 gap-0.5">
        {ICON_CHOICES.map((icon) => (
          <IconButton
            key={icon}
            onClick={() => { onChange(icon); onClose(); }}
            aria-label={`Usar o ícone ${icon}`}
            aria-pressed={value === icon}
            className={`text-fs-6 leading-none ${value === icon ? "bg-brand-subtle" : ""}`}
          >
            {icon}
          </IconButton>
        ))}
      </div>
      {value && (
        <Button
          variant="ghost"
          size="xs"
          onClick={() => { onChange(null); onClose(); }}
          className="mt-1.5 w-full justify-start px-1.5 hover:text-danger!"
        >
          <X size={12} /> Remover ícone
        </Button>
      )}
    </>
  );
}

// Tipografia do conteúdo — a MESMA em leitura e em escrita. Antes existiam
// duas: a de leitura aqui e a do campo de formulário dentro do RichTextEditor,
// então entrar em edição reposicionava todo o texto na tela.
//
// Na escala desde 08/10/2026: o título da página (32px) era maior que o da
// tela, "Repositório de manuais" (30px), e invertia a hierarquia. Agora o
// título da página é `--fs-title` (22), e o conteúdo desce a partir dele: h1
// em 18, h2 em 16, h3 em 15 com peso — o corpo segue em 15 (`--fs-body`).
// Exportada (10/11/2026): a metodologia do Repositório de fluxos lê igual.
export const READING_CLASS =
  "text-body text-fg leading-[1.75] " +
  "[&_p]:my-3 [&_p:first-child]:mt-0 " +
  // h1 e pre não têm botão na toolbar, mas a allowlist do sanitizador aceita
  // (src/lib/clientDocuments.ts) — colar de fora traz os dois.
  "[&_h1]:text-section [&_h1]:font-semibold [&_h1]:mt-8 [&_h1]:mb-2 [&_h1]:tracking-[-0.01em] " +
  "[&_h2]:text-fs-6 [&_h2]:font-semibold [&_h2]:mt-7 [&_h2]:mb-2 [&_h2]:tracking-[-0.01em] " +
  "[&_h3]:text-body [&_h3]:font-semibold [&_h3]:mt-5 [&_h3]:mb-1.5 " +
  "[&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-3 [&_li]:my-1 " +
  "[&_a]:text-brand [&_a]:underline " +
  "[&_strong]:font-semibold [&_u]:underline [&_s]:line-through " +
  "[&_blockquote]:border-l-2 [&_blockquote]:border-border-strong [&_blockquote]:pl-4 [&_blockquote]:text-fg-secondary " +
  "[&_code]:bg-surface-hover [&_code]:rounded [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-ui " +
  "[&_pre]:bg-surface-hover [&_pre]:rounded-lg [&_pre]:p-3 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:text-ui";

// Largura de leitura confortável, no espírito do Notion — texto corrido em
// 1440px de tela vira uma linha longa demais pra acompanhar.
const CANVAS_CLASS = "mx-auto w-full max-w-[720px] px-6 py-10";

// Separação visual entre blocos: cada filho de nível 1 do documento ganha uma
// faixa própria que acende no hover. Antes os blocos eram indistinguíveis —
// parágrafos coladas num texto corrido, sem nada indicando onde um termina e o
// outro começa, o que também tornava o puxador de arrastar difícil de
// entender (ele aparecia sem que se enxergasse a unidade que ia se mover).
const BLOCK_SEPARATION_CLASS =
  "[&>*]:relative [&>*]:rounded-md [&>*]:px-2 [&>*]:-mx-2 [&>*]:transition-colors [&>*:hover]:bg-surface-hover/50";

// Quanto tempo sem digitar antes de gravar. Curto o bastante pra ninguém
// perder trabalho ao fechar a aba, longo o bastante pra não gravar por letra.
const AUTOSAVE_DELAY_MS = 1200;

type SaveStatus = "idle" | "saving" | "saved" | "error";

function SaveIndicator({ status, error }: { status: SaveStatus; error: string | null }) {
  if (status === "idle") return null;
  if (status === "error") {
    return <span className="text-fs-2 text-danger">{error ?? "Erro ao salvar"}</span>;
  }
  return (
    <span className="text-fs-2 text-fg-muted">
      {status === "saving" ? "Salvando…" : "Salvo"}
    </span>
  );
}

// Controles da capa. Ficam disponíveis SEMPRE (não atrás de um modo de
// edição): a capa grava sozinha na hora em que o arquivo é escolhido, então
// exigir "entrar em edição" e depois "descer a tela e salvar o documento" era
// um caminho inventado — nenhuma dessas duas etapas tinha efeito sobre ela.
function CoverControls({
  pageId, coverUrl, onChange, canAct, canDelete,
}: {
  pageId: string;
  coverUrl: string | null;
  onChange: (url: string | null) => void;
  canAct: boolean;
  /** Remover a capa é só do administrador (13/10/2026); trocar segue com quem escreve. */
  canDelete: boolean;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPending(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("cover", file);
      const res = await fetch(`/api/bpo-manual/pages/${pageId}/cover`, { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Erro ao enviar capa.");
      else onChange(data.coverImageUrl);
    } catch {
      setError("Erro ao enviar capa.");
    } finally {
      setPending(false);
    }
  }

  async function handleRemove() {
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/bpo-manual/pages/${pageId}/cover`, { method: "DELETE" });
      if (res.ok) onChange(null);
      else setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Erro ao remover a capa.");
    } catch {
      setError("Erro ao remover a capa.");
    } finally {
      setPending(false);
    }
  }

  if (!canAct) {
    return coverUrl ? (
      // eslint-disable-next-line @next/next/no-img-element -- imagem servida por rota própria (src/app/api/bpo-manual), não candidata a otimização do next/image
      <img src={coverUrl} alt="" className="w-full h-48 object-cover" />
    ) : null;
  }

  return (
    <>
      <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFile} />

      {coverUrl ? (
        <div className="relative group">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagem servida por rota própria (src/app/api/bpo-manual) */}
          <img src={coverUrl} alt="" className="w-full h-48 object-cover" />
          <div className="absolute top-3 right-3 flex gap-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            <Button
              variant="secondary"
              size="xs"
              className="bg-surface/90"
              onClick={() => fileInputRef.current?.click()}
              disabled={pending}
            >
              Trocar capa
            </Button>
            {canDelete && (
              <Button
                variant="secondary"
                size="xs"
                className="bg-surface/90 hover:text-danger"
                onClick={handleRemove}
                disabled={pending}
              >
                Remover
              </Button>
            )}
          </div>
        </div>
      ) : null}

      {error && <p className="text-helper text-danger px-6 pt-2">{error}</p>}

      {!coverUrl && (
        <div className={`${CANVAS_CLASS} !py-0 !pt-6`}>
          {/* Era texto solto (30/09): botão fantasma, discreto em cima da folha,
              com o texto alinhado ao título da página. */}
          <Button variant="ghost" size="xs" className="-ml-2.5" onClick={() => fileInputRef.current?.click()} loading={pending} loadingLabel="Enviando…">
            <ImagePlus size={12} /> Adicionar capa
          </Button>
        </div>
      )}
    </>
  );
}

// A página é uma folha só: título e conteúdo no fluxo, sem caixa de formulário
// à vista e sem modo de edição separado. Quem pode escrever, escreve clicando
// direto no texto — igual ao título, que já funcionava assim.
//
// O modo "Editar" anterior misturava duas coisas que não têm nada a ver: a
// capa (que grava sozinha, na hora) e o texto (que exigia rolar até o rodapé
// pra achar "Salvar"). Aqui a capa tem controles próprios e o texto grava
// sozinho, com o estado da gravação visível no topo.
function PageCanvas({
  page, canAct, canDelete, updatePageAction, apresentarHref,
}: {
  page: ManualPageData;
  canAct: boolean;
  canDelete: boolean;
  updatePageAction: Props["updatePageAction"];
  /** O Modo Apresentação a partir desta página (03/12/2026, funcionalidade-1016). */
  apresentarHref: string;
}) {
  const [coverUrl, setCoverUrl] = useState(page.coverImageUrl);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  // O que está pendente de gravação. Ref, não state: é lido dentro do timer e
  // não deve provocar render a cada tecla.
  const draftRef = useRef({ title: page.title, content: page.content ?? "" });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Existe alteração ainda não gravada? Sem esta trava, qualquer caminho que
  // chame save() regrava o mesmo conteúdo — inclusive a saída da página.
  const dirtyRef = useRef(false);

  const save = useCallback(async () => {
    if (!dirtyRef.current) return;
    const { title, content } = draftRef.current;
    if (!title.trim()) {
      setStatus("error");
      setError("Título é obrigatório");
      return;
    }
    // Baixa a bandeira ANTES de enviar: uma tecla digitada durante o await
    // levanta de novo e garante uma segunda gravação, em vez de ser engolida
    // por este ciclo.
    dirtyRef.current = false;
    setStatus("saving");
    setError(null);
    const form = new FormData();
    form.append("title", title);
    form.append("content", content);
    const res = await updatePageAction(page.id, null, form);
    if (res?.error) {
      dirtyRef.current = true;
      setStatus("error");
      setError(res.error);
    } else {
      setStatus("saved");
    }
  }, [page.id, updatePageAction]);

  // `save` troca de identidade sempre que a Server Action chega nova do
  // servidor — e ela chega nova a cada `revalidatePath`, ou seja, a cada
  // gravação. Guardar a função numa ref é o que permite o efeito de saída
  // depender de [] e rodar só na desmontagem de verdade. Com [save] nas
  // dependências, a limpeza disparava a cada re-render e virava um laço:
  // grava → revalida → re-renderiza → limpeza grava de novo, para sempre.
  // Era isso que fazia a etiqueta piscar entre "Salvando…" e "Salvo".
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  const scheduleSave = useCallback(() => {
    dirtyRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      // Zerar aqui importa: o guarda da saída testa `timerRef.current`, e sem
      // isso ele ficava não-nulo pra sempre depois da primeira tecla.
      timerRef.current = null;
      void saveRef.current();
    }, AUTOSAVE_DELAY_MS);
  }, []);

  // Grava o que estiver pendente ao sair da página (trocar de página no menu
  // desmonta este componente, porque a chave é o id). Sem isso, escrever e
  // clicar noutra página em menos de AUTOSAVE_DELAY_MS perderia o texto.
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      void saveRef.current();
    };
  }, []);

  return (
    <div className="h-full overflow-y-auto scroll-y relative">
      {canAct && (
        <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
          <SaveIndicator status={status} error={error} />
        </div>
      )}

      <CoverControls pageId={page.id} coverUrl={coverUrl} onChange={setCoverUrl} canAct={canAct} canDelete={canDelete} />

      <article className={CANVAS_CLASS}>
        {canAct ? (
          // eslint-disable-next-line no-restricted-syntax -- título da página, não campo de formulário: precisa ter exatamente a mesma caixa do título de leitura. O Input do DS tem altura, borda e fundo fixos.
          <input
            defaultValue={page.title}
            placeholder="Título da página"
            aria-label="Título da página"
            onChange={(e) => {
              draftRef.current.title = e.target.value;
              scheduleSave();
            }}
            className="w-full bg-transparent border-0 outline-none text-title font-semibold text-fg tracking-[-0.02em] leading-tight placeholder:text-fg-muted"
          />
        ) : (
          // <h2>, não <h1>: o <h1> da tela é o "Repositório de manuais" do
          // cabeçalho — um título por tela (P04, 15/10/2026). Mesmo desenho.
          <h2 className="text-title font-semibold text-fg tracking-[-0.02em] leading-tight">{page.title}</h2>
        )}

        {/* "Expandir" (era "Apresentar" até 04/12/2026, MEL-1072) na linha de quem criou, e não no canto: lá ficam a gravação e a capa. */}
        <div className="mt-2 mb-8 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p className="text-fs-2 text-fg-muted">
            Criado por {page.createdByName} · atualizado em{" "}
            {formatInstantDate(new Date(page.updatedAt), { day: "2-digit", month: "short", year: "numeric" })}
          </p>
          <Button variant="secondary" size="sm" href={apresentarHref} className="max-md:h-11">
            <Expand size={14} aria-hidden /> Expandir
          </Button>
        </div>

        {canAct ? (
          <RichTextEditor
            chrome="bare"
            blockDragHandle
            defaultValue={page.content ?? ""}
            contentClass={`${READING_CLASS} ${BLOCK_SEPARATION_CLASS} min-h-[240px]`}
            onChange={(html) => {
              draftRef.current.content = html;
              scheduleSave();
            }}
          />
        ) : page.content ? (
          <div className={READING_CLASS} dangerouslySetInnerHTML={{ __html: page.content }} />
        ) : (
          <p className="text-body text-fg-muted italic">Esta página ainda não tem conteúdo.</p>
        )}
      </article>
    </div>
  );
}

// Biblioteca em dois níveis (Documento > Página) — cada documento é uma
// coleção própria de páginas (ex.: "Onboarding", "Processo de Cobrança"),
// diferente do modelo anterior de uma lista única de páginas onde só dava
// pra adicionar mais conteúdo, nunca começar um segundo documento.
export function ManualWorkspace({
  canAct, canDelete, podeCompartilhar, outrosSetores, rotulosDosSetores, setorRotulo, documents, renameDocumentAction, deleteDocumentAction, updateDocumentIconAction,
  createPageAction, updatePageAction, deletePageAction, updatePageIconAction, rodapeDaArvore, fileira, comSeletor,
  paginaInicial = null, setorNoEndereco = null,
}: Props) {
  const firstDoc = documents[0];
  // A página do endereço, se é deste setor; senão a primeira, e a pasta dela aberta.
  const docInicial = documents.find((d) => d.pages.some((p) => p.id === paginaInicial)) ?? null;
  const [activePageId, setActivePageId] = useState<string | null>(docInicial ? paginaInicial : firstDoc?.pages[0]?.id ?? null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set([docInicial ?? firstDoc].filter((d): d is ManualDocumentData => !!d).map((d) => d.id)));
  const [creatingPageFor, setCreatingPageFor] = useState<string | null>(null);
  const [newPageTitle, setNewPageTitle] = useState("");
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  // Busca na árvore, a mesma dos Fluxos (02/12/2026, melhoria-942).
  const [busca, setBusca] = useState("");
  const [compartilhandoId, setCompartilhandoId] = useState<string | null>(null);
  const daqui = documents.filter((d) => !d.deSetor);
  const compartilhando = daqui.find((d) => d.id === compartilhandoId) ?? null;
  const [, startTransition] = useTransition();
  const { dialog, requestConfirm } = useConfirm();

  // O documento criado pelo "+ Novo documento" do cabeçalho chega aberto na
  // árvore, pronto para a primeira página (P19, 15/10/2026).
  const [docsConhecidos, setDocsConhecidos] = useState(() => new Set(documents.map((d) => d.id)));
  const docsNovos = documents.filter((d) => !docsConhecidos.has(d.id));
  if (docsNovos.length > 0) {
    setDocsConhecidos(new Set(documents.map((d) => d.id)));
    setExpanded((prev) => new Set([...prev, ...docsNovos.map((d) => d.id)]));
  }

  function submitDocumentIcon(docId: string, icon: string | null) {
    startTransition(() => updateDocumentIconAction(docId, icon));
  }

  function submitPageIcon(pageId: string, icon: string | null) {
    startTransition(() => updatePageIconAction(pageId, icon));
  }

  // Com busca, ficam as pastas cujo nome bate (com todas as páginas) e as
  // páginas que batem, dentro da pasta delas — abertas.
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const bate = (texto: string) => texto.toLocaleLowerCase("pt-BR").includes(termo);
  const arvore = termo
    ? documents
        .map((d) => (bate(d.title) ? d : { ...d, pages: d.pages.filter((p) => bate(p.title)) }))
        .filter((d) => d.pages.length > 0 || bate(d.title))
    : documents;

  const activeDoc = documents.find((d) => d.pages.some((p) => p.id === activePageId));
  const activePage = activeDoc?.pages.find((p) => p.id === activePageId) ?? null;

  // O endereço acompanha a página aberta (`?pagina=`, 03/12/2026): copiar o
  // link leva direto a ela.
  function selectPage(pageId: string | null) {
    setActivePageId(pageId);
    const url = new URL(window.location.href);
    if (pageId) url.searchParams.set("pagina", pageId);
    else url.searchParams.delete("pagina");
    window.history.replaceState(window.history.state, "", url);
  }

  function toggleExpanded(docId: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(docId)) next.delete(docId);
      else next.add(docId);
      return next;
    });
  }

  // Fechar e criar são passos separados de propósito: o campo some SEMPRE que
  // perde o foco (ou no Esc), tendo texto ou não. Antes o submit saía cedo
  // quando o título estava vazio e nunca chegava a fechar — clicar fora
  // deixava o input aberto pra sempre, sem jeito óbvio de cancelar.
  function closeCreatePage() {
    setNewPageTitle("");
    setCreatingPageFor(null);
  }

  function submitCreatePage(documentId: string) {
    const title = newPageTitle.trim();
    closeCreatePage();
    if (!title) return;
    startTransition(async () => {
      const res = await createPageAction(documentId, title);
      if ("id" in res) selectPage(res.id);
    });
  }

  function submitRenameDocument(docId: string) {
    const title = renameValue.trim();
    setRenamingDocId(null);
    if (!title) return;
    startTransition(() => renameDocumentAction(docId, title));
  }

  function handleDeleteDocument(doc: ManualDocumentData) {
    requestConfirm(
      {
        title: `Excluir o documento "${doc.title}"?`,
        description: doc.pages.length > 0 ? `Isso remove ${doc.pages.length} página(s) junto. Esta ação não pode ser desfeita.` : "Esta ação não pode ser desfeita.",
        destructive: true,
        confirmLabel: "Excluir",
      },
      async () => {
        await deleteDocumentAction(doc.id);
        if (doc.pages.some((p) => p.id === activePageId)) selectPage(null);
      }
    );
  }

  function handleDeletePage(page: ManualPageData) {
    requestConfirm({ title: `Excluir "${page.title}"?`, description: "Esta ação não pode ser desfeita.", destructive: true, confirmLabel: "Excluir" }, async () => {
      await deletePageAction(page.id);
      if (activePageId === page.id) selectPage(null);
    });
  }

  // "Nova página" no cabeçalho (02/12/2026, melhoria-949): o "Novo …" muda
  // com a aba do Apoio. A página entra na pasta da página aberta — ou na
  // primeira, sem página aberta —, pelo mesmo campo do título na árvore.
  function novaPagina() {
    const pasta = activeDoc && !activeDoc.deSetor ? activeDoc : daqui[0];
    if (!pasta) return;
    setBusca("");
    setExpanded((prev) => new Set([...prev, pasta.id]));
    setCreatingPageFor(pasta.id);
    setNewPageTitle("");
  }

  const cabecalho = (
    <div className="flex-shrink-0">
      <CabecalhoDoApoio
        setorRotulo={setorRotulo}
        comSeletor={comSeletor}
        fileira={fileira}
        acao={
          canAct && daqui.length > 0 ? (
            <Button type="button" onClick={novaPagina}>
              <Plus size={14} /> Nova página
            </Button>
          ) : undefined
        }
      />
    </div>
  );

  if (documents.length === 0 && !canAct) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        {cabecalho}
        <Card>
          <EmptyState icon={<FileText />} title="Nenhum documento ainda" description={`Peça à coordenação do setor ${setorRotulo} para criar o primeiro documento do manual.`} />
        </Card>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {cabecalho}
      {/* flex-1 min-h-0: a área de trabalho fica com exatamente o que sobra do cabeçalho. */}
      <div className="flex-1 min-h-0">
        {/* h-full (não uma altura em vh): o pai já reserva exatamente o espaço que
            sobra da viewport, então o card nunca empurra a página e a única rolagem
            é a interna — árvore de documentos à esquerda, canvas à direita.
            overflow-hidden pro canto arredondado recortar essas áreas de rolagem.
            No celular a árvore vai em cima, com teto de altura, e a folha embaixo:
            lado a lado, os 288px da árvore deixavam uns 50px para o texto. */}
        <div className="bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] overflow-hidden flex flex-col md:flex-row h-full min-h-0">
          <div className="w-full md:w-72 max-h-[45%] md:max-h-none flex-shrink-0 flex flex-col border-b md:border-b-0 md:border-r border-border p-3">
            {documents.length > 0 && (
              <CampoDeBusca
                compact
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar manual"
                aria-label="Buscar pasta ou página pelo nome"
                className="mb-2 flex-shrink-0"
              />
            )}
            <div className="flex-1 min-h-0 overflow-y-auto space-y-0.5">
              {arvore.map((doc) => {
                const isExpanded = termo ? true : expanded.has(doc.id);
                const edita = canAct && !doc.deSetor;
                const exclui = canDelete && !doc.deSetor;
                return (
                  <div key={doc.id}>
                    <div className="group flex items-center gap-1">
                      <Button
                        variant="linkMuted"
                        className="flex-shrink-0 p-0.5"
                        onClick={() => toggleExpanded(doc.id)}
                        aria-label={isExpanded ? "Recolher" : "Expandir"}
                      >
                        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </Button>
                      {/* Alvo de 28px (08/10/2026): o botão do ícone tinha 18. */}
                      <div className="relative flex-shrink-0">
                        {edita ? (
                          <Popover
                            width={240}
                            aria-label="Ícone do documento"
                            trigger={({ toggle }) => (
                              <IconButton
                                size="sm"
                                onClick={toggle}
                                className="text-label leading-none"
                                title="Escolher ícone"
                                aria-label="Escolher ícone do documento"
                              >
                                {doc.icon ?? <Folder size={14} className="text-fg-muted" />}
                              </IconButton>
                            )}
                          >
                            {({ close }) => (
                              <IconPicker value={doc.icon} onChange={(icon) => submitDocumentIcon(doc.id, icon)} onClose={close} />
                            )}
                          </Popover>
                        ) : doc.icon ? (
                          <span className="size-7 flex items-center justify-center text-label leading-none">{doc.icon}</span>
                        ) : (
                          <span className="size-7 flex items-center justify-center">
                            <Folder size={14} className="text-fg-muted" />
                          </span>
                        )}
                      </div>
                      {renamingDocId === doc.id ? (
                        <Input
                          autoFocus
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onBlur={() => submitRenameDocument(doc.id)}
                          onKeyDown={(e) => e.key === "Enter" && submitRenameDocument(doc.id)}
                          className="flex-1 min-w-0 !h-7 px-2 md:text-ui!"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (edita) {
                              setRenamingDocId(doc.id);
                              setRenameValue(doc.title);
                            } else {
                              toggleExpanded(doc.id);
                            }
                          }}
                          className="flex-1 min-w-0 text-left text-ui font-medium text-fg truncate py-1"
                          title={edita ? "Clique para renomear" : doc.title} aria-label={edita ? "Clique para renomear" : doc.title}
                        >
                          {doc.title}
                        </button>
                      )}
                      {/* Excluir aparece no hover, mas também no foco do teclado e sempre
                          abaixo de `md`, onde não há hover — e com alvo de 28px
                          (08/10/2026). Só no hover, teclado e toque não o achavam. */}
                      <SeloDoCompartilhamento de={doc.deSetor} com={doc.compartilhadoCom.map((s) => rotulosDosSetores[s] ?? s)} />
                      {podeCompartilhar && !doc.deSetor && (
                        <IconButton
                          size="sm"
                          onClick={() => setCompartilhandoId(doc.id)}
                          className="md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-[color,background-color,opacity]!"
                          title="Compartilhar com outros setores"
                          aria-label={`Compartilhar ${doc.title} com outros setores`}
                        >
                          <Share2 size={12} />
                        </IconButton>
                      )}
                      {exclui && (
                        <IconButton
                          size="sm"
                          onClick={() => handleDeleteDocument(doc)}
                          className="hover:text-danger! md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-[color,background-color,opacity]!"
                          aria-label="Excluir documento"
                        >
                          <Trash2 size={12} />
                        </IconButton>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="ml-6 space-y-0.5">
                        {doc.pages.map((p) => (
                          <div key={p.id} className="group flex items-center gap-1">
                            {/* O ícone da página, como o da pasta (02/12/2026, melhoria-951):
                                quem edita escolhe na mesma paleta; sem ícone, a folha. Fica
                                fora do botão da página — botão dentro de botão não vale. */}
                            <div className="relative flex-shrink-0">
                              {edita ? (
                                <Popover
                                  width={240}
                                  aria-label="Ícone da página"
                                  trigger={({ toggle }) => (
                                    <IconButton
                                      size="sm"
                                      onClick={toggle}
                                      className="text-fs-2 leading-none"
                                      title="Escolher ícone"
                                      aria-label={`Escolher ícone da página ${p.title}`}
                                    >
                                      {p.icon ?? <FileText size={12} />}
                                    </IconButton>
                                  )}
                                >
                                  {({ close }) => <IconPicker value={p.icon} onChange={(icon) => submitPageIcon(p.id, icon)} onClose={close} />}
                                </Popover>
                              ) : (
                                <span aria-hidden className="size-7 flex items-center justify-center text-fs-2 leading-none text-fg-muted">
                                  {p.icon ?? <FileText size={12} />}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => selectPage(p.id)}
                              aria-current={activePageId === p.id ? "page" : undefined}
                              className={`flex-1 min-w-0 flex items-center text-left px-2 py-1 rounded-md text-fs-2 transition-colors truncate ${
                                activePageId === p.id ? "bg-brand-subtle text-brand font-medium" : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
                              }`}
                            >
                              <span className="truncate">{p.title}</span>
                            </button>
                            {exclui && (
                              <IconButton
                                size="sm"
                                onClick={() => handleDeletePage(p)}
                                className="hover:text-danger! md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100 transition-[color,background-color,opacity]!"
                                aria-label="Excluir página"
                              >
                                <Trash2 size={12} />
                              </IconButton>
                            )}
                          </div>
                        ))}

                        {/* O campo do título nasce na pasta da página aberta, pelo "+ Página"
                            do pé da coluna ou pelo "Nova página" do cabeçalho (melhoria-951):
                            o "+ Página" deixou de ocupar uma linha em cada pasta. */}
                        {edita && !termo && creatingPageFor === doc.id && (
                            <Input
                              autoFocus
                              value={newPageTitle}
                              onChange={(e) => setNewPageTitle(e.target.value)}
                              onBlur={() => submitCreatePage(doc.id)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") submitCreatePage(doc.id);
                                if (e.key === "Escape") closeCreatePage();
                              }}
                              placeholder="Título da página…"
                              // A letra da lista no computador (02/12/2026, melhoria-942);
                              // no celular fica nos 16px do campo, que evitam o zoom do iPhone.
                              className="w-full !h-7 px-2 md:text-fs-2!"
                            />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {termo && arvore.length === 0 && <p className="px-2 py-1 text-fs-2 text-fg-muted">Nenhum manual com “{busca.trim()}”.</p>}
            </div>
            {/* "+ Pasta" e "+ Página" lado a lado no pé da coluna (02/12/2026,
                melhoria-951, escolha P2-B: C) — a pasta estava aqui desde o lote C
                de 03/11/2026. A página entra na pasta da página aberta. */}
            {(rodapeDaArvore || (canAct && daqui.length > 0)) && (
              <div className={`flex flex-shrink-0 gap-2 border-t border-border pt-2 mt-2 ${documents.length === 0 ? "max-md:mt-0 max-md:border-t-0 max-md:pt-0" : ""}`}>
                {rodapeDaArvore}
                {canAct && daqui.length > 0 && (
                  <Button variant="ghost" size="sm" className="flex-1 justify-center max-md:h-11" onClick={novaPagina}>
                    <Plus size={14} /> Página
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 min-h-0">
            {activePage ? (
              // A chave por id remonta o canvas ao trocar de página — é o que
              // dispara a gravação do rascunho pendente na limpeza do efeito.
              <PageCanvas
                key={activePage.id}
                page={activePage}
                canAct={canAct && !activeDoc?.deSetor}
                canDelete={canDelete && !activeDoc?.deSetor}
                updatePageAction={updatePageAction}
                apresentarHref={apresentarManual({ pagina: activePage.id, setor: setorNoEndereco })}
              />
            ) : (
              // O vazio do app, com ícone (08/10/2026): era texto solto no meio da folha.
              <div className="h-full flex items-center justify-center">
                <EmptyState
                  icon={<FileText />}
                  title={documents.length === 0 ? "Nenhum documento no manual ainda" : "Nenhuma página aberta"}
                  description={
                    documents.length === 0
                      ? canAct
                        ? "Use o botão “Pasta” para começar."
                        : undefined
                      : canAct
                          ? "Selecione uma página, ou crie uma pelo botão “Página”."
                          : "Selecione uma página na lista de pastas."
                  }
                />
              </div>
            )}
          </div>
          <CompartilharComSetores
            tipo="manual"
            alvo={compartilhando && { id: compartilhando.id, titulo: compartilhando.title, compartilhadoCom: compartilhando.compartilhadoCom }}
            setores={outrosSetores}
            aoFechar={() => setCompartilhandoId(null)}
          />
          {dialog}
        </div>
      </div>
    </div>
  );
}
