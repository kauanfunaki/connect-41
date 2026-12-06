// As peças de conversa do Connect (06/12/2026, MEL-1138 e MEL-1140): bolha,
// nota interna, anexo, separador do dia e marca na conversa. Um desenho só para
// o Atendimento (WhatsApp do escritório), o WhatsApp do Recrutamento e a
// conversa com o cliente das Solicitações e Pendências — o que muda por módulo
// fica no painel e nas ações. Regra escrita em docs/DESIGN-SYSTEM-CONVERSA.md.
//
// Servem a servidor e cliente (sem estado). A área que rola e abre no fim está
// em ./AreaDaConversa, e a caixa de escrever em ./CompositorDaConversa.

import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import type { ReactNode } from "react";
import { Download, Lock, Paperclip } from "lucide-react";

type Como = "div" | "li";

/** O dia, no meio da conversa: "03/12/2026". A bolha leva só a hora. */
export function SeparadorDeDia({ children, como: Tag = "div" }: { children: ReactNode; como?: Como }) {
  return (
    <Tag role="separator" className="self-center my-1">
      <span className="block rounded-full border border-border bg-surface px-2.5 py-0.5 text-micro text-fg-muted tabular-nums">{children}</span>
    </Tag>
  );
}

/** Uma marca de linha inteira: onde um atendimento começou ou terminou. */
export function MarcaNaConversa({ children, como: Tag = "div" }: { children: ReactNode; como?: Como }) {
  return (
    <Tag role="separator" className="my-1 flex items-center gap-2 text-micro text-fg-muted">
      <span className="h-px flex-1 bg-border" aria-hidden />
      <span className="min-w-0 text-center">{children}</span>
      <span className="h-px flex-1 bg-border" aria-hidden />
    </Tag>
  );
}

export type LadoDaBolha = "entrada" | "saida";

/**
 * Uma mensagem. `entrada` (de quem escreve para o Connect: cliente, candidato)
 * à esquerda, em superfície; `saida` (da equipe, do assistente) à direita, na
 * tinta da marca. O autor vai dentro, no alto; a hora e a situação do envio,
 * no pé.
 */
export function BolhaDaConversa({
  lado,
  autor,
  hora,
  situacao,
  tom = "normal",
  antiga = false,
  como: Tag = "div",
  children,
}: {
  lado: LadoDaBolha;
  /** "Ana Souza · Fiscal", "Carla Mendes · cliente", o assistente. */
  autor?: ReactNode;
  hora?: string | null;
  /** Depois da hora: " · enviando", " · não saiu", em vermelho quando falhou. */
  situacao?: ReactNode;
  /** `bloqueada`: o rascunho que não saiu (o assistente do Recrutamento). */
  tom?: "normal" | "bloqueada";
  /** De um atendimento anterior: um pouco apagada. */
  antiga?: boolean;
  como?: Como;
  children?: ReactNode;
}) {
  const saida = lado === "saida";
  const cor =
    tom === "bloqueada" ? "bg-warning-bg border-warning/30" : saida ? "bg-brand-subtle border-brand/20" : "bg-surface border-border";
  return (
    <Tag
      className={`min-w-0 max-w-4/5 rounded-lg border px-3 py-2 ${saida ? "self-end rounded-br-sm" : "self-start rounded-bl-sm"} ${cor} ${antiga ? "opacity-75" : ""}`.trim()}
    >
      {autor && <p className="mb-0.5 flex items-center gap-1 text-micro font-semibold text-fg-secondary [&>svg]:size-3 [&>svg]:shrink-0">{autor}</p>}
      {children}
      {(hora || situacao) && (
        <p className={`mt-0.5 text-micro text-fg-muted tabular-nums ${saida ? "text-right" : ""}`}>
          {hora}
          {situacao}
        </p>
      )}
    </Tag>
  );
}

/** O texto da mensagem. `discreto`: mídia que o Connect não mostra ("[áudio]"). */
export function TextoDaBolha({ children, discreto = false }: { children: ReactNode; discreto?: boolean }) {
  return <p className={`whitespace-pre-wrap break-words text-ui ${discreto ? "italic text-fg-secondary" : "text-fg"}`}>{children}</p>;
}

/** A nota interna: tracejada, na largura toda, e sempre dizendo que o cliente não vê. */
export function NotaInternaNaConversa({
  autor,
  hora,
  como: Tag = "div",
  children,
}: {
  autor?: string | null;
  hora?: string | null;
  como?: Como;
  children: ReactNode;
}) {
  return (
    <Tag className="self-stretch rounded-lg border border-dashed border-warning/60 bg-warning/10 px-3 py-2">
      <p className="flex items-center gap-1.5 text-micro font-semibold text-warning-fg">
        <Lock size={13} aria-hidden /> Nota interna{autor ? ` · ${autor}` : ""}
      </p>
      <div className="mt-0.5">{children}</div>
      <p className="mt-0.5 text-micro text-fg-muted tabular-nums">{hora ? `${hora} · ` : ""}só a equipe vê</p>
    </Tag>
  );
}

/**
 * Um arquivo na bolha: a imagem, quando a rota serve a prévia, ou a faixa com
 * o nome, o tamanho e o ícone de baixar. A rota é a de quem está vendo (cada
 * uma confere o próprio escopo).
 */
export function AnexoNaBolha({ href, nome, detalhe, imagem }: { href: string; nome: string; detalhe?: string | null; imagem?: string | null }) {
  if (imagem) {
    return (
      <a href={href} className="my-1 block" title={`Baixar ${nome}`}>
        {/* Imagem guardada pelo Connect, servida pela rota autenticada: sem otimização do Next. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imagem} alt={nome} className="max-h-60 max-w-full rounded-md border border-border bg-surface object-contain" />
      </a>
    );
  }
  return (
    <a href={href} className="my-1 flex min-w-0 items-center gap-2.5 rounded-md border border-border bg-surface px-2.5 py-2 text-ui text-fg hover:border-brand/40">
      <Paperclip size={16} className="shrink-0 text-fg-muted" aria-hidden />
      <span className="min-w-0 truncate font-medium" title={nome}>
        {nome}
      </span>
      {detalhe && <span className="shrink-0 text-micro text-fg-muted tabular-nums">{detalhe}</span>}
      <Download size={14} className="ml-auto shrink-0 text-fg-muted" aria-hidden />
    </a>
  );
}

/** A conversa sem nenhuma mensagem. */
export function ConversaVazia({ children = "Nenhuma mensagem ainda." }: { children?: ReactNode }) {
  return <VazioDeSecao centro>{children}</VazioDeSecao>;
}

/** No lugar da caixa de escrever, quando não dá para escrever: o motivo. */
export function NoLugarDoCompositor({ children }: { children: ReactNode }) {
  return <p className="shrink-0 border-t border-border-soft bg-surface px-4 py-3 text-ui text-fg-muted">{children}</p>;
}
