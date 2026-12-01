// Bases de cálculo personalizadas (01/12/2026, funcionalidade-862).
//
// Como na Domínio (Arquivo › Bases de Cálculo, tipo "Soma de rubricas"): o
// escritório monta uma base somando e subtraindo rubricas do holerite (e, se
// quiser, o total de proventos ou de descontos), e liga a ela uma rubrica que
// se lança em percentual: valor = base × % do lançamento. Exemplos: pensão
// alimentícia sobre o líquido ou sobre o bruto menos INSS e IRRF, adicional
// sobre um grupo de verbas, comissão sobre parte dos proventos.
//
// No mês, a rubrica sobre base se calcula em uma de duas etapas:
// - base só com verbas (sem INSS, IRRF, FGTS nem totais de descontos): logo
//   depois dos lançamentos, antes do INSS — entra nas incidências como
//   qualquer verba;
// - base com os impostos ou com o total de descontos (pensão sobre o
//   líquido): depois do INSS e do IRRF. Na pensão, que deduz da base do IRRF,
//   o IRRF e a pensão dependem um do outro: o motor repete a conta até os dois
//   pararem de mudar (como faz a Domínio).
//
// Puro, sem banco.

/** Os totais que a base pode usar além das rubricas. */
export const TOTAIS = {
  PROVENTOS: "Total de proventos",
  DESCONTOS: "Total de descontos",
} as const;
export type Total = keyof typeof TOTAIS;
export const ehTotal = (v: string): v is Total => v in TOTAIS;

/** Uma parcela da base: o código de uma rubrica (ou um total) e se soma ou subtrai. */
export type TermoDaBase = { codigo: string; sinal: 1 | -1 };

export type BaseDeCalculo = { codigo: string; nome: string; termos: TermoDaBase[] };

/** O que o motor precisa saber de um item do holerite para somar na base. */
type ItemParaBase = { codigo: string; tipo: string; valor: number; papel: string | null };

const r2 = (v: number) => Math.round(v * 100) / 100;
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/**
 * Lê o cadastro: código, nome e os termos ("+010", "-053", "+PROVENTOS"), um
 * por linha ou separados por vírgula; sem sinal, soma.
 */
export function lerBase(e: { codigo: string; nome: string; termos: string }, codigosExistentes: ReadonlySet<string>): { ok: true; base: BaseDeCalculo } | { ok: false; erro: string } {
  const codigo = e.codigo.trim().toUpperCase();
  if (!/^[0-9A-Z]{1,10}$/.test(codigo)) return { ok: false, erro: "Código da base com até 10 letras ou números." };
  const nome = e.nome.trim().slice(0, 120);
  if (nome.length < 3) return { ok: false, erro: "Dê um nome à base (ex.: Base da pensão: líquido)." };
  const termos: TermoDaBase[] = [];
  for (const bruto of e.termos.split(/[\n,;]+/)) {
    const t = bruto.trim().toUpperCase().replace(/\s+/g, "");
    if (!t) continue;
    const sinal: 1 | -1 = t.startsWith("-") ? -1 : 1;
    const cod = t.replace(/^[+-]/, "");
    if (!ehTotal(cod) && !codigosExistentes.has(cod)) return { ok: false, erro: `"${bruto.trim()}": não há rubrica com o código ${cod}. Use o código da rubrica (ex.: +010, -053) ou PROVENTOS / DESCONTOS.` };
    if (termos.some((x) => x.codigo === cod)) return { ok: false, erro: `${cod} aparece duas vezes na base.` };
    termos.push({ codigo: cod, sinal });
  }
  if (termos.length === 0) return { ok: false, erro: "Diga quais rubricas a base soma ou subtrai." };
  return { ok: true, base: { codigo, nome, termos } };
}

/** Os termos da base como texto ("+ 001 Salário − 053 INSS"). */
export function formulaDaBase(base: BaseDeCalculo, nomes: ReadonlyMap<string, string> = new Map()): string {
  return base.termos
    .map((t, i) => `${t.sinal < 0 ? "−" : i === 0 ? "" : "+"} ${t.codigo}${ehTotal(t.codigo) ? ` (${TOTAIS[t.codigo]})` : nomes.get(t.codigo) ? ` ${nomes.get(t.codigo)}` : ""}`.trim())
    .join(" ");
}

