"use client";

import { createContext, useCallback, useContext, useId, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { formatarCompetencia } from "@/lib/format";

/**
 * O recorte das colunas da tabela, no painel do "Filtros" (07/12/2026, Notion
 * 07/12 ponto 29, MEL-1206). Até aqui cada coluna tinha um funil no cabeçalho,
 * com um painel de outro desenho; agora a coluna só diz que é filtrável
 * (`FiltroDaColuna`), e o campo dela aparece no painel comum
 * (`FiltrosDaTela`), junto dos outros filtros, com a mesma etiqueta "×".
 *
 * Filtra as linhas que a tela já trouxe, no navegador, como o funil fazia: o
 * recorte que vai ao servidor (situação, competência, empresa) segue na URL.
 * As opções são em cascata — as de um campo contam só as linhas que passam
 * pelos outros.
 *
 * Quem guarda a escolha é o `RecorteDasColunas`: o `CascoDaTabela` põe um em
 * volta da barra e da tabela, para o painel da barra enxergar as colunas da
 * tabela de dentro. A `TabelaFiltravel` sem casco põe o próprio.
 */

/** O valor de cada coluna filtrável numa linha, pelo nome do campo. Data vai em ISO (AAAA-MM-DD). */
export type ValoresDaLinha = Record<string, string | null | undefined>;
export type LinhaDoFiltro = { id: string; valores: ValoresDaLinha };

export type CampoDaColuna = {
  chave: string;
  rotulo: string;
  /**
   * `data`: o valor vem em ISO, aparece em dd/mm/aaaa e ordena do mais recente
   * para o mais antigo. `competencia`: vem "AAAA-MM", aparece "Out/26" e ordena
   * igual — o "Out/26" como texto saía em ordem alfabética de mês (Ajustes 15/10).
   */
  tipo?: "texto" | "data" | "competencia";
};

/** Um valor oferecido no painel: o que vai no filtro, o que aparece e quantas linhas têm. */
export type ValorDaColuna = { valor: string; rotulo: string; n: number };

/** O que o painel do Filtros precisa saber das colunas. */
export type ColunasDaTabela = {
  campos: CampoDaColuna[];
  /** Um valor por campo; sem o campo, sem filtro. */
  filtros: Record<string, string>;
  valoresDe: (chave: string) => ValorDaColuna[];
  definir: (chave: string, valor: string | null) => void;
  limpar: () => void;
  /** Linhas da tabela e as que passam pelo filtro agora. */
  total: number;
  visiveis: number;
  /** Ids escondidos pelo filtro. */
  ocultas: Set<string>;
  /** Linhas de um dono (uma `TabelaFiltravel`), para o `onLinhasVisiveis`. */
  linhasDe: (dono: string) => LinhaDoFiltro[];
  registrarLinhas: (dono: string, linhas: LinhaDoFiltro[] | null) => void;
  registrarCampos: (dono: string, campos: CampoDaColuna[] | null) => void;
  /** Há um `FiltrosDaTela` com campos próprios no recorte: o painel só das colunas não aparece. */
  temPainel: boolean;
  registrarPainel: (dono: string, presente: boolean | null) => void;
};

const Ctx = createContext<ColunasDaTabela | null>(null);

export const VAZIO = "";

export function valorDe(l: LinhaDoFiltro, chave: string): string {
  return (l.valores[chave] ?? VAZIO).trim();
}

export function passa(l: LinhaDoFiltro, filtros: Record<string, string>, exceto?: string): boolean {
  for (const [chave, aceito] of Object.entries(filtros)) {
    if (chave === exceto) continue;
    if (valorDe(l, chave) !== aceito) return false;
  }
  return true;
}

export function rotuloDoValorDaColuna(v: string, tipo: CampoDaColuna["tipo"]): string {
  if (v === VAZIO) return "(vazio)";
  if (tipo === "data" && /^\d{4}-\d{2}-\d{2}/.test(v)) return `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;
  if (tipo === "competencia" && /^\d{4}-\d{2}$/.test(v)) return formatarCompetencia(v);
  return v;
}

/** Os valores de um campo nas linhas que passam pelos outros filtros (cascata), com a contagem. */
export function valoresDaColuna(linhas: LinhaDoFiltro[], filtros: Record<string, string>, campo: CampoDaColuna): ValorDaColuna[] {
  const contagem = new Map<string, number>();
  for (const l of linhas) {
    if (!passa(l, filtros, campo.chave)) continue;
    const v = valorDe(l, campo.chave);
    contagem.set(v, (contagem.get(v) ?? 0) + 1);
  }
  const todos = [...contagem.entries()].map(([valor, n]) => ({ valor, n, rotulo: rotuloDoValorDaColuna(valor, campo.tipo) }));
  if (campo.tipo === "data" || campo.tipo === "competencia") todos.sort((a, b) => b.valor.localeCompare(a.valor));
  else todos.sort((a, b) => a.valor.localeCompare(b.valor, "pt-BR", { numeric: true, sensitivity: "base" }));
  return todos;
}

/** Guarda a escolha das colunas para a barra e a tabela de dentro. Não desenha nada. */
export function RecorteDasColunas({ children }: { children: ReactNode }) {
  const [linhasPorDono, setLinhasPorDono] = useState<Record<string, LinhaDoFiltro[]>>({});
  const [camposPorDono, setCamposPorDono] = useState<Record<string, CampoDaColuna[]>>({});
  const [paineis, setPaineis] = useState<Record<string, true>>({});
  const [filtros, setFiltros] = useState<Record<string, string>>({});

  const registrarLinhas = useCallback((dono: string, linhas: LinhaDoFiltro[] | null) => {
    setLinhasPorDono((atual) => {
      const novo = { ...atual };
      if (linhas) novo[dono] = linhas;
      else delete novo[dono];
      return novo;
    });
  }, []);
  const registrarCampos = useCallback((dono: string, campos: CampoDaColuna[] | null) => {
    setCamposPorDono((atual) => {
      const novo = { ...atual };
      if (campos) novo[dono] = campos;
      else delete novo[dono];
      return novo;
    });
  }, []);
  const registrarPainel = useCallback((dono: string, valor: boolean | null) => {
    const presente = Boolean(valor);
    setPaineis((atual) => {
      if (presente === Boolean(atual[dono])) return atual;
      const novo = { ...atual };
      if (presente) novo[dono] = true;
      else delete novo[dono];
      return novo;
    });
  }, []);

  const valor = useMemo<ColunasDaTabela>(() => {
    const linhas = Object.values(linhasPorDono).flat();
    // Um campo por chave, na ordem em que as colunas apareceram.
    const vistos = new Set<string>();
    const campos: CampoDaColuna[] = [];
    for (const lista of Object.values(camposPorDono)) {
      for (const c of lista) {
        if (vistos.has(c.chave)) continue;
        vistos.add(c.chave);
        campos.push(c);
      }
    }
    const ocultas = new Set<string>();
    if (Object.keys(filtros).length > 0) for (const l of linhas) if (!passa(l, filtros)) ocultas.add(l.id);
    return {
      campos,
      filtros,
      valoresDe: (chave) => {
        const campo = campos.find((c) => c.chave === chave);
        return campo ? valoresDaColuna(linhas, filtros, campo) : [];
      },
      definir: (chave, v) =>
        setFiltros((atual) => {
          const novo = { ...atual };
          if (v === null) delete novo[chave];
          else novo[chave] = v;
          return novo;
        }),
      limpar: () => setFiltros({}),
      total: linhas.length,
      visiveis: linhas.length - ocultas.size,
      ocultas,
      linhasDe: (dono) => linhasPorDono[dono] ?? [],
      registrarLinhas,
      registrarCampos,
      temPainel: Object.keys(paineis).length > 0,
      registrarPainel,
    };
  }, [linhasPorDono, camposPorDono, paineis, filtros, registrarLinhas, registrarCampos, registrarPainel]);

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

/** As colunas da tabela em volta, ou `null` fora de um recorte. */
export function useColunasDaTabela(): ColunasDaTabela | null {
  return useContext(Ctx);
}

/**
 * Registra no recorte em volta (se houver) algo que muda junto com uma
 * assinatura em texto — as linhas e os campos chegam recriados a cada
 * renderização, e registrar a cada uma faria um laço com o estado do recorte.
 * `useLayoutEffect`: o campo já está no painel antes da primeira pintura.
 */
export function useRegistro<T>(registrar: ((dono: string, v: T | null) => void) | undefined, valor: T): string {
  const dono = useId();
  const assinatura = JSON.stringify(valor);
  useLayoutEffect(() => {
    if (!registrar) return;
    registrar(dono, JSON.parse(assinatura) as T);
    return () => registrar(dono, null);
  }, [registrar, dono, assinatura]);
  return dono;
}

const NUMERO = new Intl.NumberFormat("pt-BR");

/**
 * A contagem da barra do casco com o recorte das colunas: "5 de 40 colaboradores"
 * enquanto um campo de coluna está filtrando, já que a contagem vem do
 * servidor e não sabe do filtro do navegador.
 */
export function ContagemDaLista({ children }: { children: ReactNode }) {
  const colunas = useContext(Ctx);
  const filtrando = !!colunas && Object.keys(colunas.filtros).length > 0 && colunas.total > 0;
  if (!filtrando) return <>{children}</>;
  return (
    <>
      <span className="tabular-nums">{NUMERO.format(colunas.visiveis)}</span> de {children}
    </>
  );
}
