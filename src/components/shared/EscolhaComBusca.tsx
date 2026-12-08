"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { PainelFlutuante } from "@/components/ui/PainelFlutuante";
import { moverDestaque } from "@/components/ui/CampoComSugestoes";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { PAUSA_DA_BUSCA_MS, casaComABusca, gravarRecente, lerRecentes, type Opcao } from "@/components/shared/SearchableSelect";

/** A busca no servidor, a mesma do `SearchableSelect`. */
export type BuscaDaEscolha = (termo: string, incluir: string[]) => Promise<{ opcoes: Opcao[]; incluidas: Opcao[] }>;

type Props = {
  id: string;
  opcoes: Opcao[];
  /** O valor escolhido ("" = nenhum), quando quem usa guarda o estado. */
  value?: string;
  /** Sem `value`: o valor de partida, e o campo guarda o estado (formulário com `name`). */
  defaultValue?: string;
  /** Leva a opção junto: com `buscar`, quem usa não tem a lista. */
  onChange?: (valor: string, opcao?: Opcao) => void;
  placeholder?: string;
  /** Sem escolha, o formulário não envia: o balão da validação mostra `mensagemObrigatoria`. */
  required?: boolean;
  mensagemObrigatoria?: string;
  /** Opções que não se escolhem aqui — as já escolhidas em outra linha do formulário. */
  indisponiveis?: ReadonlySet<string>;
  /** Com ele, o valor vai também num `<input type="hidden">`, para o formulário ler pelo nome. */
  name?: string;
  /** A opção que limpa a escolha ("Nenhuma"), no alto da lista. Para campo opcional. */
  vazioLabel?: string;
  /** Logo ou iniciais à esquerda de cada opção e no campo, com a escolhida (empresa). */
  avatar?: boolean;
  /** Guarda as últimas escolhas neste navegador e as mostra em "Recentes" (a mesma chave do `SearchableSelect`). */
  lembrarRecentes?: string;
  /** A lista vem do servidor a cada termo, em vez de vir inteira em `opcoes`. */
  buscar?: BuscaDaEscolha;
  /** Nome acessível quando não há `<label>`. */
  "aria-label"?: string;
  /** Altura de barra (h-8), ao lado de botões `sm` — a escolha que dispara uma ação na hora. */
  compact?: boolean;
  /** Largura do campo. */
  className?: string;
};

/** Até quantas opções a lista mostra; acima disso, pede para refinar a busca. */
const TETO = 100;

type Navegavel = { opcao: Opcao; secao: "vazio" | "recente" | "lista" };

/**
 * Escolha única em que se digita direto no campo (Notion 07/12/2026, ponto 7):
 * no `SearchableSelect` a pessoa clica no campo e só então acha a busca, no
 * alto da lista; aqui o campo já é a busca. Fora de foco, mostra a escolhida;
 * ao digitar, filtra pelo nome e, com 3+ dígitos, pelo `busca` (o CNPJ), como
 * o `SearchableSelect` — a filial recuada embaixo da matriz e com o CNPJ na
 * linha de baixo, para a matriz e a filial de mesmo nome não se confundirem.
 * Sair sem escolher volta à escolha de antes.
 *
 * Desde 08/12/2026 (escolha 19.4 do Kauan) é o campo de **toda escolha de
 * empresa em formulário** — pelo `CampoDeEmpresa`, que liga o logo e os
 * recentes. Para isso ganhou o que os campos de empresa já tinham no
 * `SearchableSelect`: a opção que limpa (`vazioLabel`), o logo (`avatar`), os
 * "Recentes" e a busca no servidor (`buscar`), e o modo sem estado de fora
 * (`defaultValue` + `name`), em que o valor vai num `<input type="hidden">`.
 *
 * Teclado: ↑↓ andam, Enter escolhe, Esc fecha (só a lista: o modal em volta
 * fica). É um combobox (ARIA 1.2): o foco fica no campo.
 */
