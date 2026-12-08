"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { PainelFlutuante } from "@/components/ui/PainelFlutuante";
import { EtiquetaRemovivel } from "@/components/ui/EtiquetaRemovivel";
import { moverDestaque } from "@/components/ui/CampoComSugestoes";
import { normalizar } from "@/lib/buscaDeTelas";

export type OpcaoMultipla = { value: string; label: string };

type Props = {
  id: string;
  opcoes: readonly OpcaoMultipla[];
  /** As escolhidas, na ordem das opções. */
  valores: readonly string[];
  onChange: (valores: string[]) => void;
  /** O texto do campo sem nenhuma escolhida. */
  placeholder?: string;
  /** Nome acessível do campo, quando não há `<label htmlFor>`. */
  "aria-label"?: string;
};

/** Liga ou desliga uma opção, mantendo a ordem das opções. */
export function alternarEscolha(valores: readonly string[], opcoes: readonly OpcaoMultipla[], valor: string): string[] {
  const ficam = new Set(valores);
  if (ficam.has(valor)) ficam.delete(valor);
  else ficam.add(valor);
  return opcoes.map((o) => o.value).filter((v) => ficam.has(v));
}

/**
 * Escolha de várias opções numa caixa só (Notion 07/12/2026, ponto 7): no
 * lugar da fileira de checkboxes, que com muitas opções confundia. As
 * escolhidas viram etiquetas dentro do campo (com o "×"), e digitar filtra a
 * lista, que fica aberta para marcar mais de uma — o ✓ marca as escolhidas.
 * ↑↓ andam, Enter marca ou desmarca, Backspace no campo vazio tira a última, Esc
 * fecha só a lista.
 */
export function EscolhaMultipla({ id, opcoes, valores, onChange, placeholder = "Escolha…", "aria-label": ariaLabel }: Props) {
  const [texto, setTexto] = useState("");
  const [aberto, setAberto] = useState(false);
  const [destaque, setDestaque] = useState(0);
  const [largura, setLargura] = useState(240);
  const caixaRef = useRef<HTMLDivElement>(null);
  const campoRef = useRef<HTMLInputElement>(null);
  const idDaLista = useId();
  const idDaOpcao = (i: number) => `${idDaLista}-${i}`;

  const escolhidas = useMemo(() => opcoes.filter((o) => valores.includes(o.value)), [opcoes, valores]);
  const lista = useMemo(() => {
    const termo = normalizar(texto);
    return termo ? opcoes.filter((o) => normalizar(o.label).includes(termo)) : [...opcoes];
  }, [opcoes, texto]);
  const ativa = lista.length === 0 ? -1 : Math.min(destaque, lista.length - 1);

  useEffect(() => {
    if (!aberto || ativa < 0) return;
    document.getElementById(idDaOpcao(ativa))?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativa, aberto]);

  function abrir() {
    setLargura(Math.max(caixaRef.current?.offsetWidth ?? 240, 220));
    setAberto(true);
  }

  function fechar() {
    setAberto(false);
    setTexto("");
    setDestaque(0);
  }

  function alternar(valor: string) {
    onChange(alternarEscolha(valores, opcoes, valor));
    setTexto("");
  }

  function noTeclado(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!aberto) return abrir();
      setDestaque(moverDestaque(ativa, lista.length, e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Enter" && aberto) {
      e.preventDefault();
      if (ativa >= 0) alternar(lista[ativa].value);
    } else if (e.key === "Backspace" && texto === "" && escolhidas.length > 0) {
      alternar(escolhidas[escolhidas.length - 1].value);
    } else if (e.key === "Escape" && aberto) {
      e.preventDefault();
      e.stopPropagation();
      fechar();
    } else if (e.key === "Tab") {
      fechar();
    }
  }

  return (
    <div ref={caixaRef}>
      {/* A caixa é o campo: clicar em qualquer ponto dela foca a busca. */}
      <div
        onMouseDown={(e) => {
          if (e.target === campoRef.current || (e.target as HTMLElement).closest("button")) return;
          e.preventDefault();
          campoRef.current?.focus();
          if (!aberto) abrir();
        }}
        className="flex min-h-9 w-full cursor-text flex-wrap items-center gap-1 rounded-md border border-border-strong bg-input-bg py-1 pl-1.5 pr-1 transition-colors focus-within:border-brand focus-within:ring-3 focus-within:ring-focus-ring"
      >
        {escolhidas.map((o) => (
          <EtiquetaRemovivel key={o.value} variante="tag" aoTirar={() => alternar(o.value)} rotuloDoTirar={`Tirar ${o.label}`}>
            {o.label}
          </EtiquetaRemovivel>
        ))}
        {/* eslint-disable-next-line no-restricted-syntax -- campo de digitação entre as etiquetas, sem borda nem fundo próprios (a caixa de fora tem os dois), como no CampoDeTags dos Chamados: o Input do DS traz altura, borda e fundo fixos. */}
        <input
          ref={campoRef}
          id={id}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setDestaque(0);
            if (!aberto) abrir();
          }}
          onMouseDown={() => {
            if (!aberto) abrir();
          }}
          onKeyDown={noTeclado}
          onBlur={fechar}
          placeholder={escolhidas.length === 0 ? placeholder : ""}
          role="combobox"
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={aberto}
          aria-controls={idDaLista}
          aria-activedescendant={aberto && ativa >= 0 ? idDaOpcao(ativa) : undefined}
          autoComplete="off"
          className="h-7 min-w-24 flex-1 bg-transparent px-1.5 text-input text-fg outline-none placeholder:text-fg-muted focus-visible:shadow-none!"
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={aberto ? "Fechar a lista" : "Mostrar a lista"}
          onMouseDown={(e) => {
            e.preventDefault();
            campoRef.current?.focus();
          }}
          onClick={() => (aberto ? fechar() : abrir())}
          className="rounded-sm p-1 text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
        >
          <ChevronDown size={14} className={`transition-transform motion-reduce:transition-none ${aberto ? "rotate-180" : ""}`} />
        </button>
      </div>
      <PainelFlutuante role="presentation" ancora={caixaRef} aberto={aberto} onFechar={fechar} largura={largura}>
        <div
          id={idDaLista}
          role="listbox"
          aria-multiselectable
          onMouseDown={(e) => e.preventDefault()}
          className="scroll-y max-h-64 overflow-y-auto py-1"
        >
          {lista.map((o, i) => {
            const marcada = valores.includes(o.value);
            return (
              <div
                key={o.value}
                id={idDaOpcao(i)}
                role="option"
                aria-selected={marcada}
                onMouseEnter={() => setDestaque(i)}
                onClick={() => alternar(o.value)}
                className={`flex cursor-pointer items-center gap-2 px-3 py-2 text-dropdown ${i === ativa ? "bg-surface-hover" : ""} ${
                  marcada ? "font-medium text-brand" : "text-fg-secondary"
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {marcada && <Check size={14} className="shrink-0" />}
              </div>
            );
          })}
          {lista.length === 0 && <p className="px-3 py-3 text-helper text-fg-muted">Nada encontrado para “{texto}”.</p>}
        </div>
      </PainelFlutuante>
    </div>
  );
}
