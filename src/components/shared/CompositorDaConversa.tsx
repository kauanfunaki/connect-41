"use client";

import { forwardRef, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Zap } from "lucide-react";
import { Tabs } from "@/components/ui/Tabs";
import { Textarea } from "@/components/ui/Textarea";
import { Button } from "@/components/ui/Button";
import { ItemDoMenu, Popover } from "@/components/ui/Popover";

/** Uma aba da caixa de escrever: "Responder ao cliente", "Nota interna". */
export type ModoDoCompositor = { chave: string; rotulo: string; icone: ReactNode; desabilitado?: boolean; dica?: string };

/**
 * A caixa de escrever das conversas (06/12/2026, MEL-1140), parada embaixo da
 * área das mensagens. Uma moldura só, com:
 *
 * - as abas do modo, quando há mais de um (Responder ao cliente · Nota interna);
 * - a `linha` de cima: como a mensagem sai ("Sai assinada como…", "Só a equipe vê");
 * - o campo (`CampoDaMensagem`), que é de quem usa: cada módulo decide o envio;
 * - embaixo, à esquerda as `ferramentas` (Anexar, Mensagens padrão) e à
 *   direita as `acoes` (o "Depois", o Enviar).
 *
 * Os `avisos` (janela de 24 h, modelo da Meta, erro) vão acima da moldura, e o
 * `pe` (atalho de teclado, o que acontece ao responder) embaixo dela.
 *
 * `folgaDaCeci`: a caixa encostada no canto de baixo da tela fica sob o botão
 * da Ceci; a folga à direita afasta o Enviar dele até 1800 px, quando a página
 * centraliza e a Ceci cai fora do painel.
 */
export function CompositorDaConversa({
  modos,
  modo,
  aoMudarModo,
  rotuloDosModos = "Tipo de mensagem",
  linha,
  avisos,
  ferramentas,
  acoes,
  pe,
  folgaDaCeci = false,
  children,
}: {
  modos?: readonly ModoDoCompositor[];
  modo?: string;
  aoMudarModo?: (chave: string) => void;
  rotuloDosModos?: string;
  linha?: ReactNode;
  avisos?: ReactNode;
  ferramentas?: ReactNode;
  acoes?: ReactNode;
  pe?: ReactNode;
  folgaDaCeci?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="shrink-0 border-t border-border-soft bg-surface px-3 pb-3 pt-2.5 sm:px-4">
      {avisos ? <div className="relative mb-2 flex max-h-96 flex-col gap-2 overflow-y-auto scroll-y">{avisos}</div> : null}
      <div className="rounded-lg border border-border bg-surface transition-colors focus-within:border-brand/60">
        {modos && modos.length > 1 && (
          <Tabs
            aria-label={rotuloDosModos}
            className="px-2"
            active={modo ?? modos[0]!.chave}
            onChange={(k) => aoMudarModo?.(k)}
            tabs={modos.map((m) => ({ key: m.chave, label: m.rotulo, icon: m.icone, disabled: m.desabilitado, dica: m.dica }))}
          />
        )}
        {linha && <p className="px-3 pt-2 text-micro text-fg-muted">{linha}</p>}
        <div className="px-1">{children}</div>
        <div className={`flex flex-wrap items-center gap-2 px-2 pb-2 ${folgaDaCeci ? "pr-12 min-[1800px]:pr-2" : ""}`.trim()}>
          {ferramentas}
          <span className="flex-1" />
          {acoes}
        </div>
      </div>
      {pe && <p className="mt-1.5 px-1 text-micro text-fg-muted">{pe}</p>}
    </div>
  );
}

/**
 * O campo de escrever, sem borda própria: a moldura do compositor é a borda e
 * acende no foco. Duas linhas; o texto maior rola dentro do campo.
 */
export const CampoDaMensagem = forwardRef<HTMLTextAreaElement, React.ComponentProps<typeof Textarea>>(function CampoDaMensagem(
  { className = "", rows = 2, ...rest },
  ref
) {
  return (
    <Textarea
      ref={ref}
      rows={rows}
      {...rest}
      className={`resize-none border-0 bg-transparent shadow-none focus:ring-0 ${className}`.trim()}
    />
  );
});

export type MensagemPadrao = { id: string; titulo: string; detalhe?: string | null; texto: string };

/** As mensagens padrão, num painel que abre para cima do botão; escolher uma põe o texto no campo. */
export function BotaoDeMensagensPadrao({ itens, aoEscolher, disabled }: { itens: MensagemPadrao[]; aoEscolher: (m: MensagemPadrao) => void; disabled?: boolean }) {
  if (itens.length === 0) return null;
  return (
    <Popover
      aria-label="Mensagens padrão"
      width={320}
      trigger={({ open, toggle }) => (
        <Button size="sm" variant="ghost" onClick={toggle} aria-expanded={open} disabled={disabled}>
          <Zap size={14} /> Mensagens padrão {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </Button>
      )}
    >
      {({ close }) => (
        <div className="flex max-h-72 flex-col overflow-y-auto">
          {itens.map((m) => (
            <ItemDoMenu
              key={m.id}
              descricao={m.texto}
              onClick={() => {
                close();
                aoEscolher(m);
              }}
            >
              {m.titulo}
              {m.detalhe ? <span className="font-normal text-fg-muted"> · {m.detalhe}</span> : null}
            </ItemDoMenu>
          ))}
        </div>
      )}
    </Popover>
  );
}
