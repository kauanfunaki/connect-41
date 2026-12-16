"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Checkbox } from "@/components/ui/Checkbox";
import { Selo } from "@/components/ui/Selo";
import { uploadComProgresso } from "@/lib/uploadComProgresso";
import { aceitaArquivo, formatarBytes } from "@/lib/fileSize";
import { FileSpreadsheet, FileText, Paperclip, Presentation, Search, LinkIcon, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { MentionTextarea, type MentionUser } from "@/components/transferencias/MentionTextarea";
import { Input } from "@/components/ui/Input";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { CartaoDaPessoa } from "@/components/shared/CartaoDaPessoa";
import { renderRichText } from "@/lib/richText";
import type { PipelineState } from "@/app/(app)/kanban/actions";
import { useConfirm } from "@/components/ui/useConfirm";

export type FeedReply = {
  id: string;
  userId: string;
  userName: string;
  /** A foto de quem respondeu (04/12/2026, BUG-1047). */
  userPhotoUrl?: string | null;
  createdAtLabel: string;
  content: string | null;
  edited: boolean;
  /** O autor corrige o próprio comentário. */
  canEdit: boolean;
  /** Excluir comentário é só do administrador (13/10/2026). */
  canDelete: boolean;
};

export type FeedItem = {
  id: string;
  type: string;
  label: string;
  createdAtLabel: string;
  userId: string;
  userName: string;
  /** A foto de quem comentou ou mexeu (04/12/2026, BUG-1047). */
  userPhotoUrl?: string | null;
  content: string | null;
  importante: boolean;
  isComment: boolean;
  edited: boolean;
  canEdit: boolean;
  canDelete: boolean;
  replies: FeedReply[];
  /**
   * Marcado "Avisar a diretoria" (02/12/2026, funcionalidade-989): os nomes de
   * quem recebe; lista vazia = todos (16/12/2026, MEL-1370). Nulo: não marcado.
   */
  paraDiretoria?: string[] | null;
};

export type PessoaDaDiretoria = { id: string; name: string };

export type TaskMentionCandidate = { id: string; name: string; href: string };

type Props = {
  items: FeedItem[];
  canAct: boolean;
  mentionUsers: MentionUser[];
  pipelineItemId: string;
  taskCandidates: TaskMentionCandidate[];
  addNoteAction: (prev: PipelineState, form: FormData) => Promise<PipelineState>;
  editAction: (activityId: string, content: string) => Promise<void>;
  deleteAction: (activityId: string) => Promise<void>;
  /** Quem está em "Quem recebe" (Gestão › Para a diretoria). Sem a prop, o comentário não tem o "Avisar a diretoria". */
  diretoria?: PessoaDaDiretoria[];
  /** Classes da caixa — o detalhe da tarefa passa o `sticky` e o teto de altura. */
  className?: string;
};

/** "Ana", "Ana e Beto" ou "Ana, Beto e mais 2" no selo do comentário. */
function nomesEmFrase(nomes: string[]): string {
  if (nomes.length === 1) return nomes[0];
  if (nomes.length === 2) return `${nomes[0]} e ${nomes[1]}`;
  return `${nomes[0]}, ${nomes[1]} e mais ${nomes.length - 2}`;
}

function TaskMentionPicker({ candidates, onPick }: { candidates: TaskMentionCandidate[]; onPick: (c: TaskMentionCandidate) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const matches = query.trim() ? candidates.filter((c) => c.name.toLowerCase().includes(query.toLowerCase())).slice(0, 8) : candidates.slice(0, 8);

  return (
    <div className="relative">
      <IconButton
        type="button"
        size="sm"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((v) => !v)}
        title="Mencionar atividade"
        aria-label="Mencionar atividade"
      >
        <LinkIcon size={15} />
      </IconButton>
      {open && (
        <div className="absolute z-20 bottom-full left-0 mb-1 w-64 bg-surface-elevated border border-border-strong rounded-lg shadow-[var(--c41-shadow-lg)] p-2">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar atividade…"
            aria-label="Buscar atividade"
            autoFocus
            compact
            className="mb-1"
          />
          <div className="max-h-40 overflow-y-auto">
            {matches.map((c) => (
              <button
                key={c.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { onPick(c); setOpen(false); setQuery(""); }}
                className="w-full text-left px-2 py-1.5 rounded-md text-fs-2 text-fg-secondary hover:bg-surface-hover hover:text-fg transition-colors truncate"
              >
                {c.name}
              </button>
            ))}
            {matches.length === 0 && <p className="text-fs-1 text-fg-muted px-2 py-1.5">Nenhuma atividade encontrada</p>}
          </div>
        </div>
      )}
    </div>
  );
}

const IMAGE_EXT = ["jpg", "jpeg", "png", "webp", "gif"];

function fileExt(fileName: string): string {
  return fileName.split(".").pop()?.toLowerCase() ?? "";
}

function FileIcon({ fileName }: { fileName: string }) {
  const ext = fileExt(fileName);
  if (["xls", "xlsx", "csv"].includes(ext)) return <FileSpreadsheet size={16} />;
  if (["ppt", "pptx"].includes(ext)) return <Presentation size={16} />;
  return <FileText size={16} />;
}

type Attachment = { id: string; fileName: string; url: string };

function AttachmentChip({ attachment, onRemove }: { attachment: Attachment; onRemove: () => void }) {
  const isImage = IMAGE_EXT.includes(fileExt(attachment.fileName));
  return (
    <span className="inline-flex items-center gap-1.5 pl-1 pr-1.5 py-1 rounded-md border border-border bg-surface-hover text-fs-2 text-fg-secondary">
      {isImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={attachment.url} alt="" className="w-5 h-5 rounded object-cover flex-shrink-0" />
      ) : (
        <span className="text-fg-muted flex-shrink-0"><FileIcon fileName={attachment.fileName} /></span>
      )}
      <span className="truncate max-w-[140px]">{attachment.fileName}</span>
      <IconButton type="button" size="sm" onClick={onRemove} aria-label="Remover anexo" className="flex-shrink-0">
        <X size={12} />
      </IconButton>
    </span>
  );
}

