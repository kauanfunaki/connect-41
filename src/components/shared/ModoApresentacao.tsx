"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Maximize2, Minimize2, Shrink } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { passoPorExtenso, type PassoDaApresentacao } from "@/lib/apresentacao";

/**
 * O modo Expandir (03/12/2026, funcionalidade-1016, como "Modo Apresentação";
 * Ajustes Gerais 2, ponto 14, alternativa A, MEL-1072): uma tela cheia,
 * escura e sem o menu e o topo do Connect, para mostrar um conteúdo passo a
 * passo — o fluxo etapa por etapa, o manual página por página. Regra em
 * docs/DESIGN-SYSTEM-APRESENTACAO.md.
 *
 * Esta peça é a moldura: o topo de duas linhas (o tipo e o setor ou a versão
 * em cima, o título grande embaixo; à direita o passo atual pelo nome, a tela
 * cheia e "Recolher"), o progresso em segmentos (um por passo), o rodapé com o
 * anterior e o próximo pelo nome e o teclado (← → PageUp PageDown Home End;
 * Esc recolhe). O conteúdo de cada passo vem de quem usa, e o passo é
 * controlado por ele.
 *
 * O topo e o rodapé contam igual (04/12/2026): os dois leem o mesmo `passos`.
 * Antes o topo dizia "Etapa 2 de 6" e o rodapé "3 de 7", porque o rodapé
 * contava a visão geral como passo.
 *
 * Tela cheia pela Fullscreen API quando o navegador deixa; sem ela, a rota já
 * ocupa a janela inteira. Sair da tela cheia pelo Esc do navegador também
 * recolhe: é o mesmo Esc.
 */
type Props = {
  titulo: string;
  /** O que se expande, na linha de cima do topo: "Fluxo", "Manual". */
  tipo: string;
  /** Setor, versão: vem depois do tipo na linha de cima. */
  subtitulo?: string;
  /** O ícone do conteúdo, no selo à esquerda do título. */
  icone: ReactNode;
  passos: PassoDaApresentacao[];
  passo: number;
  aoMudarDePasso: (passo: number) => void;
  /** Para onde o "Recolher" leva: a tela de onde o conteúdo foi expandido. */
  voltarHref: string;
  children: ReactNode;
};