/** Os papéis do motor que só existem depois do INSS e do IRRF. */
const PAPEIS_DOS_IMPOSTOS = new Set(["INSS", "IRRF", "FGTS", "PENSAO"]);

/**
 * A base usa algo que só se conhece depois dos impostos (INSS, IRRF, FGTS, a
 * pensão ou o total de descontos)? Então a rubrica sobre ela vai na 2ª etapa.
 */
export function baseDepoisDosImpostos(base: BaseDeCalculo, papelDoCodigo: ReadonlyMap<string, string | null>): boolean {
  return base.termos.some((t) => t.codigo === "DESCONTOS" || PAPEIS_DOS_IMPOSTOS.has(papelDoCodigo.get(t.codigo) ?? ""));
}

/** O valor da base sobre os itens do holerite, com a memória da soma. Base negativa vale zero. */
export function valorDaBase(base: BaseDeCalculo, itens: readonly ItemParaBase[], ignorar: ReadonlySet<string> = new Set()): { valor: number; memoria: string } {
  let total = 0;
  const partes: string[] = [];
  for (const t of base.termos) {
    let v = 0;
    if (t.codigo === "PROVENTOS") v = itens.filter((i) => i.tipo === "PROVENTO").reduce((s, i) => s + i.valor, 0);
    else if (t.codigo === "DESCONTOS") v = itens.filter((i) => i.tipo === "DESCONTO" && !ignorar.has(i.codigo)).reduce((s, i) => s + i.valor, 0);
    else v = itens.filter((i) => i.codigo === t.codigo && !ignorar.has(i.codigo)).reduce((s, i) => s + i.valor, 0);
    v = r2(v);
    total += t.sinal * v;
    partes.push(`${t.sinal < 0 ? "− " : partes.length ? "+ " : ""}${t.codigo} ${reais(v)}`);
  }
  const valor = r2(Math.max(0, total));
  return { valor, memoria: `${base.nome}: ${partes.join(" ")} = ${reais(valor)}` };
}

/** A rubrica sobre a base: base × percentual, com a memória. */
export function valorSobreBase(base: BaseDeCalculo, itens: readonly ItemParaBase[], percentual: number, ignorar?: ReadonlySet<string>): { valor: number; memoria: string } {
  const b = valorDaBase(base, itens, ignorar);
  const valor = r2((b.valor * percentual) / 100);
  return { valor, memoria: `${b.memoria}; × ${percentual.toLocaleString("pt-BR")}% = ${reais(valor)}` };
}

/**
 * A pensão sobre uma base que depende do IRRF, e o IRRF que deduz a pensão:
 * repete a conta até os dois pararem de mudar (no máximo 30 voltas). `irrfCom`
 * dá o IRRF para uma pensão; `baseCom` dá o valor da pensão para um IRRF.
 */
export function resolverPensaoComIrrf(irrfCom: (pensao: number) => number, pensaoCom: (irrf: number) => number): { pensao: number; irrf: number; voltas: number } {
  let pensao = 0;
  let irrf = irrfCom(0);
  for (let volta = 1; volta <= 30; volta++) {
    const novaPensao = r2(pensaoCom(irrf));
    const novoIrrf = r2(irrfCom(novaPensao));
    if (novaPensao === pensao && novoIrrf === irrf) return { pensao, irrf, voltas: volta };
    pensao = novaPensao;
    irrf = novoIrrf;
  }
  return { pensao, irrf, voltas: 30 };
}

/** Lê os termos gravados (Json) da base. */
export function termosGravados(v: unknown): TermoDaBase[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((t): t is { codigo: string; sinal: number } => !!t && typeof t === "object" && typeof (t as { codigo?: unknown }).codigo === "string")
    .map((t) => ({ codigo: t.codigo, sinal: t.sinal < 0 ? -1 : 1 }));
}
