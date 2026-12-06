// O painel do Societário (04/11/2026, lote D dos ajustes de 03/11 — escolha A
// da página de opções): seis números e a fila "O que fazer hoje". Este arquivo
// é a regra da fila, pura e testada; a leitura do banco está em
// ./painelDoSetorServidor.ts.

export type TipoDoItem = "parado" | "exigencia" | "estourado" | "licenca" | "certidao";

export type ItemDaFila = {
  chave: string;
  tipo: TipoDoItem;
  titulo: string;
  detalhe: string;
  /** O selo da linha. */
  selo: string;
  tom: "perigo" | "atencao";
  href: string;
  /** Quanto pesa dentro do tipo: dias parado, dias de atraso, dias até vencer (negativo = vencido). */
  peso: number;
  /** O protocolo, para o "Registrar cobrança" na linha. */
  protocoloId?: string;
  /** Vencido ou vence hoje: sobe para o topo do tipo. */
  urgente?: boolean;
  /**
   * O que os filtros do painel leem (06/12/2026, MEL-1148): o responsável e o
   * tipo do processo, o órgão e a empresa. Ausente quando o item não tem — a
   * licença e a certidão não têm responsável nem tipo de processo.
   */
  responsavel?: Rotulado | null;
  tipoDoProcesso?: Rotulado | null;
  orgao?: Rotulado | null;
  empresa?: Rotulado | null;
};

export type Rotulado = { id: string; nome: string };

// ─── Filtros e recorte (06/12/2026, MEL-1148 — escolha A da página de opções) ─
//
// Os números deixam de levar a outras telas e passam a recortar a lista ali
// mesmo; os filtros (responsável, tipo, órgão e empresa) valem para os números
// e para a lista. O painel abre em "Eu e sem responsável".

/** Os valores especiais do filtro de responsável; o resto é o id da pessoa. */
export const RESPONSAVEL_EU = "eu";
export const RESPONSAVEL_TODOS = "todos";
export const RESPONSAVEL_NENHUM = "nenhum";

export type FiltrosDoPainel = { responsavel: string; tipo: string | null; orgao: string | null; empresa: string | null };

export const ORDEM_DOS_TIPOS: readonly TipoDoItem[] = ["parado", "exigencia", "estourado", "licenca", "certidao"];

export const ROTULO_DO_TIPO: Record<TipoDoItem, string> = {
  parado: "Protocolos parados",
  exigencia: "Exigências em 7 dias",
  estourado: "Processos estourados",
  licenca: "Licenças a renovar",
  certidao: "Certidões positivas",
};

const texto = (v: string | string[] | undefined): string | null => {
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.trim() ? s.trim() : null;
};

/** Os filtros da URL; sem `responsavel`, o padrão "eu". */
export function lerFiltrosDoPainel(p: Record<string, string | string[] | undefined>): FiltrosDoPainel {
  return { responsavel: texto(p.responsavel) ?? RESPONSAVEL_EU, tipo: texto(p.tipo), orgao: texto(p.orgao), empresa: texto(p.empresa) };
}

/** O recorte da lista: um dos números do alto, ou nenhum. */
export function lerRecorte(v: string | string[] | undefined): TipoDoItem | null {
  const s = texto(v);
  return s && (ORDEM_DOS_TIPOS as readonly string[]).includes(s) ? (s as TipoDoItem) : null;
}

/**
 * Os itens que passam nos filtros. "Eu" traz o que está com a pessoa **e** o
 * que não tem responsável: o que é de ninguém, escondido no padrão, não seria
 * visto por ninguém (licença a renovar, certidão positiva, processo sem dono).
 * Tipo, órgão e empresa tiram o item que não tem o campo.
 */
export function filtrarItens(itens: readonly ItemDaFila[], f: FiltrosDoPainel, userId: string | null): ItemDaFila[] {
  return itens.filter((i) => {
    const dono = i.responsavel?.id ?? null;
    if (f.responsavel === RESPONSAVEL_EU) {
      if (dono && dono !== userId) return false;
    } else if (f.responsavel === RESPONSAVEL_NENHUM) {
      if (dono) return false;
    } else if (f.responsavel !== RESPONSAVEL_TODOS && dono !== f.responsavel) return false;
    if (f.tipo && i.tipoDoProcesso?.id !== f.tipo) return false;
    if (f.orgao && i.orgao?.id !== f.orgao) return false;
    if (f.empresa && i.empresa?.id !== f.empresa) return false;
    return true;
  });
}

export function contarPorTipo(itens: readonly ItemDaFila[]): Record<TipoDoItem, number> {
  const n: Record<TipoDoItem, number> = { parado: 0, exigencia: 0, estourado: 0, licenca: 0, certidao: 0 };
  for (const i of itens) n[i.tipo]++;
  return n;
}

/** A lista sem recorte, agrupada por tipo, na ordem dos números; cada grupo na ordem da fila. */
export function agruparPorTipo(itens: readonly ItemDaFila[]): { tipo: TipoDoItem; itens: ItemDaFila[] }[] {
  const ordenados = ordenarFila([...itens]);
  return ORDEM_DOS_TIPOS.map((tipo) => ({ tipo, itens: ordenados.filter((i) => i.tipo === tipo) })).filter((g) => g.itens.length > 0);
}

/** As opções de cada filtro: o que aparece nos itens, em ordem alfabética. */
export function opcoesDosFiltros(itens: readonly ItemDaFila[]): Record<"responsaveis" | "tipos" | "orgaos" | "empresas", Rotulado[]> {
  const juntar = (pegar: (i: ItemDaFila) => Rotulado | null | undefined) => {
    const por = new Map<string, Rotulado>();
    for (const i of itens) {
      const r = pegar(i);
      if (r && !por.has(r.id)) por.set(r.id, r);
    }
    return [...por.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  };
  return {
    responsaveis: juntar((i) => i.responsavel),
    tipos: juntar((i) => i.tipoDoProcesso),
    orgaos: juntar((i) => i.orgao),
    empresas: juntar((i) => i.empresa),
  };
}

/**
 * A ordem da fila (combinada no desenho A): o que está parado no órgão e a
 * exigência que vence hoje ou já venceu primeiro; depois o processo estourado,
 * a exigência da semana, a licença vencida, a certidão positiva e a licença a
 * renovar. Dentro de cada grupo, o mais grave primeiro.
 */
export function ordenarFila(itens: ItemDaFila[]): ItemDaFila[] {
  const grupo = (i: ItemDaFila): number => {
    if (i.tipo === "parado") return 0;
    if (i.tipo === "exigencia") return i.urgente ? 1 : 3;
    if (i.tipo === "estourado") return 2;
    if (i.tipo === "licenca") return i.urgente ? 4 : 6;
    return 5;
  };
  // Parado e estourado: mais dias, antes. Prazo (exigência, licença): vence antes, antes.
  const porPeso = (i: ItemDaFila) => (i.tipo === "parado" || i.tipo === "estourado" ? -i.peso : i.peso);
  return [...itens].sort((a, b) => grupo(a) - grupo(b) || porPeso(a) - porPeso(b) || a.titulo.localeCompare(b.titulo, "pt-BR"));
}

/** "vence em 3 dias", "vence hoje", "venceu há 2 dias". */
export function textoDoPrazoEmDias(dias: number): string {
  if (dias === 0) return "vence hoje";
  if (dias < 0) return `venceu há ${-dias} ${dias === -1 ? "dia" : "dias"}`;
  return `vence em ${dias} ${dias === 1 ? "dia" : "dias"}`;
}
