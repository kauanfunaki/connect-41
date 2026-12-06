"use client";

import {
  Archive,
  ArchiveRestore,
  ArrowLeftRight,
  AtSign,
  Bell,
  Briefcase,
  Building2,
  CalendarClock,
  CalendarDays,
  Check,
  CircleAlert,
  CircleCheck,
  CircleX,
  FileText,
  Inbox,
  Landmark,
  MessageCircle,
  MessageSquare,
  RotateCcw,
  SquareKanban,
  User,
  Wallet,
  X,
} from "lucide-react";
import type { IconeDaNotificacao, Tom } from "@/lib/notificacoes/catalogo";
import type { NotificacaoNaTela, TipoDoChip } from "@/lib/notificacoes/consultas";
import { tempoRelativo } from "@/lib/notificacoes/tempo";
import { IconButton } from "@/components/ui/IconButton";
import { Checkbox } from "@/components/ui/Checkbox";
import { Badge } from "@/components/ui/Badge";
import { AvatarImage } from "@/components/shared/AvatarImage";

// O cartão de uma notificação — o mesmo no sino e na central (02/10/2026):
// ícone do tipo no tom do catálogo, título curto em negrito com a mensagem
// embaixo, chip da empresa/pessoa/card, quando, e o ponto de não lida. No
// hover, marcar lida/não lida, arquivar e remover.
//
// Com autor (05/10/2026), a foto de quem fez entra no lugar do ícone, e o
// ícone do tipo vira um selo no canto da foto: dá para ver quem e o quê.

const ICONES: Record<IconeDaNotificacao, typeof Bell> = {
  transferencia: ArrowLeftRight,
  mencao: AtSign,
  comentario: MessageSquare,
  agenda: CalendarDays,
  mensagem: MessageCircle,
  candidato: Briefcase,
  whatsapp: MessageCircle,
  solicitacao: Inbox,
  aprovado: CircleCheck,
  recusado: CircleX,
  documento: FileText,
  prazo: CalendarClock,
  dinheiro: Wallet,
  processo: Landmark,
  alerta: CircleAlert,
  sino: Bell,
  arquivo: Archive,
};

const TONS: Record<Tom, string> = {
  brand: "bg-brand-subtle text-brand",
  info: "bg-info-bg text-info",
  success: "bg-success-bg text-success-fg",
  warning: "bg-warning-bg text-warning-fg",
  danger: "bg-danger-bg text-danger-fg",
  neutral: "bg-surface-2 text-fg-muted",
};

const ICONE_DO_CHIP: Record<TipoDoChip, typeof Bell> = {
  empresa: Building2,
  pessoa: User,
  card: SquareKanban,
  processo: Landmark,
  solicitacao: Inbox,
  conversa: MessageCircle,
  pendencia: FileText,
  // Aviso de transferência que aponta para ela (10/11/2026): o mesmo ícone do tipo.
  transferencia: ArrowLeftRight,
};

export function IconeDaNotificacao({ icone, tom, tamanho = 34 }: { icone: IconeDaNotificacao; tom: Tom; tamanho?: number }) {
  const Icone = ICONES[icone];
  return (
    <span
      aria-hidden
      style={{ width: tamanho, height: tamanho }}
      className={`flex-shrink-0 inline-flex items-center justify-center rounded-full ${TONS[tom]}`}
    >
      <Icone size={Math.round(tamanho * 0.47)} />
    </span>
  );
}

/**
 * O conteúdo que o cartão do sino e o aviso do canto da tela desenham igual
 * (10/11/2026): o aviso do canto usa estes mesmos pedaços (`AvisoDaNotificacao`).
 */
export type ConteudoDaNotificacao = Pick<
  NotificacaoNaTela,
  "icone" | "tom" | "titulo" | "mensagem" | "lida" | "criadaEm" | "chip" | "autor"
>;

/** A foto de quem fez, com o ícone do tipo num selo no canto; sem autor, só o ícone. */
function RostoDaNotificacao({ n }: { n: ConteudoDaNotificacao }) {
  if (!n.autor) return <IconeDaNotificacao icone={n.icone} tom={n.tom} />;
  const Icone = ICONES[n.icone];
  return (
    <span className="relative flex-shrink-0 size-[34px]">
      <AvatarImage src={n.autor.foto} name={n.autor.nome} size={34} bordered={false} />
      {/* Fundo opaco por baixo: o tom do selo é translúcido, e a foto vazaria. */}
      <span aria-hidden className="absolute -bottom-1 -right-1 size-[18px] rounded-full bg-surface-elevated ring-2 ring-surface-elevated">
        <span className={`size-full inline-flex items-center justify-center rounded-full ${TONS[n.tom]}`}>
          <Icone size={10} />
        </span>
      </span>
    </span>
  );
}