function Composer({
  mentionUsers,
  taskCandidates,
  pipelineItemId,
  parentActivityId,
  placeholder,
  submitLabel,
  defaultValue = "",
  onSubmit,
  onCancel,
  diretoria,
}: {
  /** O "Avisar a diretoria" no comentário de cima da tarefa (funcionalidade-989, MEL-1370). */
  diretoria?: PessoaDaDiretoria[];
  mentionUsers: MentionUser[];
  taskCandidates: TaskMentionCandidate[];
  pipelineItemId: string;
  parentActivityId?: string;
  placeholder: string;
  submitLabel: string;
  defaultValue?: string;
  onSubmit: (form: FormData) => void;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState(defaultValue);
  const [avisarDiretoria, setAvisarDiretoria] = useState(false);
  // Começa com todos marcados (16/12/2026, MEL-1370): guarda quem saiu da escolha.
  const [semReceber, setSemReceber] = useState<ReadonlySet<string>>(new Set());
  const recebem = (diretoria ?? []).filter((p) => !semReceber.has(p.id));
  const faltaEscolher = avisarDiretoria && !!diretoria && diretoria.length > 0 && recebem.length === 0;
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [mentionedTasks, setMentionedTasks] = useState<TaskMentionCandidate[]>([]);
  const [isPending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadNome, setUploadNome] = useState<string | null>(null);
  const [uploadErro, setUploadErro] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function submit() {
    if (!value.trim() && attachments.length === 0 && mentionedTasks.length === 0) return;
    if (faltaEscolher) return;
    const attachmentText = attachments.map((a) => `[${a.fileName}](${a.url})`).join(" ");
    const mentionText = mentionedTasks.map((t) => `[${t.name}](${t.href})`).join(" ");
    const content = [value.trim(), attachmentText, mentionText].filter(Boolean).join(" ");
    const form = new FormData();
    form.set("content", content);
    if (parentActivityId) form.set("parentActivityId", parentActivityId);
    if (diretoria && avisarDiretoria) {
      form.set("avisarDiretoria", "1");
      form.set("escolheuDiretoria", "1");
      for (const p of recebem) form.append("diretoria", p.id);
    }
    startTransition(() => {
      onSubmit(form);
      setValue("");
      setAvisarDiretoria(false);
      setSemReceber(new Set());
      setAttachments([]);
      setMentionedTasks([]);
    });
  }

  // Anexo de comentário fica no botão de clipe, não vira dropzone: aqui o
  // arquivo é acessório do texto, e uma área de soltar grande roubaria a tela
  // do campo que importa. O que faltava era saber o que está acontecendo —
  // antes só havia um booleano, e arquivo grande parecia travado.
  async function enviarArquivo(file: File) {
    const problema = !aceitaArquivo(file.name, ANEXO_ACCEPT)
      ? "Formato não aceito."
      : file.size > ANEXO_MAX_MB * 1024 * 1024
        ? `${formatarBytes(file.size)}, acima do limite de ${ANEXO_MAX_MB} MB.`
        : null;
    if (problema) {
      setUploadErro(`${file.name}: ${problema}`);
      return;
    }

    setUploadErro(null);
    setUploading(true);
    setUploadNome(file.name);
    setUploadPct(0);

    const form = new FormData();
    form.set("file", file);
    form.set("entityType", "PIPELINE_ITEM");
    form.set("entityId", pipelineItemId);
    form.set("category", "OUTRO");

    const r = await uploadComProgresso("/api/documents", form, setUploadPct);

    if (r.ok) {
      const body = r.body as { id: string; fileName: string };
      setAttachments((prev) => [
        ...prev,
        { id: body.id, fileName: body.fileName, url: `/api/documents/${body.id}` },
      ]);
    } else {
      setUploadErro(r.erro);
    }
    setUploading(false);
    setUploadNome(null);
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) await enviarArquivo(file);
  }

  return (
    <div className="space-y-2">
      <MentionTextarea
        id={`composer-${parentActivityId ?? "root"}`}
        name="content"
        rows={2}
        placeholder={placeholder}
        value={value}
        onChange={setValue}
        users={mentionUsers}
      />
      {(attachments.length > 0 || mentionedTasks.length > 0) && (
        <div className="flex flex-wrap gap-1.5">
          {attachments.map((a) => (
            <AttachmentChip key={a.id} attachment={a} onRemove={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))} />
          ))}
          {mentionedTasks.map((t) => (
            <span key={t.id} className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-md border border-border bg-surface-hover text-fs-2 text-fg-secondary">
              <LinkIcon size={11} className="text-fg-muted flex-shrink-0" />
              <span className="truncate max-w-[160px]">{t.name}</span>
              <IconButton
                type="button"
                size="sm"
                onClick={() => setMentionedTasks((prev) => prev.filter((x) => x.id !== t.id))}
                aria-label="Remover menção"
                className="flex-shrink-0"
              >
                <X size={12} />
              </IconButton>
            </span>
          ))}
        </div>
      )}
      {avisarDiretoria && diretoria && (
        // Quem recebe, entre os de Gestão › Para a diretoria (16/12/2026, MEL-1370).
        <div role="group" aria-label="Quem da diretoria recebe" className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-md border border-border bg-subtle px-3 py-2">
          {diretoria.length === 0 ? (
            <p className="text-helper text-fg-muted">
              Ninguém está em “Quem recebe” ainda. O comentário aparece em Gestão › Para a diretoria, e o e-mail vai quando o administrador escolher as pessoas lá.
            </p>
          ) : (
            <>
              <span className="text-helper font-medium text-fg-secondary">Recebe o e-mail:</span>
              {diretoria.map((p) => (
                <Checkbox
                  key={p.id}
                  label={p.name}
                  checked={!semReceber.has(p.id)}
                  onChange={(e) =>
                    setSemReceber((antes) => {
                      const n = new Set(antes);
                      if (e.target.checked) n.delete(p.id);
                      else n.add(p.id);
                      return n;
                    })
                  }
                />
              ))}
              {faltaEscolher && (
                <p role="alert" className="w-full text-helper text-danger">
                  Escolha ao menos uma pessoa, ou desmarque “Avisar a diretoria”.
                </p>
              )}
            </>
          )}
        </div>
      )}
      <div className="flex items-center gap-1">
        <IconButton
          type="button"
          size="sm"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          title="Anexar arquivo ou imagem"
          aria-label="Anexar arquivo ou imagem"
        >
          <Paperclip size={15} />
        </IconButton>
        <input ref={fileInputRef} type="file" accept={ANEXO_ACCEPT} className="hidden" onChange={handleFile} />
        {uploading && uploadNome && (
          <span className="flex items-center gap-2 min-w-0 max-w-[220px]">
            <span className="truncate text-micro text-fg-muted" title={uploadNome}>
              {uploadNome}
            </span>
            <span
              className="h-1 w-14 shrink-0 overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              aria-valuenow={uploadPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Enviando ${uploadNome}`}
            >
              <span
                className="block h-full rounded-full bg-brand transition-[width] duration-200"
                style={{ width: `${uploadPct}%` }}
              />
            </span>
            <span className="text-micro text-fg-muted tnum">{uploadPct}%</span>
          </span>
        )}
        <TaskMentionPicker
          candidates={taskCandidates}
          onPick={(c) => setMentionedTasks((prev) => (prev.some((x) => x.id === c.id) ? prev : [...prev, c]))}
        />

        <div className="flex-1" />
        {/* Só o marcado vai para os sócios: o resumo diário e a visão "Para a
            diretoria" da Gestão (02/12/2026, funcionalidade-989). */}
        {diretoria && (
          <Checkbox
            label="Avisar a diretoria"
            checked={avisarDiretoria}
            onChange={(e) => setAvisarDiretoria(e.target.checked)}
          />
        )}
        {onCancel && (
          <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
            Cancelar
          </Button>
        )}
        {/* `loading` do Button diria só "Salvando…"; aqui há um terceiro
            estado ("Enviando…", enquanto o anexo sobe) que o componente não
            expressa. Mantido o rótulo explícito, com `disabled` no lugar. */}
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={submit}
          disabled={isPending || uploading || (!value.trim() && attachments.length === 0 && mentionedTasks.length === 0)}
        >
          {isPending ? "Salvando…" : uploading ? "Enviando…" : submitLabel}
        </Button>
      </div>

      {/* Fora da barra de ações: ali o texto seria espremido entre os botões e
          cortado justamente quando explica por que o anexo não subiu. */}
      {uploadErro && (
        <p className="text-micro text-danger px-1" role="alert">
          {uploadErro}
        </p>
      )}
    </div>
  );
}

