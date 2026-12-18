"use client";

import { isValidElement, useState, type ReactNode } from "react";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { EmptyState } from "@/components/ui/EmptyState";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { Pagination } from "@/components/shared/Pagination";
import { Cartao, CartoesNoCelular, TabelaNoDesktop, TabelaPadrao, TopoDoCartao } from "@/components/shared/ListaResponsiva";

/**
 * A tabela "colunas + linhas" de dado lido (18/12/2026, MEL-1473, lote 3): o
 * cabeçalho, as linhas, a busca nas linhas carregadas, a paginação na memória
 * e o vazio. Eram quatro cascas, uma por módulo — a `TabelaContabil` (busca e
 * páginas de 50 com o "Anterior / Próxima" à mão), a `Tabela` do SPED local
 * (`.c41-tabela` escrita à mão, páginas de 50), a `TabelaFiscal` da prévia
 * (cartões no celular e o "Mostrar mais" de 200) e a `TabelaLivre` do motor
 * (que escolhia entre as duas). Agora as quatro chamam esta.
 *
 * - **Com barra** (`busca` ou `rotulo`): a tabela fica no `CascoDaTabela`, com
 *   a busca à esquerda e a contagem à direita — a receita da lista. O vazio é
 *   filho direto do casco.
 * - **Sem barra**: só a moldura da tabela, para quando ela já está dentro de
 *   um casco, de um `Card` ou de um bloco com título. O vazio sai solto, e é a
 *   moldura de fora que o segura (ou `vazioComMoldura`, quando não há).
 *
 * As células centralizam, como toda tabela do app; a coluna em que toda
 * célula preenchida é número ou valor ganha os algarismos de mesma largura.
 */
export type LinhaDaTabela = {
  id: string;
  celulas: ReactNode[];
  /** A linha aberta no painel ao lado: fundo da marca e `aria-current`. */
  marcada?: boolean;
};

type Props = {
  colunas: ReactNode[];
  linhas: LinhaDaTabela[];
  /** O título do vazio. */
  vazio?: string;
  descricaoVazio?: string;
  iconeDoVazio?: ReactNode;
  /** Sem barra e sem moldura em volta: o vazio ganha a borda da tabela. */
  vazioComMoldura?: boolean;
  /** A busca nas linhas carregadas (o texto de todas as células). Liga a barra. */
  busca?: { placeholder?: string; rotulo?: string; largura?: string };
  /** O nome do item na contagem da barra ("registro", "registros"). Liga a barra. */
  rotulo?: { um: string; varios: string };
  /** Ação da lista inteira, na barra (exportar, período). */
  acoes?: ReactNode;
  /** Linhas por página (padrão 50). */
  porPagina?: number;
  /**
   * `paginas` (padrão): Anterior / Próxima pelo `Pagination`.
   * `mostrar-mais`: desenha `porPagina` linhas e traz o resto de lote em lote,
   * sem tirar as de cima da tela — a fila de decisão (os pagamentos a
   * conferir, até 2000), em que se age linha a linha e a página trocaria as
   * linhas de lugar.
   */
  paginacao?: "paginas" | "mostrar-mais";
  /** A página mora na URL (a lista que pagina pelo endereço). Sem isto, é estado da tela. */
  paginaNoEndereco?: { atual: number; buildHref: (pagina: number) => string };
  /** `cartoes` (padrão): no celular cada linha vira cartão. `rolar`: a tabela rola de lado. */
  noCelular?: "cartoes" | "rolar";
  /** `meio` (padrão) ou `topo`, para célula de várias linhas (o SPED local). */
  alinhamento?: "meio" | "topo";
  /** Quando muda (a busca ou o filtro de fora), a tabela volta à primeira página. */
  chave?: string;
};

const INTEIRO = new Intl.NumberFormat("pt-BR");
const NUMERICO = /^[-+]?(R\$\s?)?[-+]?[\d.,]+\s?%?$/;
function celulaNumerica(c: ReactNode): boolean {
  if (typeof c === "number") return true;
  if (typeof c === "string") return NUMERICO.test(c.trim());
  return isValidElement<{ className?: string }>(c) && /\btabular-nums\b/.test(c.props.className ?? "");
}

/** O texto de uma célula, para a busca: o que o leitor veria, sem as tags. */
export function textoParaBusca(v: ReactNode): string {
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (Array.isArray(v)) return v.map(textoParaBusca).join(" ");
  if (isValidElement<{ children?: ReactNode }>(v)) return textoParaBusca(v.props.children);
  return "";
}

/** As linhas em que alguma célula tem o termo (sem diferença de maiúsculas). */
export function filtrarPelaBusca(linhas: LinhaDaTabela[], termo: string): LinhaDaTabela[] {
  const t = termo.trim().toLocaleLowerCase("pt-BR");
  if (!t) return linhas;
  return linhas.filter((l) => l.celulas.map(textoParaBusca).join(" ").toLocaleLowerCase("pt-BR").includes(t));
}

