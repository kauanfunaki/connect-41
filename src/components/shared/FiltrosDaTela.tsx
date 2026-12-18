"use client";

import { useEffect, useMemo, useOptimistic, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Check, Search, X } from "lucide-react";
import { EtiquetaRemovivel } from "@/components/ui/EtiquetaRemovivel";
import { FilterButton } from "@/components/ui/FilterButton";
import { Popover } from "@/components/ui/Popover";
import { Input } from "@/components/ui/Input";
import { CampoData } from "@/components/ui/CampoData";
import { Button } from "@/components/ui/Button";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { useNavegarSemRecarregar } from "@/components/shared/NavegacaoSemRecarregar";
import { VAZIO, useColunasDaTabela, useRegistro } from "@/components/shared/recorteDasColunas";

/** Uma opção do campo. `n` é quantos registros ela tem, à direita do rótulo (07/12/2026, MEL-1206). */
export type OpcaoDeFiltro = { value: string; label: string; n?: number };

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
  /**
   * As opções pedidas ao servidor quando o campo abre no painel (07/12/2026,
   * MEL-1206: era o funil de Contas a pagar e a receber). A lista de
   * fornecedores de um escritório pesaria mais na página que as próprias
   * contas; pedida na hora, só pesa para quem abre o campo. Fica guardada até a
   * URL mudar. Com isto, `opcoes` pode ir vazio.
   */
  carregarOpcoes?: () => Promise<OpcaoDeFiltro[] | { erro: string }>;
  /** O rótulo do valor escolhido enquanto as opções não chegaram (o servidor sabe qual é). */
  rotuloDoValor?: string;
  /**
   * Outros parâmetros que saem quando este muda (07/12/2026, MEL-1214): trocar
   * a raiz no motor do SPED tira o estabelecimento, que era da raiz anterior.
   */
  tambemTira?: string[];
  /**
   * O campo digitado (18/12/2026, MEL-1473, lote 4; era o MEL-1116): `"texto"`
   * (emitente, CNPJ, chave de acesso, faixa de valor), `"data"` (de, até). No
   * painel, à direita, vem o campo no lugar da lista de opções; a etiqueta mostra
   * o que foi digitado (a data em dd/mm/aaaa). Na URL, aplica com Enter ou ao
   * sair do campo; no modo `local`, a cada tecla, como a busca. `opcoes` vai vazio.
   */
  tipo?: "lista" | "texto" | "data";
  /** O exemplo dentro do campo digitado ("Nome ou CNPJ", "0,00"). */
  placeholder?: string;
};

/**
 * O filtro em estado da tela, fora da URL (18/12/2026, MEL-1473, lote 4; era o
 * MEL-1116): o quadro de tarefas, a conciliação do Contábil Core, o banco de
 * questões da Academia. O painel, as etiquetas e o "Limpar filtros" são os
 * mesmos; só muda quem guarda o valor. A chave de cada campo é a do objeto
 * `valores` (o vazio é "sem filtro").
 */
export type FiltroLocal = {
  valores: Record<string, string | undefined>;
  aoMudar: (chave: string, valor: string) => void;
};

/** O valor digitado como sai na etiqueta: a data em dd/mm/aaaa, o resto como veio. */
export function rotuloDoDigitado(tipo: CampoDeFiltro["tipo"], valor: string): string {
  if (tipo === "data") {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  }
  return valor;
}

/**
 * A situação da lista em abas no topo do painel (07/12/2026, Notion 07/12
 * ponto 29, MEL-1206): "Ativas 312 · Inativas 12 · Todas 324", com a contagem
 * de cada uma. Substitui o "12 inativas ocultas · Mostrar todas" ao lado da
 * contagem da barra. A aba de valor vazio é o padrão da tela (sem parâmetro na
 * URL); escolher outra liga o filtro e ganha a etiqueta.
 */