/** Botão de ação do comentário: o `ghost xs` mais baixo e com a letra do rodapé. */
const ACAO_DO_COMENTARIO = "h-6! px-2! text-fs-1! font-medium!";

function CommentActions({
  canAct,
  canEdit,
  canDelete,
  onReply,
  onEdit,
  onDelete,
  className = "mt-1 -ml-2",
}: {
  canAct: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onReply?: () => void;
  onEdit?: () => void;
  onDelete: () => void;
  className?: string;
}) {
  // Eram textos soltos (linkMuted) até 30/09: viraram botões fantasmas, que
  // ganham fundo no hover como qualquer botão. Baixos (h-6) para não empurrar
  // o comentário, e recuados à esquerda para o texto seguir alinhado ao corpo.
  // Editar e Excluir separados em 13/10/2026: o autor edita, só o
  // administrador exclui.
  if (!(canAct && onReply) && !(canEdit && onEdit) && !canDelete) return null;
  return (
    <div className={`flex items-center gap-0.5 ${className}`}>
      {canAct && onReply && (
        <Button variant="ghost" size="xs" type="button" onClick={onReply} className={ACAO_DO_COMENTARIO}>Responder</Button>
      )}
      {canEdit && onEdit && (
        <Button variant="ghost" size="xs" type="button" onClick={onEdit} className={ACAO_DO_COMENTARIO}>Editar</Button>
      )}
      {canDelete && (
        <Button variant="ghost" size="xs" type="button" onClick={onDelete} className={`${ACAO_DO_COMENTARIO} hover:text-danger-fg! hover:bg-danger/8!`}>Excluir</Button>
      )}
    </div>
  );
}

