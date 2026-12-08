"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { PainelFlutuante } from "@/components/ui/PainelFlutuante";
import { moverDestaque } from "@/components/ui/CampoComSugestoes";
import { casaComABusca, type Opcao } from "@/components/shared/SearchableSelect";

type Props = {
  id: string;
  opcoes: Opcao[];
  /** O valor escolhido ("" = nenhum). */
  value: string;
  onChange: (valor: string) => void;
  placeholder?: string;
  /** Sem escolha, o formulário não envia: o balão da validação mostra `mensagemObrigatoria`. */
  required?: boolean;
  mensagemObrigatoria?: string;
  /** Opções que não se escolhem aqui — as já escolhidas em outra linha do formulário. */
  indisponiveis?: ReadonlySet<string>;
  /** Com ele, o valor vai também num `<input type="hidden">`, para o formulário ler pelo nome. */
  name?: string;
};

/** Até quantas opções a lista mostra; acima disso, pede para refinar a busca. */
const TETO = 100;

/**
 * Escolha única em que se digita direto no campo (Notion 07/12/2026, ponto 7):
 * no `SearchableSelect` a pessoa clica no campo e só então acha a busca, no
 * alto da lista; aqui o campo já é a busca. Fora de foco, mostra a escolhida;
 * ao digitar, filtra pelo nome e, com 3+ dígitos, pelo `busca` (o CNPJ), como
 * o `SearchableSelect` — a filial recuada embaixo da matriz e com o CNPJ na
 * linha de baixo, para a matriz e a filial de mesmo nome não se confundirem.
 * Sair sem escolher volta à escolha de antes.
 *
 * Para formulário com a lista à mão (até algumas centenas de opções). Teclado:
 * ↑↓ andam, Enter escolhe, Esc fecha (só a lista: o modal em volta fica). É um
 * combobox (ARIA 1.2): o foco fica no campo.
 */
export function EscolhaComBusca({
  id,
  opcoes,
  value,
  onChange,
  placeholder = "Digite para buscar…",
  required = false,
  mensagemObrigatoria = "Escolha uma opção da lista.",
  indisponiveis,
  name,
}: Props) {
  // `null`: não está digitando, o campo mostra a escolhida.
  const [texto, setTexto] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const [destaque, setDestaque] = useState(0);
  const [largura, setLargura] = useState(280);
  const caixaRef = useRef<HTMLDivElement>(null);
  const idDaLista = useId();
  const idDaOpcao = (i: number) => `${idDaLista}-${i}`;

  const selecionada = opcoes.find((o) => o.value === value);
  const encontradas = useMemo(() => opcoes.filter((o) => casaComABusca(o, texto ?? "")), [opcoes, texto]);
  const lista = encontradas.slice(0, TETO);
  const ativa = lista.length === 0 ? -1 : Math.min(destaque, lista.length - 1);
  const disponivel = (o: Opcao) => o.value === value || !indisponiveis?.has(o.value);

  const campo = () => caixaRef.current?.querySelector<HTMLInputElement>("input:not([type=hidden])") ?? null;

  // O texto à vista não é o valor: a validade vem da escolha.
  useEffect(() => {
    campo()?.setCustomValidity(required && !value ? mensagemObrigatoria : "");
  }, [required, value, mensagemObrigatoria]);

  // A destacada fica à vista na lista que rola.
  useEffect(() => {
    if (!aberto || ativa < 0) return;
    document.getElementById(idDaOpcao(ativa))?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativa, aberto]);

  function abrir() {
    setLargura(Math.max(caixaRef.current?.offsetWidth ?? 280, 260));
    const naEscolhida = opcoes.findIndex((o) => o.value === value);
    setDestaque(texto === null && naEscolhida >= 0 && naEscolhida < TETO ? naEscolhida : 0);
    setAberto(true);
  }

  function fechar() {
    setAberto(false);
    setTexto(null);
  }

  function escolher(o: Opcao) {
    if (!disponivel(o)) return;
    onChange(o.value);
    fechar();
  }

  function noTeclado(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!aberto) return abrir();
      setDestaque(moverDestaque(ativa, lista.length, e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Enter" && aberto) {
      // Com a lista aberta, o Enter escolhe; fechada, segue para o formulário.
      e.preventDefault();
      if (ativa >= 0) escolher(lista[ativa]);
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
      {name && <input type="hidden" name={name} value={value} />}
      <Input
        id={id}
        icon={<Search />}
        value={texto ?? selecionada?.label ?? ""}
        placeholder={placeholder}
        onChange={(e) => {
          setTexto(e.target.value);
          setDestaque(0);
          if (!aberto) {
            setLargura(Math.max(caixaRef.current?.offsetWidth ?? 280, 260));
            setAberto(true);
          }
        }}
        onFocus={(e) => e.target.select()}
        onMouseDown={(e) => {
          if (e.button === 0 && !aberto) abrir();
        }}
        onKeyDown={noTeclado}
        onBlur={fechar}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={aberto}
        aria-controls={idDaLista}
        aria-activedescendant={aberto && ativa >= 0 ? idDaOpcao(ativa) : undefined}
        autoComplete="off"
        direita={
          <button
            type="button"
            tabIndex={-1}
            aria-label={aberto ? "Fechar a lista" : "Mostrar a lista"}
            onMouseDown={(e) => {
              e.preventDefault();
              campo()?.focus();
            }}
            onClick={() => (aberto ? fechar() : abrir())}
            className="rounded-sm p-1 text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <ChevronDown size={14} className={`transition-transform motion-reduce:transition-none ${aberto ? "rotate-180" : ""}`} />
          </button>
        }
      />
      <PainelFlutuante role="presentation" ancora={caixaRef} aberto={aberto} onFechar={fechar} largura={largura}>
        {/* O foco fica no campo: clicar na lista não tira o cursor de lá. */}
        <div id={idDaLista} role="listbox" onMouseDown={(e) => e.preventDefault()} className="scroll-y max-h-72 overflow-y-auto py-1">
          {lista.map((o, i) => {
            const escolhida = o.value === value;
            const livre = disponivel(o);
            return (
              <div
                key={o.value}
                id={idDaOpcao(i)}
                role="option"
                aria-selected={escolhida}
                aria-disabled={!livre || undefined}
                onMouseEnter={() => setDestaque(i)}
                onClick={() => escolher(o)}
                className={`flex items-center gap-2.5 px-3 py-2 text-body ${o.recuo ? "pl-8" : ""} ${
                  livre ? "cursor-pointer" : "cursor-not-allowed opacity-[var(--c41-disabled-op)]"
                } ${i === ativa ? "bg-surface-hover" : ""}`}
              >
                <span className="min-w-0 flex-1">
                  <span className={`block truncate ${escolhida ? "font-medium text-brand" : "text-fg"}`}>{o.label}</span>
                  {(o.descricao || !livre) && (
                    <span className="block truncate text-micro text-fg-muted tabular-nums">
                      {[o.descricao, livre ? null : "já escolhida"].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
                {escolhida && <Check size={14} className="shrink-0 text-brand" />}
              </div>
            );
          })}
          {lista.length === 0 && <p className="px-3 py-3 text-helper text-fg-muted">Nada encontrado para “{texto}”.</p>}
          {encontradas.length > TETO && (
            <p className="border-t border-border px-3 py-2 text-helper text-fg-muted">
              Mostrando {TETO} de {encontradas.length}. Digite mais para refinar.
            </p>
          )}
        </div>
      </PainelFlutuante>
    </div>
  );
}