export type SituacaoDaLista = {
  /** Nome do parâmetro na URL. */
  chave: string;
  /** "Situação". */
  rotulo?: string;
  abas: OpcaoDeFiltro[];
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

const NUMERO = new Intl.NumberFormat("pt-BR");

/** O valor "(vazio)" de uma coluna no painel: o vazio do painel é "sem filtro". */
const VAZIO_DA_COLUNA = "\u0000vazio";

/** Um campo como o painel o desenha — o da URL e o da coluna da tabela. */
type CampoDoPainel = {
  chave: string;
  rotulo: string;
  /** `null` enquanto as opções vêm do servidor. */
  opcoes: OpcaoDeFiltro[] | null;
  erro: string | null;
  tentarDeNovo?: () => void;
  /** As opções do painel, com o "sem filtro" no lugar dele. */
  doPainel: (opcoes: OpcaoDeFiltro[]) => OpcaoDeFiltro[];
  valor: string;
  rotuloDoValor: string;
  escolher: (valor: string) => void;
  /** Coluna da tabela: só no computador, como a tabela. */
  daColuna: boolean;
  tipo: "lista" | "texto" | "data";
  placeholder?: string;
};

type Carregado = { consulta: string; opcoes: OpcaoDeFiltro[] } | { consulta: string; erro: string };

/**
 * O botão "Filtros" das telas: um painel com os campos à esquerda e, à
 * direita, as opções do campo escolhido, com busca.
 *
 * Nasceu da conferência de 30/09. Os recortes e as competências eram fileiras
 * de pílulas — com três anos de competência são 36 botões para achar um, e
 * ninguém distinguia pílula de filtro de pílula de aba. A regra que ficou: aba
 * troca a tela (`AbasDeLink`); filtro mora aqui, e escolhe-se numa lista com
 * busca, nunca numa fileira de botões.
 *
 * Desde 07/12/2026 (Notion 07/12, ponto 29, MEL-1206) é o único filtro de
 * tabela: a situação da lista (ativas/inativas/todas) entra em abas no topo do
 * painel (`situacao`), e as colunas filtráveis da tabela de dentro do casco
 * (`FiltroDaColuna`, que perdeu o funil) entram como campos, depois dos da URL.
 *
 * Cada escolha navega na hora, como o filtro de Empresas: a URL continua
 * copiável e o voltar do navegador desfaz. Desde 09/11/2026 sem recarregar a
 * página (`NavegacaoSemRecarregar`): a etiqueta e a marca da opção mudam na
 * hora, e a lista de antes fica esmaecida até a nova chegar. Mudar de filtro volta para a página
 * 1 — ficar na página 5 de um filtro que só tem uma abriria a tela vazia. O
 * campo de coluna filtra as linhas já na tela, sem navegar.
 */
export function FiltrosDaTela({
  campos,
  situacao,
  className = "",
  naBarra = false,
  aoLado,
  maximoDeEtiquetas,
  recolherEtiquetas,
  seNaoHouverPainel = false,
  local,
}: {
  campos: CampoDeFiltro[];
  /** As abas de situação no topo do painel. Ver `SituacaoDaLista`. */
  situacao?: SituacaoDaLista;
  className?: string;
  /** Na barra do `CascoDaTabela` (05/10/2026). Desde 07/12/2026 o botão fica à
   *  esquerda da barra, e o painel abre para a direita, preso à ponta esquerda dele. */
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
  /** O painel que o casco põe sozinho, só com as colunas da tabela: some quando
   *  a tela já pôs o próprio `FiltrosDaTela` no mesmo casco. */
  seNaoHouverPainel?: boolean;
  /** O filtro em estado da tela, sem URL. Ver `FiltroLocal`. */
  local?: FiltroLocal;
}) {
  const pathname = usePathname();
  const paramsDaUrl = useSearchParams();
  // A escolha aparece na hora (etiqueta, "x", marca da opção), antes de a
  // lista nova chegar; terminada a navegação, vale a URL de novo.
  const [queryVisivel, mostrarQuery] = useOptimistic(paramsDaUrl.toString());
  const params = useMemo(() => new URLSearchParams(queryVisivel), [queryVisivel]);
  const { ir } = useNavegarSemRecarregar();
  const aplicar = (url: string) => ir(url, () => mostrarQuery(url.split("?")[1] ?? ""));
  const colunas = useColunasDaTabela();
  // Este painel tem campos próprios: o do casco, só das colunas, não aparece.
  useRegistro(colunas?.registrarPainel, !seNaoHouverPainel);
  const [campoAberto, setCampoAberto] = useState(campos[0]?.chave ?? "");
  const [busca, setBusca] = useState("");
  const [carregados, setCarregados] = useState<Record<string, Carregado>>({});

  // Os valores que pedem as opções ao servidor dependem dos outros filtros,
  // não da página que se vê.
  const semPagina = new URLSearchParams(queryVisivel);
  semPagina.delete("pagina");
  semPagina.delete("page");
  const consulta = semPagina.toString();

  function hrefCom(chave: string, valor: string, tambemTira: string[] = []) {
    const q = new URLSearchParams(params.toString());
    if (valor) q.set(chave, valor);
    else q.delete(chave);
    for (const k of tambemTira) q.delete(k);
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

  function hrefSemFiltros() {
    const q = new URLSearchParams(params.toString());
    for (const c of campos) {
      q.delete(c.chave);
      for (const k of c.tambemTira ?? []) q.delete(k);
    }
    if (situacao) q.delete(situacao.chave);
    q.delete("pagina");
    q.delete("page");
    q.delete("cursor");
    for (const k of [...q.keys()]) if (k.startsWith("c_")) q.delete(k);
    const s = q.toString();
    return s ? `${pathname}?${s}` : pathname;
  }

  function pedirOpcoes(c: CampoDeFiltro) {
    if (!c.carregarOpcoes) return;
    const ja = carregados[c.chave];
    if (ja && ja.consulta === consulta && "opcoes" in ja) return;
    const guardar = (r: Carregado) => setCarregados((atual) => ({ ...atual, [c.chave]: r }));
    c.carregarOpcoes()
      .then((r) => guardar(Array.isArray(r) ? { consulta, opcoes: r } : { consulta, erro: r.erro }))
      .catch(() => guardar({ consulta, erro: "Não deu para carregar as opções. Tente de novo." }));
  }

  // O valor de cada campo, com o padrão escrito na URL lido como vazio.
  const lido = (chave: string) => (local ? (local.valores[chave] ?? null) : params.get(chave));
  const valor = (c: CampoDeFiltro) => valorDoCampo(c, lido(c.chave));
  // Escolher um valor: no modo local, o estado da tela; senão, a URL.
  const mudar = (c: Pick<CampoDeFiltro, "chave" | "tambemTira">, v: string) => {
    if (!local) return aplicar(hrefCom(c.chave, v, c.tambemTira));
    local.aoMudar(c.chave, v);
    for (const k of c.tambemTira ?? []) local.aoMudar(k, "");
  };
  const tirarTodosDaTela = () => {
    if (!local) return aplicar(hrefSemFiltros());
    for (const c of campos) if (lido(c.chave)) mudar(c, "");
    if (situacao && lido(situacao.chave)) local.aoMudar(situacao.chave, "");
  };

  function rotuloDoValor(c: CampoDeFiltro, opcoes: OpcaoDeFiltro[]) {
    const v = valor(c);
    if (!v) return c.padrao !== undefined ? (opcoes.find((o) => o.value === c.padrao)?.label ?? c.vazioLabel ?? "Todos") : (c.vazioLabel ?? "Todos");
    if (c.tipo === "texto" || c.tipo === "data") return rotuloDoDigitado(c.tipo, v);
    return opcoes.find((o) => o.value === v)?.label ?? c.rotuloDoValor ?? v;
  }

  // Os campos da URL e os das colunas da tabela, num formato só.
  const doPainel: CampoDoPainel[] = [
    ...campos.map((c): CampoDoPainel => {
      const carregado = c.carregarOpcoes ? carregados[c.chave] : undefined;
      const atual = carregado && carregado.consulta === consulta ? carregado : undefined;
      const opcoes = !c.carregarOpcoes ? (c.opcoes ?? []) : atual && "opcoes" in atual ? atual.opcoes : null;
      return {
        chave: c.chave,
        rotulo: c.rotulo,
        opcoes,
        erro: atual && "erro" in atual ? atual.erro : null,
        tentarDeNovo: c.carregarOpcoes ? () => pedirOpcoes(c) : undefined,
        doPainel: (o) => opcoesDoPainel(c, o),
        valor: valor(c),
        rotuloDoValor: rotuloDoValor(c, opcoes ?? []),
        escolher: (v) => mudar(c, v),
        daColuna: false,
        tipo: c.tipo ?? "lista",
        placeholder: c.placeholder,
      };
    }),
    ...(colunas?.campos ?? [])
      .filter((c) => !campos.some((u) => u.chave === c.chave))
      .map((c): CampoDoPainel => {
        const opcoes = colunas!.valoresDe(c.chave).map((v) => ({ value: v.valor === VAZIO ? VAZIO_DA_COLUNA : v.valor, label: v.rotulo, n: v.n }));
        const escolhido = colunas!.filtros[c.chave];
        const v = escolhido === undefined ? "" : escolhido === VAZIO ? VAZIO_DA_COLUNA : escolhido;
        return {
          chave: c.chave,
          rotulo: c.rotulo,
          opcoes,
          erro: null,
          doPainel: (o) => [{ value: "", label: "Todos" }, ...o],
          valor: v,
          rotuloDoValor: v ? (opcoes.find((o) => o.value === v)?.label ?? v) : "Todos",
          escolher: (novo) => colunas!.definir(c.chave, novo ? (novo === VAZIO_DA_COLUNA ? VAZIO : novo) : null),
          daColuna: true,
          tipo: "lista",
        };
      }),
  ];

  const campo = doPainel.find((c) => c.chave === campoAberto) ?? doPainel[0];
  const campoDaUrl = campos.find((c) => c.chave === campo?.chave);

  const termo = busca.trim().toLowerCase();
  const opcoesVisiveis = !campo?.opcoes ? [] : termo ? campo.opcoes.filter((o) => o.label.toLowerCase().includes(termo)) : campo.opcoes;

  // A aba da situação: a de valor vazio é o padrão.
  const valorDaSituacao = situacao ? (lido(situacao.chave) ?? "") : "";
  const abaDaSituacao = situacao?.abas.find((a) => a.value === valorDaSituacao) ?? situacao?.abas.find((a) => a.value === "");
  const situacaoLigada = !!situacao && !!abaDaSituacao && abaDaSituacao.value !== "";

  const seco = seNaoHouverPainel && !!colunas?.temPainel;
  if (seco || (doPainel.length === 0 && !situacao)) return null;

  const ativosDaUrl = doPainel.filter((c) => !c.daColuna && c.valor);
  const ativosDaColuna = doPainel.filter((c) => c.daColuna && c.valor);
  const ligados = ativosDaUrl.length + ativosDaColuna.length + (situacaoLigada ? 1 : 0);
  const umSo = doPainel.length === 1;
  const soColunas = doPainel.length > 0 && doPainel.every((c) => c.daColuna) && !situacao;

  // O que está filtrado fica à vista, com o "x" que tira só aquele. O campo
  // `sempreVisivel` aparece também no padrão, neutro e sem o "x".
  const dados: EtiquetaDoFiltro[] = [
    ...(situacao && situacaoLigada ? [{ chave: situacao.chave, rotulo: situacao.rotulo ?? "Situação", valor: abaDaSituacao!.label, filtrado: true }] : []),
    ...campos
      .filter((c) => valor(c) || c.sempreVisivel)
      .map((c) => ({ chave: c.chave, rotulo: c.rotulo, valor: doPainel.find((p) => p.chave === c.chave)!.rotuloDoValor, filtrado: Boolean(valor(c)) })),
  ];
  const tirar = (chave: string) => {
    const c = campos.find((x) => x.chave === chave);
    if (c) mudar(c, "");
    else if (local) local.aoMudar(chave, "");
    else aplicar(hrefCom(chave, ""));
  };
  const recorte: RecorteDaBarra = { etiquetas: dados, query: queryVisivel, tirar, tirarTodos: tirarTodosDaTela };
  const recolhidas = recolherEtiquetas?.(queryVisivel) ?? false;
  // Com teto (04/12/2026, MEL-1050), a barra tem tamanho máximo: as primeiras
  // ficam à vista e o resto vai para o "+N".
  const aVista = recolhidas ? [] : maximoDeEtiquetas === undefined ? dados : dados.slice(0, maximoDeEtiquetas);
  const resto = recolhidas ? [] : dados.slice(aVista.length);
  // A etiqueta do filtro ligado é a peça comum desde 06/12/2026 (D5, MEL-1083).
  const etiquetas = aVista.map((e) => (
    <EtiquetaRemovivel key={e.chave} rotulo={e.rotulo} titulo={e.valor} aoTirar={e.filtrado ? () => tirar(e.chave) : undefined}>
      {e.valor}
    </EtiquetaRemovivel>
  ));
  // As das colunas filtram só a tabela do computador: no celular, nem elas.
  const etiquetasDaColuna = ativosDaColuna.map((c) => (
    <span key={`coluna:${c.chave}`} className="hidden md:contents">
      <EtiquetaRemovivel rotulo={c.rotulo} titulo={c.rotuloDoValor} aoTirar={() => c.escolher("")}>
        {c.rotuloDoValor}
      </EtiquetaRemovivel>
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

  const largura = doPainel.length === 0 ? 300 : umSo ? 300 : 460;

  const botao = (
    <FilterButton activeCount={ligados} align="left" width={largura} semRolagem>
      {({ close }) => (
        <div className="flex flex-col gap-2 -m-1">
          {/* A situação em abas no topo do painel (07/12/2026, MEL-1206), com a
              contagem de cada uma — o desenho da opção A da página de 07/12. */}
          {situacao && abaDaSituacao && (
            <div className={doPainel.length > 0 ? "border-b border-border pb-2" : ""}>
              <SegmentedControl
                larguraCheia
                tone="brand"
                label={situacao.rotulo ?? "Situação"}
                active={abaDaSituacao.value || "__padrao"}
                items={situacao.abas.map((a) => ({ key: a.value || "__padrao", label: a.label, ...(a.n !== undefined ? { contagem: a.n } : {}) }))}
                onChange={(k) => {
                  close();
                  mudar({ chave: situacao.chave }, k === "__padrao" ? "" : k);
                }}
              />
            </div>
          )}
          {/* Altura fixa (09/11/2026): quem dá a altura do painel é a coluna dos
              campos, nunca a lista de opções — trocar de campo não muda o
              tamanho, e o painel não rola. Só a lista rola, com a busca parada
              em cima dela. Antes a lista tinha teto de 210px num painel de
              ~330px (sobrava branco embaixo, com opções escondidas na rolagem),
              e o painel, com teto de 360px, rolava junto e cortava a busca. */}
          {campo && (
            <div className={`flex ${umSo ? "" : "min-h-[248px]"}`}>
              {/* Os campos: cada um diz o que está escolhido nele agora. Com um
                  campo só (o portal), a coluna não tem o que escolher e some. */}
              <ul className={`w-[150px] flex-shrink-0 border-r border-border pr-2 flex flex-col gap-0.5 ${umSo ? "hidden" : ""}`}>
                {doPainel.map((c) => {
                  const ativo = c.chave === campo.chave;
                  return (
                    <li key={c.chave} className={c.daColuna ? "hidden md:block" : undefined}>
                      <button
                        type="button"
                        onClick={() => {
                          setCampoAberto(c.chave);
                          setBusca("");
                          const daUrl = campos.find((u) => u.chave === c.chave);
                          if (daUrl) pedirOpcoes(daUrl);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-md transition-colors ${
                          ativo ? "bg-brand-subtle" : "hover:bg-surface-hover"
                        }`}
                      >
                        <span className={`block text-ui font-medium ${ativo ? "text-brand" : "text-fg"}`}>{c.rotulo}</span>
                        <span className={`block text-micro truncate ${c.valor ? "text-fg-secondary" : "text-fg-muted"}`}>
                          {c.rotuloDoValor}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {/* As opções do campo escolhido. */}
              <div className={`flex-1 min-w-0 ${umSo ? "" : "relative"}`}>
                {campoDaUrl?.carregarOpcoes && <PedirAoAbrir pedir={() => pedirOpcoes(campoDaUrl)} chave={`${campoDaUrl.chave}?${consulta}`} />}
                {/* `absolute`: a coluna das opções ocupa a altura que a dos campos
                    deu, sem entrar na conta dela. Com um campo só não há coluna
                    ao lado para dar a altura, e a lista mantém o teto próprio. */}
                <div className={`flex flex-col gap-1.5 ${umSo ? "" : "absolute inset-0 pl-2"}`}>
                  {umSo && <p className="px-1 c41-rotulo">{campo.rotulo}</p>}
                  {campo.tipo !== "lista" ? (
                    <CampoDigitado
                      key={campo.chave}
                      rotulo={campo.rotulo}
                      tipo={campo.tipo}
                      placeholder={campo.placeholder}
                      valor={campo.valor}
                      aCadaTecla={!!local}
                      aplicar={campo.escolher}
                    />
                  ) : campo.erro ? (
                    <div className="flex flex-col items-start gap-2 px-2 py-2 text-fs-2 text-danger" role="alert">
                      {campo.erro}
                      {campo.tentarDeNovo && (
                        <Button size="xs" variant="secondary" onClick={campo.tentarDeNovo}>
                          Tentar de novo
                        </Button>
                      )}
                    </div>
                  ) : campo.opcoes === null ? (
                    <p className="px-2 py-6 text-center text-fs-2 text-fg-muted" role="status">
                      Carregando as opções…
                    </p>
                  ) : (
                    <>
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
                        {campo.doPainel(opcoesVisiveis).map((o) => {
                          const escolhida = o.value === campo.valor;
                          return (
                            <li key={o.value || "__vazio"}>
                              <button
                                type="button"
                                role="option"
                                aria-selected={escolhida}
                                onClick={() => {
                                  close();
                                  campo.escolher(escolhida ? "" : o.value);
                                }}
                                className={`w-full flex items-center justify-between gap-2 text-left px-2.5 py-1.5 rounded-md text-ui transition-colors ${
                                  escolhida ? "bg-brand-subtle text-brand font-medium" : "text-fg-secondary hover:bg-surface-hover hover:text-fg"
                                }`}
                              >
                                <span className={`truncate ${o.value === VAZIO_DA_COLUNA ? "italic" : ""}`}>{o.label}</span>
                                <span className="flex flex-shrink-0 items-center gap-1.5">
                                  {o.n !== undefined && <span className="text-fs-2 text-fg-muted tabular-nums">{NUMERO.format(o.n)}</span>}
                                  {escolhida && <Check size={13} />}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                        {opcoesVisiveis.length === 0 && busca.trim() && (
                          <li className="px-2.5 py-2 text-fs-2 text-fg-muted">Nada encontrado para “{busca}”.</li>
                        )}
                      </ul>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
          {ligados > 0 && (
            <div className="flex justify-end border-t border-border pt-2">
              {/* O `Button xs ghost` (07/10/2026), e não uma cópia dele em peso médio. */}
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  close();
                  colunas?.limpar();
                  if (ativosDaUrl.length > 0 || situacaoLigada) tirarTodosDaTela();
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
  // fica parado na frente, e o que está filtrado se lê depois dele. Só com
  // colunas da tabela, o botão some no celular, como a tabela.
  return (
    <div className={`${soColunas ? "hidden md:flex" : "flex"} flex-wrap items-center gap-2 ${className}`.trim()} data-na-barra={naBarra || undefined}>
      {botao}
      {typeof aoLado === "function" ? aoLado(recorte) : aoLado}
      {etiquetas}
      {etiquetasDaColuna}
      {mais}
    </div>
  );
}

/** Pede as opções do campo quando ele aparece no painel aberto (e a cada recorte novo). */
function PedirAoAbrir({ pedir, chave }: { pedir: () => void; chave: string }) {
  useEffect(() => {
    pedir();
    // Só quando o campo ou o recorte mudam; `pedir` é recriada a cada renderização.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  return null;
}

/**
 * O campo digitado do painel (`tipo: "texto" | "data"`, MEL-1473, lote 4). Na
 * URL, o valor vai com Enter ou ao sair do campo, para não navegar a cada tecla;
 * no modo local (`aCadaTecla`), filtra enquanto se digita, como a busca.
 */
function CampoDigitado({
  rotulo,
  tipo,
  placeholder,
  valor,
  aCadaTecla,
  aplicar,
}: {
  rotulo: string;
  tipo: "texto" | "data";
  placeholder?: string;
  valor: string;
  aCadaTecla: boolean;
  aplicar: (valor: string) => void;
}) {
  const [texto, setTexto] = useState(valor);
  // A data é escolha, não digitação: vai na hora, na URL ou no estado.
  if (tipo === "data") {
    return (
      <div className="px-1">
        <CampoData compact autoFocus aria-label={rotulo} placeholder={placeholder} value={valor} onChange={(v) => aplicar(v)} />
      </div>
    );
  }
  const enviar = () => {
    if (texto.trim() !== valor) aplicar(texto.trim());
  };
  return (
    <form
      className="flex flex-col gap-1.5 px-1"
      onSubmit={(e) => {
        e.preventDefault();
        enviar();
      }}
    >
      <Input
        compact
        autoFocus
        aria-label={rotulo}
        placeholder={placeholder}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          if (aCadaTecla) aplicar(e.target.value);
        }}
        onBlur={aCadaTecla ? undefined : enviar}
      />
      {!aCadaTecla && <p className="text-fs-2 text-fg-muted">Enter para aplicar.</p>}
    </form>
  );
}