export function EscolhaComBusca({
  id,
  opcoes,
  value,
  defaultValue = "",
  onChange,
  placeholder = "Digite para buscar…",
  required = false,
  mensagemObrigatoria = "Escolha uma opção da lista.",
  indisponiveis,
  name,
  vazioLabel,
  avatar = false,
  lembrarRecentes,
  buscar,
  "aria-label": ariaLabel,
  compact = false,
  className = "",
}: Props) {
  const [interno, setInterno] = useState(defaultValue);
  const valor = value ?? interno;
  // `null`: não está digitando, o campo mostra a escolhida.
  const [texto, setTexto] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const [destaque, setDestaque] = useState(0);
  const [largura, setLargura] = useState(280);
  const [recentes, setRecentes] = useState<string[]>([]);
  const caixaRef = useRef<HTMLDivElement>(null);
  const idDaLista = useId();
  const idDaOpcao = (i: number) => `${idDaLista}-${i}`;

  // Busca no servidor: o resultado do último termo e tudo o que já veio (para
  // achar a escolhida e os recentes pelo valor).
  const remoto = Boolean(buscar);
  const [remotas, setRemotas] = useState<Opcao[] | null>(null);
  const [conhecidas, setConhecidas] = useState<Map<string, Opcao>>(() => new Map());
  const [buscando, setBuscando] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ultimoPedido = useRef(0);
  useEffect(
    () => () => {
      if (espera.current) clearTimeout(espera.current);
    },
    []
  );

  function pedirBusca(termo: string, pausa: number) {
    if (!buscar) return;
    if (espera.current) clearTimeout(espera.current);
    const pedido = ++ultimoPedido.current;
    setBuscando(true);
    setFalhou(false);
    espera.current = setTimeout(() => {
      const incluir = [valor, ...(lembrarRecentes ? lerRecentes(lembrarRecentes) : [])].filter(Boolean);
      buscar(termo.trim(), incluir)
        .then((r) => {
          // Uma resposta que chega depois de outra mais nova é descartada.
          if (pedido !== ultimoPedido.current) return;
          setRemotas(r.opcoes);
          setConhecidas((antes) => {
            const m = new Map(antes);
            for (const o of [...r.opcoes, ...r.incluidas]) m.set(o.value, o);
            return m;
          });
        })
        .catch(() => {
          if (pedido === ultimoPedido.current) setFalhou(true);
        })
        .finally(() => {
          if (pedido === ultimoPedido.current) setBuscando(false);
        });
    }, pausa);
  }

  const selecionada = opcoes.find((o) => o.value === valor) ?? conhecidas.get(valor);
  const digitando = (texto ?? "").trim() !== "";
  const encontradas = useMemo(
    () => (remoto ? (remotas ?? []) : opcoes.filter((o) => casaComABusca(o, texto ?? ""))),
    [remoto, remotas, opcoes, texto]
  );
  const lista = encontradas.slice(0, TETO);

  // "Recentes" só sem busca — com busca, a pessoa já disse o que quer.
  const opcoesRecentes = useMemo(() => {
    if (!lembrarRecentes || digitando) return [];
    const porValor = remoto ? conhecidas : new Map(opcoes.map((o) => [o.value, o]));
    return recentes.map((v) => porValor.get(v)).filter((o): o is Opcao => Boolean(o));
  }, [lembrarRecentes, digitando, recentes, opcoes, remoto, conhecidas]);

  // A ordem que o teclado percorre: limpar, recentes e a lista.
  const navegaveis: Navegavel[] = [
    ...(vazioLabel && !digitando ? [{ opcao: { value: "", label: vazioLabel }, secao: "vazio" as const }] : []),
    ...opcoesRecentes.map((o) => ({ opcao: { ...o, recuo: false }, secao: "recente" as const })),
    ...lista.map((o) => ({ opcao: o, secao: "lista" as const })),
  ];
  const ativa = navegaveis.length === 0 ? -1 : Math.min(destaque, navegaveis.length - 1);
  const disponivel = (o: Opcao) => o.value === valor || o.value === "" || !indisponiveis?.has(o.value);

  const campo = () => caixaRef.current?.querySelector<HTMLInputElement>("input:not([type=hidden])") ?? null;

  // O texto à vista não é o valor: a validade vem da escolha.
  useEffect(() => {
    campo()?.setCustomValidity(required && !valor ? mensagemObrigatoria : "");
  }, [required, valor, mensagemObrigatoria]);

  // A destacada fica à vista na lista que rola.
  useEffect(() => {
    if (!aberto || ativa < 0) return;
    document.getElementById(idDaOpcao(ativa))?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ativa, aberto]);

  function medirEAbrir() {
    setLargura(Math.max(caixaRef.current?.offsetWidth ?? 280, 260));
    setAberto(true);
  }

  function abrir() {
    const daVez = lembrarRecentes ? lerRecentes(lembrarRecentes) : [];
    setRecentes(daVez);
    // Abre na escolhida, quando ela está na lista; senão, no alto.
    const inicioDaLista = (vazioLabel ? 1 : 0) + (lembrarRecentes ? daVez.filter((v) => opcoes.some((o) => o.value === v) || conhecidas.has(v)).length : 0);
    const naEscolhida = valor ? lista.findIndex((o) => o.value === valor) : -1;
    setDestaque(texto === null && naEscolhida >= 0 ? inicioDaLista + naEscolhida : 0);
    medirEAbrir();
    pedirBusca(texto ?? "", 0);
  }

  function fechar() {
    setAberto(false);
    setTexto(null);
  }

  function escolher(o: Opcao) {
    if (!disponivel(o)) return;
    if (value === undefined) setInterno(o.value);
    if (o.value && lembrarRecentes) gravarRecente(lembrarRecentes, o.value);
    onChange?.(o.value, o.value ? o : undefined);
    fechar();
  }

  function noTeclado(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!aberto) return abrir();
      setDestaque(moverDestaque(ativa, navegaveis.length, e.key === "ArrowDown" ? 1 : -1));
    } else if (e.key === "Enter" && aberto) {
      // Com a lista aberta, o Enter escolhe; fechada, segue para o formulário.
      e.preventDefault();
      if (ativa >= 0) escolher(navegaveis[ativa].opcao);
    } else if (e.key === "Escape" && aberto) {
      e.preventDefault();
      e.stopPropagation();
      fechar();
    } else if (e.key === "Tab") {
      fechar();
    }
  }

  const rotuloDeSecao = "px-3 pt-2 pb-1 c41-rotulo";
  const mostraLogoNoCampo = avatar && !!selecionada && texto === null;
  const semResultado = lista.length === 0 && !(remoto && (buscando || falhou || remotas === null));

  return (
    <div ref={caixaRef} className={className || undefined}>
      {name && <input type="hidden" name={name} value={valor} />}
      <Input
        id={id}
        compact={compact}
        icon={mostraLogoNoCampo ? <AvatarImage src={selecionada.imagem ?? null} name={selecionada.label} size={18} shape="lg" fontSize={8} /> : <Search />}
        value={texto ?? selecionada?.label ?? ""}
        placeholder={placeholder}
        onChange={(e) => {
          setTexto(e.target.value);
          setDestaque(0);
          if (!aberto) {
            if (lembrarRecentes) setRecentes(lerRecentes(lembrarRecentes));
            medirEAbrir();
          }
          pedirBusca(e.target.value, PAUSA_DA_BUSCA_MS);
        }}
        onFocus={(e) => e.target.select()}
        onMouseDown={(e) => {
          if (e.button === 0 && !aberto) abrir();
        }}
        onKeyDown={noTeclado}
        onBlur={fechar}
        role="combobox"
        aria-label={ariaLabel}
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
        <div
          id={idDaLista}
          role="listbox"
          aria-busy={(remoto && buscando) || undefined}
          onMouseDown={(e) => e.preventDefault()}
          className="scroll-y max-h-72 overflow-y-auto py-1"
        >
          {navegaveis.map(({ opcao: o, secao }, i) => {
            const escolhida = o.value === valor;
            const livre = disponivel(o);
            const primeiraDaSecao = i === 0 || navegaveis[i - 1].secao !== secao;
            return (
              <div key={`${secao}-${o.value}`} role="presentation">
                {primeiraDaSecao && secao === "recente" && (
                  <p className={rotuloDeSecao} aria-hidden>
                    Recentes
                  </p>
                )}
                {primeiraDaSecao && secao === "lista" && opcoesRecentes.length > 0 && (
                  <p className={rotuloDeSecao} aria-hidden>
                    Todas
                  </p>
                )}
                <div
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
                  {secao === "vazio" ? (
                    <span className="min-w-0 flex-1 truncate text-fg-muted">{o.label}</span>
                  ) : (
                    <>
                      {avatar && <AvatarImage src={o.imagem ?? null} name={o.label} size={24} shape="lg" fontSize={10} />}
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate ${escolhida ? "font-medium text-brand" : "text-fg"}`}>{o.label}</span>
                        {(o.descricao || !livre) && (
                          <span className="block truncate text-micro text-fg-muted tabular-nums">
                            {[o.descricao, livre ? null : "já escolhida"].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </span>
                    </>
                  )}
                  {escolhida && <Check size={14} className="shrink-0 text-brand" />}
                </div>
              </div>
            );
          })}
          {remoto && falhou && (
            <p className="flex flex-wrap items-center gap-2 px-3 py-3 text-helper text-danger" role="alert">
              Não deu para buscar.
              <Button type="button" variant="link" onClick={() => pedirBusca(texto ?? "", 0)}>
                Tentar de novo
              </Button>
            </p>
          )}
          {remoto && buscando && lista.length === 0 && !falhou && (
            <p className="px-3 py-3 text-helper text-fg-muted" role="status">
              Buscando…
            </p>
          )}
          {semResultado && (
            <p className="px-3 py-3 text-helper text-fg-muted">{digitando ? <>Nada encontrado para “{texto}”.</> : "Nenhuma opção."}</p>
          )}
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
