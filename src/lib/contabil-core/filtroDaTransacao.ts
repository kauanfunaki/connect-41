// Os recortes sobre a TRANSAÇÃO que o Extrato e o NEO oferecem (01/12/2026), o `_filtrar_por_transacao`
// do original (`domain/neo/consultas.py`): D/C, período em datas e faixa de valor. Puro: a página lê da
// URL, o servidor monta o `where`.
//
// - A competência e o período se ACUMULAM (o período é um recorte dentro do mês), como lá.
// - O valor é em módulo: o importador grava `valor` positivo e o sinal fica em `dc`; quem procura um
//   débito de R$ 150,00 digita "150".
// - Período ou faixa invertidos não viram lista vazia calada: voltam com a frase do original.

export type FiltroDaTransacao = {
  dc: "D" | "C" | null;
  /** "AAAA-MM-DD", inclusivo. */
  de: string | null;
  ate: string | null;
  /** Decimal com ponto ("1234.56"), zero ou mais. */
  valorMin: string | null;
  valorMax: string | null;
};

export const SEM_FILTRO: FiltroDaTransacao = { dc: null, de: null, ate: null, valorMin: null, valorMax: null };

const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

function dia(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = DIA.exec(v.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]) ? v.trim() : null;
}

/**
 * O valor como o contador digita: "150", "150,5", "1.234,56" ou "1234.56". Devolve o decimal com ponto,
 * ou `null` se não é número (o filtro some, em vez de virar erro na tela).
 */
export function valorDigitado(v: unknown): string | null {
  if (typeof v !== "string") return null;
  let s = v.trim().replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ""); // "1.234" é milhar, não decimal
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return s.replace(/^0+(?=\d)/, "");
}

function comparaDecimal(a: string, b: string): number {
  const [ai, af = ""] = a.split(".");
  const [bi, bf = ""] = b.split(".");
  if (ai.length !== bi.length) return ai.length - bi.length;
  if (ai !== bi) return ai < bi ? -1 : 1;
  const x = af.padEnd(2, "0");
  const y = bf.padEnd(2, "0");
  return x === y ? 0 : x < y ? -1 : 1;
}

/** Lê o filtro da URL (`dc`, `de`, `ate`, `vmin`, `vmax`). `erro` vem quando o período ou a faixa estão invertidos. */
export function lerFiltroDaTransacao(q: { dc?: unknown; de?: unknown; ate?: unknown; vmin?: unknown; vmax?: unknown }): {
  filtro: FiltroDaTransacao;
  erro: string | null;
} {
  const dc = q.dc === "D" || q.dc === "C" ? q.dc : null;
  const filtro: FiltroDaTransacao = { dc, de: dia(q.de), ate: dia(q.ate), valorMin: valorDigitado(q.vmin), valorMax: valorDigitado(q.vmax) };
  let erro: string | null = null;
  if (filtro.de && filtro.ate && filtro.de > filtro.ate) erro = "A data inicial não pode ser maior que a final.";
  else if (filtro.valorMin && filtro.valorMax && comparaDecimal(filtro.valorMin, filtro.valorMax) > 0) erro = "O valor mínimo não pode ser maior que o máximo.";
  return { filtro, erro };
}

/** Se algum recorte está ligado (para mostrar "limpar filtros" e escolher a mensagem de lista vazia). */
export function temFiltro(f: FiltroDaTransacao): boolean {
  return !!(f.dc || f.de || f.ate || f.valorMin || f.valorMax);
}

/** Os parâmetros de URL do filtro, para a paginação e as abas manterem o recorte. */
export function paramsDoFiltro(f: FiltroDaTransacao): Record<string, string> {
  const p: Record<string, string> = {};
  if (f.dc) p.dc = f.dc;
  if (f.de) p.de = f.de;
  if (f.ate) p.ate = f.ate;
  if (f.valorMin) p.vmin = f.valorMin;
  if (f.valorMax) p.vmax = f.valorMax;
  return p;
}

/**
 * O intervalo de datas (UTC, meia-noite) da competência somada ao período: o maior início e o menor fim.
 * `vazio` quando os dois não se cruzam (a resposta honesta é nenhuma linha).
 */
export function intervaloDeDatas(mes: string | null, f: Pick<FiltroDaTransacao, "de" | "ate">): { gte?: Date; lte?: Date; vazio: boolean } {
  let gte: number | undefined;
  let lte: number | undefined;
  if (mes) {
    const [a, m] = mes.split("-").map(Number);
    gte = Date.UTC(a, m - 1, 1);
    lte = Date.UTC(a, m, 0);
  }
  if (f.de) gte = Math.max(gte ?? -Infinity, Date.parse(`${f.de}T00:00:00Z`));
  if (f.ate) lte = Math.min(lte ?? Infinity, Date.parse(`${f.ate}T00:00:00Z`));
  return {
    ...(gte !== undefined ? { gte: new Date(gte) } : {}),
    ...(lte !== undefined ? { lte: new Date(lte) } : {}),
    vazio: gte !== undefined && lte !== undefined && gte > lte,
  };
}