export function ModoApresentacao({ titulo, tipo, subtitulo, icone, passos, passo, aoMudarDePasso, voltarHref, children }: Props) {
  const router = useRouter();
  const total = passos.length;
  const atual = passos[passo] ?? { rotulo: "" };
  const anterior = passo > 0 ? passos[passo - 1] : null;
  const proximo = passo < total - 1 ? passos[passo + 1] : null;
  const [telaCheia, setTelaCheia] = useState(false);
  // Recolher (botão, Esc fora da tela cheia) também fecha a tela cheia; a
  // mudança que isso causa não pode recolher de novo.
  const saindo = useRef(false);
  // O botão de tela cheia liga e desliga sem recolher.
  const manual = useRef(false);

  // O escuro vale enquanto o conteúdo está expandido (na primeira carga, o
  // SCRIPT_DO_ESCURO da página já pintou escuro); ao recolher, volta o tema da pessoa.
  useLayoutEffect(() => {
    const raiz = document.documentElement;
    const antes = raiz.getAttribute("data-theme");
    raiz.setAttribute("data-theme", "dark");
    return () => {
      if (antes) raiz.setAttribute("data-theme", antes);
      else raiz.removeAttribute("data-theme");
    };
  }, []);

  const sair = useCallback(() => {
    if (saindo.current) return;
    saindo.current = true;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    router.replace(voltarHref);
  }, [router, voltarHref]);

  const ir = useCallback((alvo: number) => aoMudarDePasso(Math.min(total - 1, Math.max(0, alvo))), [aoMudarDePasso, total]);

  // Tela cheia ao abrir, se o navegador deixar (o clique em "Expandir" ainda vale como gesto).
  useEffect(() => {
    const aoMudar = () => {
      const cheia = !!document.fullscreenElement;
      setTelaCheia(cheia);
      if (!cheia && !saindo.current && manual.current === false) sair();
      manual.current = false;
    };
    document.addEventListener("fullscreenchange", aoMudar);
    if (!document.fullscreenElement && document.fullscreenEnabled) void document.documentElement.requestFullscreen?.().catch(() => {});
    return () => {
      document.removeEventListener("fullscreenchange", aoMudar);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, [sair]);
  function alternarTelaCheia() {
    manual.current = true;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => (manual.current = false));
    else void document.documentElement.requestFullscreen?.().catch(() => (manual.current = false));
  }

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest("input, textarea, select, [contenteditable='true']")) return;
      const acao: Record<string, () => void> = {
        ArrowRight: () => ir(passo + 1), PageDown: () => ir(passo + 1),
        ArrowLeft: () => ir(passo - 1), PageUp: () => ir(passo - 1),
        Home: () => ir(0), End: () => ir(total - 1),
        Escape: sair,
      };
      const fazer = acao[e.key];
      if (!fazer) return;
      e.preventDefault();
      fazer();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [ir, passo, sair, total]);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-canvas text-fg">
      <header className="flex flex-shrink-0 items-center gap-4 px-4 py-3">
        <span aria-hidden className="grid size-9 flex-shrink-0 place-items-center rounded-md bg-brand-subtle text-brand [&>svg]:size-4">
          {icone}
        </span>
        <div className="min-w-0 flex-1">
          <p className="c41-rotulo truncate">{subtitulo ? `${tipo} · ${subtitulo}` : tipo}</p>
          <h1 className="truncate text-section font-semibold tracking-tight text-fg" title={titulo}>{titulo}</h1>
        </div>
        <div className="flex min-w-0 max-w-xs flex-col items-end max-sm:hidden">
          <span className="text-helper tabular-nums text-fg-muted">{atual.rotulo}</span>
          {atual.nome && <span className="max-w-full truncate text-ui font-semibold text-fg" title={atual.nome}>{atual.nome}</span>}
        </div>
        <span aria-hidden className="h-8 w-px flex-shrink-0 bg-border max-sm:hidden" />
        <div className="flex flex-shrink-0 items-center gap-2">
          <IconButton variant="framed" title={telaCheia ? "Sair da tela cheia" : "Tela cheia"} onClick={alternarTelaCheia} className="max-sm:hidden">
            {telaCheia ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}
          </IconButton>
          <Button variant="secondary" size="sm" onClick={sair} aria-keyshortcuts="Escape" title="Recolher (Esc)">
            <Shrink size={14} aria-hidden /> Recolher
            <kbd className="rounded-sm border border-border-strong px-1 font-sans text-micro font-semibold text-fg-muted max-sm:hidden">Esc</kbd>
          </Button>
        </div>
      </header>
      {/* O progresso em segmentos, um por passo: acesos até o atual. */}
      <div
        role="progressbar"
        aria-label="Andamento"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={passo + 1}
        aria-valuetext={passoPorExtenso(atual)}
        className="flex flex-shrink-0 gap-1 border-b border-border px-4 pb-2.5"
      >
        {passos.map((p, i) => (
          <span key={i} className={`h-1 min-w-0 flex-1 rounded-full transition-colors motion-reduce:transition-none ${i <= passo ? "bg-brand" : "bg-border"}`} />
        ))}
      </div>

      <main aria-label={`${titulo}: ${passoPorExtenso(atual)}`} className="min-h-0 flex-1 overflow-hidden">
        {children}
      </main>

      {/* O rodapé diz o mesmo que o topo: o anterior e o próximo pelo nome. */}
      <footer className="flex flex-shrink-0 items-center justify-between gap-4 border-t border-border px-4 py-2">
        <NavegacaoDoPasso lado="anterior" passo={anterior} onClick={() => ir(passo - 1)} />
        <span className="text-helper text-fg-muted max-md:hidden" aria-hidden>← → para andar</span>
        <span className="sr-only" aria-live="polite">{passoPorExtenso(atual)}</span>
        <NavegacaoDoPasso lado="proximo" passo={proximo} onClick={() => ir(passo + 1)} />
      </footer>
    </div>
  );
}

/** "Anterior / Etapa 1 · Receber documentos": a seta com o passo vizinho pelo nome. Nas pontas, a seta apagada. */
function NavegacaoDoPasso({ lado, passo, onClick }: { lado: "anterior" | "proximo"; passo: PassoDaApresentacao | null; onClick: () => void }) {
  const rotulo = lado === "anterior" ? "Anterior" : "Próximo";
  const tecla = lado === "anterior" ? "←" : "→";
  const Seta = lado === "anterior" ? ChevronLeft : ChevronRight;
  if (!passo) {
    return (
      <IconButton size="lg" title={`${rotulo} (${tecla})`} disabled>
        <Seta size={18} aria-hidden />
      </IconButton>
    );
  }
  return (
    <Button
      variant="ghost"
      size="lg"
      onClick={onClick}
      aria-label={`${rotulo}: ${passoPorExtenso(passo)} (${tecla})`}
      className={`min-w-0 max-w-sm gap-2.5 px-3 ${lado === "proximo" ? "flex-row-reverse" : ""}`}
    >
      <Seta size={18} aria-hidden className="flex-shrink-0" />
      <span className={`flex min-w-0 flex-col leading-tight ${lado === "proximo" ? "items-end text-right" : "items-start text-left"}`}>
        <span className="text-micro text-fg-muted">{rotulo}</span>
        <span className="max-w-full truncate text-ui">{passoPorExtenso(passo)}</span>
      </span>
    </Button>
  );
}