export function TabelaDeDados({
  colunas,
  linhas: todas,
  vazio = "Nenhum registro neste filtro.",
  descricaoVazio,
  iconeDoVazio = <FileText />,
  vazioComMoldura = false,
  busca,
  rotulo,
  acoes,
  porPagina = 50,
  paginacao = "paginas",
  paginaNoEndereco,
  noCelular = "cartoes",
  alinhamento = "meio",
  chave = "",
}: Props) {
  const [termo, setTermo] = useState("");
  const [paginaLocal, setPaginaLocal] = useState(1);
  const [quantas, setQuantas] = useState(porPagina);
  // A chave de fora mudou (outra busca, outro filtro): volta à primeira página.
  const [chaveVista, setChaveVista] = useState(chave);
  if (chaveVista !== chave) {
    setChaveVista(chave);
    setPaginaLocal(1);
    setQuantas(porPagina);
  }

  const filtradas = busca ? filtrarPelaBusca(todas, termo) : todas;
  const paginas = Math.max(1, Math.ceil(filtradas.length / porPagina));
  const pedida = paginaNoEndereco ? paginaNoEndereco.atual : paginaLocal;
  const pagina = Math.min(paginas, Math.max(1, Math.trunc(pedida) || 1));
  const linhas = paginacao === "mostrar-mais" ? filtradas.slice(0, quantas) : filtradas.slice((pagina - 1) * porPagina, pagina * porPagina);
  const faltam = filtradas.length - linhas.length;

  const comBarra = Boolean(busca || rotulo);
  const vazioDaLista = <EmptyState icon={iconeDoVazio} title={vazio} description={descricaoVazio} />;

  let corpo: ReactNode;
  if (!filtradas.length) {
    corpo = !comBarra && vazioComMoldura ? <div className="rounded-lg border border-border bg-surface">{vazioDaLista}</div> : vazioDaLista;
  } else {
    const numerica = colunas.map((_, i) => {
      const preenchidas = linhas.map((l) => l.celulas[i]).filter((c) => c !== null && c !== undefined && c !== "" && c !== "—" && c !== false);
      return preenchidas.length > 0 && preenchidas.every(celulaNumerica);
    });
    const alinhar = alinhamento === "topo" ? "align-top" : "align-middle";
    const tabela = (
      <table className="w-full">
        <thead>
          <tr>{colunas.map((c, i) => <th key={i} scope="col" className="px-3 align-middle">{c}</th>)}</tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.id} aria-current={l.marcada ? "true" : undefined} className={`border-b border-border-soft${l.marcada ? " bg-brand-subtle" : ""}`}>
              {l.celulas.map((c, i) => <td key={i} className={`px-3 ${alinhar} text-fg ${numerica[i] ? "tabular-nums" : ""}`.trim()}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    );
    const resto = colunas.slice(1);
    corpo = noCelular === "rolar" ? <TabelaPadrao>{tabela}</TabelaPadrao> : <>
      <CartoesNoCelular>
        {linhas.map((l) => <Cartao key={l.id}>
          <TopoDoCartao nome={l.celulas[0]} />
          {/* Rótulo na largura dele e o valor no resto, como uma grade de duas
              colunas — pelo `table` do CSS, que acha a largura do rótulo sem
              medida fixa. O espaço entre as linhas é o `border-spacing`. */}
          {resto.length > 0 && <dl className="table w-full border-separate border-spacing-y-1.5 -mb-1.5 text-ui">
            {resto.map((c, i) => <div key={i} className="table-row">
              <dt className="table-cell whitespace-nowrap pr-3 align-middle text-fg-muted">{c}</dt>
              <dd className="table-cell w-full align-middle wrap-anywhere text-fg">{l.celulas[i + 1]}</dd>
            </div>)}
          </dl>}
        </Cartao>)}
      </CartoesNoCelular>
      <TabelaNoDesktop padrao>{tabela}</TabelaNoDesktop>
    </>;
  }

  const rodape = paginacao === "mostrar-mais"
    ? faltam > 0 && <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
      <p className="text-helper text-fg-muted tabular-nums" aria-live="polite">Mostrando {INTEIRO.format(linhas.length)} de {INTEIRO.format(filtradas.length)} linhas.</p>
      <Button variant="secondary" size="sm" onClick={() => setQuantas((n) => n + porPagina)}>Mostrar mais {INTEIRO.format(Math.min(porPagina, faltam))}</Button>
    </div>
    : paginaNoEndereco
      ? <Pagination page={pagina} totalPages={paginas} buildHref={paginaNoEndereco.buildHref} {...(comBarra ? {} : { total: filtradas.length, rotulo: "registros" })} />
      : <Pagination page={pagina} totalPages={paginas} aoMudar={setPaginaLocal} {...(comBarra ? {} : { total: filtradas.length, rotulo: "registros" })} />;

  if (!comBarra) return <>{corpo}{rodape}</>;
  return <>
    <CascoDaTabela
      contagem={contarItens(filtradas.length, rotulo?.um ?? "registro", rotulo?.varios ?? "registros")}
      busca={busca && <CampoDeBusca
        compact
        value={termo}
        onChange={(e) => { setTermo(e.target.value); setPaginaLocal(1); setQuantas(porPagina); }}
        aria-label={busca.rotulo ?? "Buscar nos registros carregados"}
        placeholder={busca.placeholder ?? "Buscar nesta lista"}
        className={`${busca.largura ?? "w-72"} max-w-full`}
      />}
      acoes={acoes}
    >
      {corpo}
    </CascoDaTabela>
    {rodape}
  </>;
}
