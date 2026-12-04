"use client";

import { useMemo, useOptimistic, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Check, Search, X } from "lucide-react";
import { FilterButton } from "@/components/ui/FilterButton";
import { Popover } from "@/components/ui/Popover";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useNavegarSemRecarregar } from "@/components/shared/NavegacaoSemRecarregar";

export type OpcaoDeFiltro = { value: string; label: string };

export type CampoDeFiltro = {
  /** Nome do parâmetro na URL. */
  chave: string;
  rotulo: string;
  opcoes: OpcaoDeFiltro[];
  /**
   * Rótulo de "sem filtro" — o valor vazio, que tira o parâmetro da URL. Em
   * /pagar é "Em aberto", que é o recorte padrão da tela e não um "todas".
   */
  vazioLabel?: string;
  /**
   * Mostra a etiqueta também no valor padrão (07/10/2026): "Mês: Mais recente
   * (Outubro/2026)", "Período: Últimos 90 dias". Para o filtro que decide o que
   * a tela inteira mostra — sem isto, o período só aparecia dentro do painel, e
   * a DRE não dizia de quando era. No padrão a etiqueta sai neutra e sem o "x":
   * não há o que tirar.
   */
  sempreVisivel?: boolean;
  /**
   * O valor da opção que é o padrão da tela (02/12/2026, melhoria-994): ela é
   * o "sem filtro" — escolhida quando a URL não diz nada, e escolhê-la tira o
   * parâmetro. A lista fica na ordem natural ("Dia, Semana, Mês, Ano", e não o
   * vazio primeiro), e o padrão escrito à mão na URL (`?dias=30` quando 30 é o
   * padrão) não conta como filtro ligado. Com `padrao`, o `vazioLabel` não é
   * usado: o rótulo é o da própria opção.
   */
  padrao?: string;
};

/** O valor do campo na URL, com o padrão lido como "sem filtro" (melhoria-994). */
export function valorDoCampo(c: Pick<CampoDeFiltro, "padrao">, daUrl: string | null): string {
  const v = daUrl ?? "";
  return c.padrao !== undefined && v === c.padrao ? "" : v;
}

/** As opções do painel: com padrão, só as do campo, na ordem dele; sem, o "sem filtro" primeiro. */
export function opcoesDoPainel(c: Pick<CampoDeFiltro, "padrao" | "vazioLabel">, opcoes: OpcaoDeFiltro[]): OpcaoDeFiltro[] {
  if (c.padrao !== undefined) return opcoes.map((o) => (o.value === c.padrao ? { ...o, value: "" } : o));
  return [{ value: "", label: c.vazioLabel ?? "Todos" }, ...opcoes];
}

/** Uma etiqueta da barra: o campo, o rótulo do valor e se é filtro ligado (com "×") ou o padrão à vista. */
export type EtiquetaDoFiltro = { chave: string; rotulo: string; valor: string; filtrado: boolean };

/**
 * O que está filtrado agora, para o botão ao lado do Filtros (`aoLado` como
 * função, 04/12/2026, MEL-1050): as etiquetas, a query visível (já com a escolha
 * que ainda está navegando) e como tirar um filtro ou todos.
 */
export type RecorteDaBarra = {
  etiquetas: EtiquetaDoFiltro[];
  query: string;
  tirar: (chave: string) => void;
  tirarTodos: () => void;
};

/**
 * Os filtros numa lista de linhas, cada uma com o rótulo em caixa alta, o valor
 * e o "×" (o padrão à vista fica sem ele). É o conteúdo do "+N" da barra e da
 * pílula do filtro salvo do Controle interno (04/12/2026, MEL-1050).
 */
