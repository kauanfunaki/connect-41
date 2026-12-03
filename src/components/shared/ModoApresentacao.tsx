"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Maximize2, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";

/**
 * O Modo Apresentação (03/12/2026, funcionalidade-1016, alternativa A escolhida
 * pelo Kauan): uma tela cheia, escura e sem o menu e o topo do Connect, para
 * mostrar um conteúdo passo a passo — o fluxo etapa por etapa, o manual
 * página por página. Regra em docs/DESIGN-SYSTEM-APRESENTACAO.md.
 *
 * Esta peça é a moldura: a barra fina do topo (nome, setor ou versão, o passo
 * e "Esc · sair"), a barra de progresso, o rodapé com ← "X de N" → e o
 * teclado (← → PageUp PageDown Home End; Esc sai). O conteúdo de cada passo
 * vem de quem usa, e o passo é controlado por ele.
 *
 * Tela cheia pela Fullscreen API quando o navegador deixa; sem ela, a rota já
 * ocupa a janela inteira. Sair da tela cheia pelo Esc do navegador também
 * encerra a apresentação: é o mesmo Esc.
 */
type Props = {
  titulo: string;
  /** Setor, versão: a segunda informação da barra do topo. */
  subtitulo?: string;
  /** O nome de cada passo na barra do topo ("Visão geral", "Etapa 2 de 7", "Página 3 de 5"). */
  rotulos: string[];
  passo: number;
  aoMudarDePasso: (passo: number) => void;
  /** Para onde o "sair" leva: a tela de onde a apresentação foi aberta. */
  voltarHref: string;
  /** O que se apresenta, no singular, para o leitor de tela ("etapa", "página"). */
  nomeDoPasso: string;
  children: ReactNode;
};

export function ModoApresentacao({ titulo, subtitulo, rotulos, passo, aoMudarDePasso, voltarHref, nomeDoPasso, children }: Props) {
  const router = useRouter();
  const total = rotulos.length;
  const [telaCheia, setTelaCheia] = useState(false);
  // Sair pela apresentação (botão, Esc fora da tela cheia) também fecha a tela
  // cheia; a mudança que isso causa não pode sair de novo.
  const saindo = useRef(false);
  // O botão de tela cheia liga e desliga sem sair da apresentação.
  const manual = useRef(false);

  // O escuro vale enquanto a apresentação está aberta (na primeira carga, o
  // SCRIPT_DO_ESCURO da página já pintou escuro); ao sair, volta o tema da pessoa.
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

  // Tela cheia ao abrir, se o navegador deixar (o clique em "Apresentar" ainda vale como gesto).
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

  const progresso = total > 1 ? ((passo + 1) / total) * 100 : 100;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-canvas text-fg">
      <header className="flex h-11 flex-shrink-0 items-center gap-4 border-b border-border px-4">
        <div className="flex min-w-0 flex-1 items-baseline gap-2">
          <h1 className="truncate text-ui font-semibold text-fg" title={titulo}>{titulo}</h1>
          {subtitulo && <span className="hidden truncate text-ui text-fg-muted sm:inline">{subtitulo}</span>}
        </div>
        <span className="flex-shrink-0 text-ui tabular-nums text-fg-secondary">{rotulos[passo]}</span>
        <div className="flex flex-shrink-0 items-center gap-1">
          <IconButton size="sm" title={telaCheia ? "Sair da tela cheia" : "Tela cheia"} onClick={alternarTelaCheia} className="max-sm:hidden">
            {telaCheia ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}
          </IconButton>
          <Button variant="ghost" size="xs" onClick={sair} aria-label="Sair da apresentação (Esc)">
            Esc · sair
          </Button>
        </div>
      </header>
      <div role="progressbar" aria-label="Andamento da apresentação" aria-valuemin={1} aria-valuemax={total} aria-valuenow={passo + 1} className="h-0.5 flex-shrink-0 bg-border">
        <div className="h-full bg-brand transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${progresso}%` }} />
      </div>

      <main aria-label={`${titulo}: ${rotulos[passo]}`} className="min-h-0 flex-1 overflow-hidden">
        {children}
      </main>

      <footer className="flex h-14 flex-shrink-0 items-center justify-center gap-4 border-t border-border">
        <IconButton title={`${nomeDoPasso[0].toUpperCase()}${nomeDoPasso.slice(1)} anterior (←)`} disabled={passo === 0} onClick={() => ir(passo - 1)}>
          <ChevronLeft size={18} aria-hidden />
        </IconButton>
        <span className="min-w-16 text-center text-ui tabular-nums text-fg-secondary" aria-live="polite">
          {passo + 1} de {total}
        </span>
        <IconButton title={`Próxima ${nomeDoPasso} (→)`} disabled={passo >= total - 1} onClick={() => ir(passo + 1)}>
          <ChevronRight size={18} aria-hidden />
        </IconButton>
      </footer>
    </div>
  );
}