/** Título com o ponto de não lida, a frase e a linha de quem, origem e quando. */
function TextoDaNotificacao({ n, semTempo = false }: { n: ConteudoDaNotificacao; semTempo?: boolean }) {
  const Chip = n.chip ? ICONE_DO_CHIP[n.chip.tipo] : null;
  return (
    <>
      <span className="flex items-baseline gap-2">
        <span title={n.titulo} className={`text-fs-3 text-fg truncate ${n.lida ? "font-medium" : "font-semibold"}`}>{n.titulo}</span>
        {/* Texto para o leitor de tela: `aria-label` num span sem papel não é
            lido com segurança, e o "não lida" ficava só no ponto azul (30/10/2026). */}
        {!n.lida && (
          <>
            <span aria-hidden className="flex-shrink-0 size-1.5 rounded-full bg-brand translate-y-[-1px]" />
            <span className="sr-only">(não lida)</span>
          </>
        )}
      </span>
      <span className="block text-fs-3 text-fg-secondary leading-snug mt-0.5 line-clamp-2">{n.mensagem}</span>
      <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        {n.autor && <span className="text-fs-1 font-medium text-fg-secondary">{n.autor.nome}</span>}
        {/* A origem é categoria: o `Badge` neutro, com o ícone (15/10/2026) —
            era uma pílula montada aqui. */}
        {n.chip && Chip && (
          <Badge variant="neutral" className="max-w-full min-w-0 gap-1">
            <Chip size={11} className="flex-shrink-0" />
            <span className="truncate">{n.chip.rotulo}</span>
          </Badge>
        )}
        {!semTempo && <span className="text-fs-1 text-fg-muted tabular-nums">{tempoRelativo(new Date(n.criadaEm))}</span>}
      </span>
    </>
  );
}

/**
 * O aviso do canto da tela (10/11/2026): o mesmo rosto e o mesmo texto do
 * cartão, sem as ações do hover — o `Toast` põe o clique e o X para fechar.
 */
export function AvisoDaNotificacao({ n }: { n: ConteudoDaNotificacao }) {
  return (
    <span className="flex items-start gap-3">
      <RostoDaNotificacao n={n} />
      <span className="min-w-0 flex-1">
        <TextoDaNotificacao n={n} />
      </span>
    </span>
  );
}

type Props = {
  n: NotificacaoNaTela;
  onAbrir: (n: NotificacaoNaTela) => void;
  onAlternarLida: (n: NotificacaoNaTela) => void;
  /** Arquiva, ou desarquiva quando ela já está arquivada. */
  onArquivar: (n: NotificacaoNaTela) => void;
  onRemover: (n: NotificacaoNaTela) => void;
  /** Central: a hora vai na linha do tempo, à esquerda — o cartão não repete. */
  semTempo?: boolean;
  /** Central: seleção múltipla. */
  selecao?: { marcada: boolean; onMudar: (marcada: boolean) => void };
};

export function CartaoDeNotificacao({ n, onAbrir, onAlternarLida, onArquivar, onRemover, semTempo = false, selecao }: Props) {
  return (
    // No celular as ações descem para uma linha própria, embaixo do texto
    // (05/12/2026, BUG-1076): com a hora, a caixa de seleção, o rosto e os três
    // botões na mesma linha, sobravam uns 35px para o texto, que empilhava uma
    // palavra por linha.
    <div
      className={`group relative flex flex-wrap sm:flex-nowrap items-start gap-x-3 gap-y-1 rounded-lg px-3 py-3 transition-colors ${
        n.lida ? "hover:bg-surface-hover" : "bg-brand-subtle/40 hover:bg-brand-subtle/60"
      }`}
    >
      {selecao && (
        <span className="pt-2">
          <Checkbox
            checked={selecao.marcada}
            onChange={(e) => selecao.onMudar(e.target.checked)}
            aria-label={`Selecionar: ${n.titulo}`}
          />
        </span>
      )}
      <RostoDaNotificacao n={n} />
      <button
        type="button"
        onClick={() => onAbrir(n)}
        className="min-w-0 flex-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-md"
      >
        <TextoDaNotificacao n={n} semTempo={semTempo} />
      </button>
      {/* Ações no hover (e no foco, para o teclado). Sempre visíveis no toque. */}
      <span className="flex-shrink-0 flex items-center gap-0.5 max-sm:w-full max-sm:justify-end opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
        {/* O `IconButton` do app (15/10/2026): eram três botões de ícone
            desenhados à mão. */}
        <IconButton
          size="sm"
          onClick={() => onAlternarLida(n)}
          title={n.lida ? "Marcar como não lida" : "Marcar como lida"}
        >
          {n.lida ? <RotateCcw size={14} /> : <Check size={14} />}
        </IconButton>
        <IconButton
          size="sm"
          onClick={() => onArquivar(n)}
          title={n.arquivada ? "Desarquivar" : "Arquivar"}
          aria-label={n.arquivada ? "Desarquivar notificação" : "Arquivar notificação"}
        >
          {n.arquivada ? <ArchiveRestore size={14} /> : <Archive size={14} />}
        </IconButton>
        <IconButton
          size="sm"
          onClick={() => onRemover(n)}
          title="Remover"
          aria-label="Remover notificação"
          className="hover:text-danger-fg! hover:bg-danger-bg!"
        >
          <X size={14} />
        </IconButton>
      </span>
    </div>
  );
}
