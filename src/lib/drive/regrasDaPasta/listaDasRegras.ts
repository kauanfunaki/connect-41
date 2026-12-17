// A tela "Regras das pastas" (17/12/2026, FUN-1420) — o que não depende de
// banco: a busca, os filtros e a ordem. São poucas regras por escritório, então
// tudo é feito na memória, sobre as que a pessoa alcança. Puro.

import { DEFINICAO_DO_TIPO, GRUPOS_DE_REGRA, TIPOS_DE_REGRA, ehTipoDeRegra } from "./tipos";

export type RegraNaLista = {
  id: string;
  pastaId: string;
  /** "Fiscal › Notas › 2026". */
  caminho: string;
  empresa: { id: string; nome: string; logoUrl: string | null } | null;
  tipo: string;
  ativa: boolean;
  podeConfigurar: boolean;
  /** O último arquivo que passou por ela. */
  ultimaEm: string | null;
  paraRevisar: number;
};

export const SITUACOES_DA_LISTA = ["ligadas", "desligadas", "revisao"] as const;
export type SituacaoDaLista = (typeof SITUACOES_DA_LISTA)[number];
/** O valor do filtro de empresa para as pastas sem empresa. */
export const DO_ESCRITORIO = "escritorio";

export type FiltroDasRegras = { busca: string; tipo: string | null; empresa: string | null; situacao: SituacaoDaLista | null };

type Parametro = string | string[] | undefined;
const um = (v: Parametro) => (Array.isArray(v) ? v[0] : v)?.trim() ?? "";

export function lerFiltroDasRegras(p: { search?: Parametro; tipo?: Parametro; empresa?: Parametro; situacao?: Parametro }): FiltroDasRegras {
  const tipo = um(p.tipo);
  return {
    busca: um(p.search).slice(0, 100),
    tipo: ehTipoDeRegra(tipo) ? tipo : null,
    empresa: um(p.empresa).slice(0, 64) || null,
    situacao: SITUACOES_DA_LISTA.find((s) => s === um(p.situacao)) ?? null,
  };
}

export const rotuloDoTipo = (tipo: string) => (ehTipoDeRegra(tipo) ? DEFINICAO_DO_TIPO[tipo].rotulo : "Tipo desconhecido");

const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const NA_SITUACAO: Record<SituacaoDaLista, (r: RegraNaLista) => boolean> = {
  ligadas: (r) => r.ativa,
  desligadas: (r) => !r.ativa,
  revisao: (r) => r.paraRevisar > 0,
};

export function filtrarRegras(regras: readonly RegraNaLista[], f: FiltroDasRegras): RegraNaLista[] {
  const palavras = semAcento(f.busca).split(/\s+/).filter(Boolean);
  return regras.filter((r) => {
    if (f.tipo && r.tipo !== f.tipo) return false;
    if (f.empresa && (r.empresa?.id ?? DO_ESCRITORIO) !== f.empresa) return false;
    if (f.situacao && !NA_SITUACAO[f.situacao](r)) return false;
    const onde = semAcento(`${r.empresa?.nome ?? "escritório"} ${r.caminho} ${rotuloDoTipo(r.tipo)}`);
    return palavras.every((p) => onde.includes(p));
  });
}

/** As que pedem revisão primeiro; depois, por empresa e pasta. */
export function ordenarRegras(regras: readonly RegraNaLista[]): RegraNaLista[] {
  return [...regras].sort(
    (a, b) =>
      Number(b.paraRevisar > 0) - Number(a.paraRevisar > 0) ||
      (a.empresa?.nome ?? "").localeCompare(b.empresa?.nome ?? "", "pt-BR", { sensitivity: "base", numeric: true }) ||
      a.caminho.localeCompare(b.caminho, "pt-BR", { sensitivity: "base", numeric: true })
  );
}

/** As abas do filtro, com a contagem de cada uma sobre as regras que já passaram pelos outros filtros. */
export function contarSituacoes(regras: readonly RegraNaLista[], f: FiltroDasRegras) {
  const base = filtrarRegras(regras, { ...f, situacao: null });
  return { todas: base.length, ...Object.fromEntries(SITUACOES_DA_LISTA.map((s) => [s, base.filter(NA_SITUACAO[s]).length])) } as Record<SituacaoDaLista | "todas", number>;
}

/** As opções do filtro de tipo, só os que têm regra, na ordem dos grupos da janela. */
export function tiposComRegra(regras: readonly RegraNaLista[]): { value: string; label: string; n: number }[] {
  const ordem = GRUPOS_DE_REGRA.flatMap((g) => TIPOS_DE_REGRA.filter((t) => DEFINICAO_DO_TIPO[t].grupo === g.codigo));
  return ordem.map((t) => ({ value: t, label: rotuloDoTipo(t), n: regras.filter((r) => r.tipo === t).length })).filter((o) => o.n > 0);
}