export function LinhasDosFiltros({ etiquetas, tirar }: { etiquetas: EtiquetaDoFiltro[]; tirar: (chave: string) => void }) {
  return (
    <ul className="flex flex-col gap-0.5">
      {etiquetas.map((e) => (
        <li key={e.chave} className="flex items-center gap-2 rounded-md py-1.5 pl-2.5 pr-1">
          <div className="min-w-0 flex-1">
            <p className="c41-rotulo">{e.rotulo}</p>
            <p className="truncate text-ui font-medium text-fg" title={e.valor}>{e.valor}</p>
          </div>
          {e.filtrado ? (
            <button
              type="button"
              onClick={() => tirar(e.chave)}
              aria-label={`Tirar o filtro de ${e.rotulo.toLowerCase()}`}
              className="inline-flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-fg-muted hover:bg-surface-hover hover:text-fg"
            >
              <X size={13} />
            </button>
          ) : (
            <span className="flex-shrink-0 pr-1.5 text-micro text-fg-muted">Padrão</span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Acima disto a lista ganha busca — a mesma regra de "muitas competências". */
const COM_BUSCA = 7;

/**
 * O botão "Filtros" das telas do BPO: um painel com os campos à esquerda e, à
 * direita, as opções do campo escolhido, com busca.
 *
 * Nasceu da conferência de 30/09. Os recortes e as competências eram fileiras
 * de pílulas — com três anos de competência são 36 botões para achar um, e
 * ninguém distinguia pílula de filtro de pílula de aba. A regra que ficou: aba
 * troca a tela (`AbasDeLink`); filtro mora aqui, e escolhe-se numa lista com
 * busca, nunca numa fileira de botões.
 *
 * Cada escolha navega na hora, como o filtro de Empresas: a URL continua
 * copiável e o voltar do navegador desfaz. Desde 09/11/2026 sem recarregar a
 * página (`NavegacaoSemRecarregar`): a etiqueta e a marca da opção mudam na
 * hora, e a lista de antes fica esmaecida até a nova chegar. Mudar de filtro volta para a página
 * 1 — ficar na página 5 de um filtro que só tem uma abriria a tela vazia.
 */
export function FiltrosDaTela({
  campos,
  className = "",
  naBarra = false,
  aoLado,
  maximoDeEtiquetas,
  recolherEtiquetas,
}: {
  campos: CampoDeFiltro[];
  className?: string;
  /** Na barra do `CascoDaTabela` (05/10/2026): o painel abre para a esquerda,
   *  preso à ponta direita do botão. Desde 09/11/2026 o botão vem primeiro
   *  também aqui, com as etiquetas à direita dele. */
  naBarra?: boolean;
  /** Outro botão colado ao Filtros, antes das etiquetas (18/11/2026: os
   *  "Filtros salvos" do Controle interno) — fica parado, como o Filtros.
   *  Como função (04/12/2026), recebe o recorte de agora (`RecorteDaBarra`). */
  aoLado?: ReactNode | ((recorte: RecorteDaBarra) => ReactNode);
  /** Quantas etiquetas ficam à vista; o resto vai num "+N", que abre a lista
   *  delas com o "×" (04/12/2026, MEL-1050). Sem isto, todas à vista. */
  maximoDeEtiquetas?: number;
  /** Esconde as etiquetas quando a query visível diz que o `aoLado` já as
   *  mostra (a pílula do filtro salvo aplicado, no Controle interno). */
  recolherEtiquetas?: (query: string) => boolean;
}) {
  const pathname = usePathname();
  const paramsDaUrl = useSearchParams();
  // A escolha aparece na hora (etiqueta, "x", marca da opção), antes de a
  // lista nova chegar; terminada a navegação, vale a URL de novo.
  const [queryVisivel, mostrarQuery] = useOptimistic(paramsDaUrl.toString());
  const params = useMemo(() => new URLSearchParams(queryVisivel), [queryVisivel]);
  const { ir } = useNavegarSemRecarregar();
  const aplicar = (url: string) => ir(url, () => mostrarQuery(url.split("?")[1] ?? ""));
  const [campoAberto, setCampoAberto] = useState(campos[0]?.chave ?? "");
  const [busca, setBusca] = useState("");

  function hrefCom(chave: string, valor: string) {
    const q = new URLSearchParams(params.toString());
    if (valor) q.set(chave, valor);
    else q.delete(chave);
    q.delete("pagina");
    q.delete("page");
    // O cursor das listas do motor SPED carrega os filtros: com outro filtro
    // ele vira `cursor_invalido` (22/10/2026).
    q.delete("cursor");
    // Os cursores com nome (`c_<lista>`) das telas do motor, idem (23/10/2026).
    for (const k of [...q.keys()]) if (k.startsWith("c_")) q.delete(k);
    const s = q.toString();
    return s ? `${pathname}?${s}` : pathname;
  }

  // O valor de cada campo, com o padrão escrito na URL lido como vazio.
  const valor = (c: CampoDeFiltro) => valorDoCampo(c, params.get(c.chave));
  const ativos = campos.filter((c) => valor(c));
  const umSo = campos.length === 1;
  const campo = campos.find((c) => c.chave === campoAberto) ?? campos[0];
  const valorAtual = campo ? valor(campo) : "";

  const opcoesVisiveis = useMemo(() => {
    if (!campo) return [];
    const q = busca.trim().toLowerCase();
    return q ? campo.opcoes.filter((o) => o.label.toLowerCase().includes(q)) : campo.opcoes;
  }, [campo, busca]);

  function hrefSemFiltros() {
    const q = new URLSearchParams(params.toString());
    for (const c of campos) q.delete(c.chave);
    q.delete("pagina");
    q.delete("page");
    q.delete("cursor");
    for (const k of [...q.keys()]) if (k.startsWith("c_")) q.delete(k);
    const s = q.toString();
    return s ? `${pathname}?${s}` : pathname;
  }

  function rotuloDoValor(c: CampoDeFiltro) {
    const v = valor(c);
    if (!v) return c.padrao !== undefined ? (c.opcoes.find((o) => o.value === c.padrao)?.label ?? c.vazioLabel ?? "Todos") : (c.vazioLabel ?? "Todos");
    return c.opcoes.find((o) => o.value === v)?.label ?? v;
  }

  if (campos.length === 0) return null;

  // O que está filtrado fica à vista, com o "x" que tira só aquele. O campo
  // `sempreVisivel` aparece também no padrão, neutro e sem o "x".
  const dados: EtiquetaDoFiltro[] = campos
    .filter((c) => valor(c) || c.sempreVisivel)
    .map((c) => ({ chave: c.chave, rotulo: c.rotulo, valor: rotuloDoValor(c), filtrado: Boolean(valor(c)) }));
  const tirar = (chave: string) => aplicar(hrefCom(chave, ""));
  const recorte: RecorteDaBarra = { etiquetas: dados, query: queryVisivel, tirar, tirarTodos: () => aplicar(hrefSemFiltros()) };
  const recolhidas = recolherEtiquetas?.(queryVisivel) ?? false;
  // Com teto (04/12/2026, MEL-1050), a barra tem tamanho máximo: as primeiras
  // ficam à vista e o resto vai para o "+N".
  const aVista = recolhidas ? [] : maximoDeEtiquetas === undefined ? dados : dados.slice(0, maximoDeEtiquetas);
  const resto = recolhidas ? [] : dados.slice(aVista.length);
  const etiquetas = aVista.map((e) => (
    <span
      key={e.chave}
      className={`inline-flex items-center gap-1 h-7 pl-2.5 rounded-full border text-fs-2 text-fg ${
        e.filtrado ? "pr-1 border-brand/30 bg-brand-subtle" : "pr-2.5 border-border bg-surface-2"
      }`}
    >
      <span className="text-fg-muted">{e.rotulo}:</span>
      <span className="font-medium max-w-[220px] truncate">{e.valor}</span>
      {e.filtrado && (
        <button
          type="button"
          onClick={() => tirar(e.chave)}
          aria-label={`Tirar o filtro de ${e.rotulo.toLowerCase()}`}
          className="inline-flex items-center justify-center w-5 h-5 rounded-full text-fg-muted hover:text-fg hover:bg-surface-hover"
        >
          <X size={12} />
        </button>
      )}
    </span>
  ));
  const mais = resto.length > 0 && (
    <Popover
      align="left"
      width={300}
      aria-label="Os outros filtros"
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-label={`Mais ${resto.length} ${resto.length === 1 ? "filtro" : "filtros"}: ${resto.map((e) => e.rotulo).join(", ")}`}
          className={`inline-flex items-center h-7 px-2.5 rounded-full border border-dashed text-fs-2 font-semibold transition-colors ${
            open ? "border-brand/40 bg-brand-subtle text-fg" : "border-border-strong text-fg-secondary hover:bg-surface-hover hover:text-fg"
          }`}
        >
          +{resto.length}
        </button>
      )}
    >
      {({ close }) => (
        <div className="-m-1 flex flex-col gap-1.5">
          <p className="c41-rotulo px-1">Também no recorte</p>
          <LinhasDosFiltros etiquetas={resto} tirar={(chave) => { close(); tirar(chave); }} />
        </div>
      )}
    </Popover>
  );

  const botao = (
    <FilterButton activeCount={ativos.length} align={naBarra ? "right" : "left"} width={umSo ? 300 : 460} semRolagem>
      {({ close }) => (
        <div className="flex flex-col gap-2 -m-1">
          {/* Altura fixa (09/11/2026): quem dá a altura do painel é a coluna dos
              campos, nunca a lista de opções — trocar de campo não muda o
              tamanho, e o painel não rola. Só a lista rola, com a busca parada
              em cima dela. Antes a lista tinha teto de 210px num painel de
              ~330px (sobrava branco embaixo, com opções escondidas na rolagem),
              e o painel, com teto de 360px, rolava junto e cortava a busca. */}
          <div className={`flex ${umSo ? "" : "min-h-[248px]"}`}>
            {/* Os campos: cada um diz o que está escolhido nele agora. Com um
                campo só (o portal), a coluna não tem o que escolher e some. */}
            <ul className={`w-[150px] flex-shrink-0 border-r border-border pr-2 flex flex-col gap-0.5 ${umSo ? "hidden" : ""}`}>
              {campos.map((c) => {
                const ativo = c.chave === campo?.chave;
                return (
                  <li key={c.chave}>
                    <button
                      type="button"
                      onClick={() => {
                        setCampoAberto(c.chave);
                        setBusca("");
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-md transition-colors ${
                        ativo ? "bg-brand-subtle" : "hover:bg-surface-hover"
                      }`}
                    >
                      <span className={`block text-ui font-medium ${ativo ? "text-brand" : "text-fg"}`}>{c.rotulo}</span>
                      <span
                        className={`block text-micro truncate ${valor(c) ? "text-fg-secondary" : "text-fg-muted"}`}
                      >
                        {rotuloDoValor(c)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {/* As opções do campo escolhido. */}
            {campo && (
              <div className={`flex-1 min-w-0 ${umSo ? "" : "relative"}`}>
                {/* `absolute`: a coluna das opções ocupa a altura que a dos campos
                    deu, sem entrar na conta dela. Com um campo só não há coluna
                    ao lado para dar a altura, e a lista mantém o teto próprio. */}
                <div className={`flex flex-col gap-1.5 ${umSo ? "" : "absolute inset-0 pl-2"}`}>
                  {umSo && (
                    <p className="px-1 c41-rotulo">{campo.rotulo}</p>
                  )}
                  {campo.opcoes.length > COM_BUSCA && (
                    <Input
                      compact
                      autoFocus
                      icon={<Search />}
                      value={busca}
                      onChange={(e) => setBusca(e.target.value)}
                      placeholder={`Buscar ${campo.rotulo.toLowerCase()}…`}
                      aria-label={`Buscar ${campo.rotulo.toLowerCase()}`}
                    />
                  )}
                  {/* `overscroll-contain`: chegar ao fim da lista não passa a
                      rolagem para a página atrás do painel. */}
                  <ul
                    className={`scroll-y overflow-y-auto overscroll-contain flex flex-col gap-0.5 ${
                      umSo ? "max-h-[210px]" : "flex-1 min-h-0"
                    }`}
                    role="listbox"
                    aria-label={campo.rotulo}
                  >
                    {opcoesDoPainel(campo, opcoesVisiveis).map((o) => {
                      const escolhida = o.value === valorAtual;
                      return (
                        <li key={o.value || "__vazio"}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={escolhida}
                            onClick={() => {
                              close();
                              aplicar(hrefCom(campo.chave, escolhida ? "" : o.value));
                            }}
                            className={`w-full flex items-center justify-between gap-2 text-left px-2.5 py-1.5 rounded-md text-ui transition-colors ${
                              escolhida ? "bg-brand-subtle text-brand font-medium" : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
                            }`}
                          >
                            <span className="truncate">{o.label}</span>
                            {escolhida && <Check size={13} className="flex-shrink-0" />}
                          </button>
                        </li>
                      );
                    })}
                    {opcoesVisiveis.length === 0 && (
                      <li className="px-2.5 py-2 text-fs-2 text-fg-muted">Nada encontrado para “{busca}”.</li>
                    )}
                  </ul>
                </div>
              </div>
            )}
          </div>
          {ativos.length > 0 && (
            <div className="flex justify-end border-t border-border pt-2">
              {/* O `Button xs ghost` (07/10/2026), e não uma cópia dele em peso médio. */}
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  close();
                  aplicar(hrefSemFiltros());
                }}
              >
                Limpar filtros
              </Button>
            </div>
          )}
        </div>
      )}
    </FilterButton>
  );

  // O botão vem sempre primeiro, com as etiquetas à direita dele (09/11/2026,
  // pedido do Kauan no Controle interno). Na barra as etiquetas vinham antes
  // do botão, e ele mudava de lugar conforme o que estava filtrado; agora ele
  // fica parado na frente, e o que está filtrado se lê depois dele.
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`.trim()}>
      {botao}
      {typeof aoLado === "function" ? aoLado(recorte) : aoLado}
      {etiquetas}
      {mais}
    </div>
  );
}