function Comment({
  item,
  canAct,
  mentionUsers,
  taskCandidates,
  pipelineItemId,
  addNoteAction,
  editAction,
  deleteAction,
}: {
  item: FeedItem;
  canAct: boolean;
  mentionUsers: MentionUser[];
  taskCandidates: TaskMentionCandidate[];
  pipelineItemId: string;
  addNoteAction: Props["addNoteAction"];
  editAction: Props["editAction"];
  deleteAction: Props["deleteAction"];
}) {
  const [replying, setReplying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);
  const { dialog, requestConfirm } = useConfirm();

  function confirmDelete(id: string) {
    requestConfirm(
      { title: "Excluir este comentário?", description: "Esta ação não pode ser desfeita.", destructive: true, confirmLabel: "Excluir" },
      () => deleteAction(id)
    );
  }

  return (
    <div className="flex gap-2.5 pb-3">
      {/* O `AvatarImage` compartilhado (07/10/2026), com as iniciais em 11px
          — eram montadas à mão em 8 a 9px, num círculo de 16 a 18px. */}
      <CartaoDaPessoa usuarioId={item.userId} nome={item.userName} repete className="self-start rounded-full">
        <AvatarImage src={item.userPhotoUrl ?? null} name={item.userName} size={24} fontSize={11} />
      </CartaoDaPessoa>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="flex flex-wrap items-center gap-1.5 text-helper text-fg font-medium">
            <CartaoDaPessoa usuarioId={item.userId} nome={item.userName}>
              {item.userName}
            </CartaoDaPessoa>
            {item.paraDiretoria && <Selo tom="marca">{item.paraDiretoria.length > 0 ? `Para ${nomesEmFrase(item.paraDiretoria)}` : "Para a diretoria"}</Selo>}
          </p>
          <span className="font-mono text-fs-1 text-fg-muted whitespace-nowrap flex-shrink-0">
            {item.createdAtLabel}{item.edited && " · editado"}
          </span>
        </div>

        {editing ? (
          <div className="mt-1">
            <Composer
              mentionUsers={mentionUsers}
              taskCandidates={taskCandidates}
              pipelineItemId={pipelineItemId}
              placeholder="Editar comentário…"
              submitLabel="Salvar"
              defaultValue={item.content ?? ""}
              onSubmit={(form) => { editAction(item.id, form.get("content") as string); setEditing(false); }}
              onCancel={() => setEditing(false)}
            />
          </div>
        ) : (
          <p className="text-body text-fg-secondary mt-0.5 whitespace-pre-wrap">
            {item.content ? renderRichText(item.content, mentionUsers) : null}
          </p>
        )}

        {!editing && (
          <CommentActions
            canAct={canAct}
            canEdit={item.canEdit}
            canDelete={item.canDelete}
            onReply={() => setReplying((v) => !v)}
            onEdit={() => setEditing(true)}
            onDelete={() => confirmDelete(item.id)}
          />
        )}

        {item.replies.length > 0 && (
          <div className="mt-2 pl-3 border-l-2 border-border space-y-2">
            {item.replies.map((r) => (
              <div key={r.id} className="flex gap-2">
                <CartaoDaPessoa usuarioId={r.userId} nome={r.userName} repete className="self-start rounded-full">
                  <AvatarImage src={r.userPhotoUrl ?? null} name={r.userName} size={20} fontSize={11} />
                </CartaoDaPessoa>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-fs-1 text-fg font-medium">
                      <CartaoDaPessoa usuarioId={r.userId} nome={r.userName}>
                        {r.userName}
                      </CartaoDaPessoa>
                    </p>
                    <span className="font-mono text-micro text-fg-muted whitespace-nowrap flex-shrink-0">
                      {r.createdAtLabel}{r.edited && " · editado"}
                    </span>
                  </div>
                  {editingReplyId === r.id ? (
                    <div className="mt-1">
                      <Composer
                        mentionUsers={mentionUsers}
                        taskCandidates={taskCandidates}
                        pipelineItemId={pipelineItemId}
                        placeholder="Editar resposta…"
                        submitLabel="Salvar"
                        defaultValue={r.content ?? ""}
                        onSubmit={(form) => { editAction(r.id, form.get("content") as string); setEditingReplyId(null); }}
                        onCancel={() => setEditingReplyId(null)}
                      />
                    </div>
                  ) : (
                    <>
                      <p className="text-helper text-fg-secondary whitespace-pre-wrap">
                        {r.content ? renderRichText(r.content, mentionUsers) : null}
                      </p>
                      {/* A resposta ganhou "Editar" em 13/10/2026: excluir
                          passou a ser só do administrador, e o autor corrige o
                          que escreveu por aqui. */}
                      <CommentActions
                        canAct={false}
                        canEdit={r.canEdit}
                        canDelete={r.canDelete}
                        onEdit={() => setEditingReplyId(r.id)}
                        onDelete={() => confirmDelete(r.id)}
                        className="mt-0.5 -ml-2"
                      />
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {replying && (
          <div className="mt-2">
            <Composer
              mentionUsers={mentionUsers}
              taskCandidates={taskCandidates}
              pipelineItemId={pipelineItemId}
              parentActivityId={item.id}
              placeholder={`Responder a ${item.userName}…`}
              submitLabel="Responder"
              onSubmit={(form) => { addNoteAction(null, form); setReplying(false); }}
              onCancel={() => setReplying(false)}
            />
          </div>
        )}
      </div>
      {dialog}
    </div>
  );
}

// Modo resumido: comentários + as 2 movimentações mais recentes. Modo
// detalhado: tudo. Comentários (NOTE) e eventos automáticos convivem no mesmo
// fluxo, visualmente distintos (comentário = avatar/caixa; evento = ponto).
function summarize(items: FeedItem[]): FeedItem[] {
  let eventCount = 0;
  return items.filter((item) => {
    if (item.isComment) return true;
    eventCount += 1;
    return eventCount <= 2;
  });
}

// Feed em ordem cronológica ascendente (mais antigo em cima, mais recente
// embaixo, perto do campo de digitação) — items chega em ordem desc (mais
// recente primeiro), por isso inverte aqui.
// Precisa bater com o que /api/documents aceita — divergir daria erro só
// depois do envio, com o arquivo já subindo.
const ANEXO_ACCEPT = ".jpg,.jpeg,.png,.webp,.pdf";
const ANEXO_MAX_MB = 20;

export function ActivityFeed({ items, canAct, mentionUsers, pipelineItemId, taskCandidates, addNoteAction, editAction, deleteAction, diretoria, className = "" }: Props) {
  const [detailed, setDetailed] = useState(false);
  const [search, setSearch] = useState("");

  const chronological = useMemo(() => [...items].reverse(), [items]);
  const bySummary = detailed ? chronological : summarize(chronological);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bySummary;
    return bySummary.filter((a) => a.content?.toLowerCase().includes(q) || a.userName.toLowerCase().includes(q) || a.label.toLowerCase().includes(q));
  }, [bySummary, search]);
  const hiddenCount = chronological.length - bySummary.length;

  return (
    <div className={`bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] p-5 flex flex-col h-full min-h-[400px] ${className}`.trim()}>
      <div className="flex items-center justify-between gap-2 mb-3 flex-shrink-0">
        <h2 className="text-card-title font-semibold text-fg">Comentários e atividade</h2>
        <div className="flex items-center gap-2">
          {items.length > 0 && (
            <Button
              variant="linkMuted"
              className="p-1 rounded-md hover:bg-surface-hover"
              onClick={() => setSearch((s) => (s === "" ? " " : ""))}
              title="Pesquisar" aria-label="Pesquisar"
            >
              <Search size={14} />
            </Button>
          )}
          {items.length > 0 && (
            <Button
              variant="secondary"
              size="xs"
              className="flex-shrink-0"
              onClick={() => setDetailed((v) => !v)}
            >
              {detailed ? "Ocultar detalhes" : "Mostrar detalhes"}
            </Button>
          )}
        </div>
      </div>

      {search !== "" && (
        <Input
          value={search.trim()}
          onChange={(e) => setSearch(e.target.value || " ")}
          placeholder="Pesquisar no chat desta atividade…"
          autoFocus
          compact
          className="mb-3 flex-shrink-0"
        />
      )}

      {/* pr-3 abre a folga entre a barra de rolagem e o texto das mensagens —
          a barra encostava no conteúdo e o feed parecia apertado; o -mr-2
          devolve parte do espaço ao card pra não estreitar as mensagens. */}
      <div className="scroll-y flex-1 overflow-y-auto min-h-0 pr-3 -mr-2">
        {items.length === 0 ? (
          <p className="text-helper text-fg-muted">Nenhuma atividade registrada ainda.</p>
        ) : (
          <>
            {!detailed && hiddenCount > 0 && (
              <p className="text-fs-1 text-fg-muted pb-2">
                {hiddenCount} evento{hiddenCount > 1 ? "s" : ""} oculto{hiddenCount > 1 ? "s" : ""} acima
              </p>
            )}
            {visible.map((a, i) =>
              a.isComment ? (
                <Comment
                  key={a.id}
                  item={a}
                  canAct={canAct}
                  mentionUsers={mentionUsers}
                  taskCandidates={taskCandidates}
                  pipelineItemId={pipelineItemId}
                  addNoteAction={addNoteAction}
                  editAction={editAction}
                  deleteAction={deleteAction}
                />
              ) : (
                <div key={a.id} className="flex gap-2.5 relative pb-3">
                  {i < visible.length - 1 && <span className="absolute left-[9px] top-[20px] bottom-0 w-px bg-border" />}
                  <span
                    className={`w-[18px] h-[18px] rounded-full flex items-center justify-center flex-shrink-0 z-[1] border ${
                      a.importante ? "bg-brand-subtle border-brand" : "bg-surface-hover border-border-strong"
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${a.importante ? "bg-brand" : "bg-fg-muted"}`} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-body text-fg font-medium leading-snug">{a.label}</p>
                      <span className="font-mono text-fs-1 text-fg-muted whitespace-nowrap flex-shrink-0">{a.createdAtLabel}</span>
                    </div>
                    <p className="text-helper text-fg-muted">{a.userName}</p>
                    {a.content && <p className="text-body text-fg-secondary mt-1">{renderRichText(a.content, mentionUsers)}</p>}
                  </div>
                </div>
              )
            )}
          </>
        )}
      </div>

      {canAct && (
        <div className="mt-3 pt-3 border-t border-border flex-shrink-0">
          <Composer
            mentionUsers={mentionUsers}
            taskCandidates={taskCandidates}
            pipelineItemId={pipelineItemId}
            placeholder="Escrever um comentário… use @ para mencionar"
            submitLabel="Comentar"
            onSubmit={(form) => addNoteAction(null, form)}
            diretoria={diretoria}
          />
        </div>
      )}
    </div>
  );
}
