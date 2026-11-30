// Parâmetros da folha por empresa (30/11/2026, funcionalidade-758).
//
// Como na Domínio (Controle › Parâmetros), o que muda o cálculo de cada
// empresa além da convenção e dos encargos:
// - a data de pagamento da folha (5º dia útil, dia fixo ou último dia útil),
//   que é a data padrão do S-1210 e decide o mês do IRRF;
// - o arredondamento do líquido, que paga a diferença no mês e a desconta no
//   seguinte;
// - o sábado no DSR (dia útil ou descanso, para quem não trabalha no sábado);
// - a desoneração da folha (CPRB), com a reoneração gradual da Lei
//   14.973/2024: a patronal sobre a folha volta aos poucos (5% em 2025, 10% em
//   2026, 15% em 2027 e 20% em 2028) e a CPRB cai na mesma medida (80%, 60% e
//   40% da alíquota), sem patronal sobre o 13º na transição;
// - a empresa centralizadora (matriz que concentra a apuração das filiais do
//   mesmo CNPJ raiz) e os perfis de empresa (os parâmetros como modelo).
//
// Puro, sem banco.

import { r2 } from "@/lib/rescisao/constantes";
import { feriadosNacionais } from "./calendario";
import { lerNumero } from "./entrada";

// ─── Data de pagamento ──────────────────────────────────────────────────────

export const FORMAS_DE_PAGAMENTO: Record<string, string> = {
  QUINTO_UTIL: "5º dia útil do mês seguinte",
  DIA_FIXO: "Dia fixo do mês seguinte",
  ULTIMO_UTIL: "Último dia útil do mês",
};

export type Pagamento = { forma: "QUINTO_UTIL" | "DIA_FIXO" | "ULTIMO_UTIL"; dia: number | null };

export function lerPagamento(forma: string, dia: string): { ok: true; pagamento: Pagamento | null } | { ok: false; erro: string } {
  if (!forma) return { ok: true, pagamento: null };
  if (forma !== "QUINTO_UTIL" && forma !== "DIA_FIXO" && forma !== "ULTIMO_UTIL") return { ok: false, erro: "Escolha a forma de pagamento da folha." };
  if (forma !== "DIA_FIXO") return { ok: true, pagamento: { forma, dia: null } };
  const n = Number(dia);
  if (!Number.isInteger(n) || n < 1 || n > 31) return { ok: false, erro: "Informe o dia do pagamento (1 a 31)." };
  return { ok: true, pagamento: { forma, dia: n } };
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Dia útil para o pagamento de salário (CLT art. 459): segunda a sábado, fora os feriados. */
const ehDiaUtil = (d: Date) => d.getUTCDay() !== 0 && !feriadosNacionais(d.getUTCFullYear()).includes(iso(d));

/**
 * A data de pagamento da folha da competência (ano/mês): o 5º dia útil do mês
 * seguinte; o dia fixo do mês seguinte (o último dia, se o mês for menor; antes,
 * se cair em domingo ou feriado); ou o último dia útil do próprio mês.
 */
export function dataDePagamento(p: Pagamento, ano: number, mes: number): string {
  if (p.forma === "ULTIMO_UTIL") {
    const d = new Date(Date.UTC(ano, mes, 0));
    while (!ehDiaUtil(d)) d.setUTCDate(d.getUTCDate() - 1);
    return iso(d);
  }
  const anoSeg = mes === 12 ? ano + 1 : ano;
  const mesSeg = mes === 12 ? 1 : mes + 1;
  if (p.forma === "QUINTO_UTIL") {
    const d = new Date(Date.UTC(anoSeg, mesSeg - 1, 1));
    let uteis = ehDiaUtil(d) ? 1 : 0;
    while (uteis < 5) {
      d.setUTCDate(d.getUTCDate() + 1);
      if (ehDiaUtil(d)) uteis++;
    }
    return iso(d);
  }
  const ultimo = new Date(Date.UTC(anoSeg, mesSeg, 0)).getUTCDate();
  const d = new Date(Date.UTC(anoSeg, mesSeg - 1, Math.min(p.dia ?? 5, ultimo)));
  while (!ehDiaUtil(d)) d.setUTCDate(d.getUTCDate() - 1);
  return iso(d);
}

// ─── Arredondamento do líquido ──────────────────────────────────────────────

export const PASSOS_DE_ARREDONDAMENTO = [1, 5, 10, 50, 100] as const;

export function lerArredondamento(v: string): { ok: true; passo: number | null } | { ok: false; erro: string } {
  if (!v) return { ok: true, passo: null };
  const n = Number(v);
  if (!(PASSOS_DE_ARREDONDAMENTO as readonly number[]).includes(n)) return { ok: false, erro: "O arredondamento é de R$ 1, 5, 10, 50 ou 100." };
  return { ok: true, passo: n };
}

/** O que falta para o líquido chegar ao próximo múltiplo do passo (zero se já é múltiplo ou se o líquido não é positivo). */
export function arredondamentoDoLiquido(liquido: number, passo: number | null): number {
  if (!passo || liquido <= 0) return 0;
  const centavos = Math.round(liquido * 100);
  const passoEmCentavos = passo * 100;
  const resto = centavos % passoEmCentavos;
  return resto === 0 ? 0 : r2((passoEmCentavos - resto) / 100);
}

// ─── Desoneração da folha (CPRB) ────────────────────────────────────────────

export function lerCprb(v: string): { ok: true; aliquota: number | null } | { ok: false; erro: string } {
  if (!v.trim()) return { ok: true, aliquota: null };
  const n = lerNumero(v);
  if (n === null || n <= 0 || n > 4.5) return { ok: false, erro: "A alíquota da CPRB vai de 0,1% a 4,5% (a do anexo da Lei 12.546/2011 para a atividade)." };
  return { ok: true, aliquota: r2(n) };
}

/** Patronal (art. 22, I, da Lei 8.212) sobre a folha da empresa desonerada no ano: a reoneração gradual da Lei 14.973/2024. */
export function patronalDaDesonerada(ano: number): number {
  if (ano <= 2024) return 0;
  if (ano === 2025) return 5;
  if (ano === 2026) return 10;
  if (ano === 2027) return 15;
  return 20;
}

/** A parte da alíquota da CPRB que vale no ano (100% até 2024, 80%, 60% e 40% na transição, nada a partir de 2028). */
export function fatorDaCprb(ano: number): number {
  if (ano <= 2024) return 1;
  if (ano === 2025) return 0.8;
  if (ano === 2026) return 0.6;
  if (ano === 2027) return 0.4;
  return 0;
}

/** Na transição (até 2027), a desonerada não paga a patronal sobre o 13º. */
export const patronalDoDecimoDaDesonerada = (ano: number) => (ano <= 2027 ? 0 : 20);

export function cprbDoMes(receitaBruta: number, aliquota: number, ano: number): { valor: number; aliquotaEfetiva: number } {
  const aliquotaEfetiva = r2(aliquota * fatorDaCprb(ano) * 100) / 100;
  return { valor: r2((receitaBruta * aliquotaEfetiva) / 100), aliquotaEfetiva };
}

// ─── Empresa centralizadora ─────────────────────────────────────────────────

const digitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

/** A centralizadora é do mesmo CNPJ raiz (8 primeiros dígitos), e não é a própria empresa. */
export function podeCentralizar(empresa: { id: string; cnpj: string | null }, centralizadora: { id: string; cnpj: string | null }): string | null {
  if (empresa.id === centralizadora.id) return "A empresa não centraliza a si mesma.";
  const a = digitos(empresa.cnpj);
  const b = digitos(centralizadora.cnpj);
  if (a.length !== 14 || b.length !== 14) return "A centralização é entre estabelecimentos com CNPJ.";
  if (a.slice(0, 8) !== b.slice(0, 8)) return "A centralizadora precisa ser do mesmo CNPJ raiz (matriz ou filial do mesmo grupo).";
  return null;
}

// ─── Perfis de empresa ──────────────────────────────────────────────────────

/** Os parâmetros que o perfil copia de uma empresa para outra (não leva conta pagadora, SST nem centralização). */
export const CAMPOS_DO_PERFIL = [
  "convencaoId",
  "patronalNoDas",
  "pisSobreFolha",
  "adiantamentoPercentual",
  "adiantamentoDia",
  "ratAliquota",
  "fap",
  "terceirosAliquota",
  "fpas",
  "codTercs",
  "classTrib",
  "pagamentoForma",
  "pagamentoDia",
  "arredondamento",
  "sabadoDescanso",
  "cprbAliquota",
] as const;

export type DadosDoPerfil = Partial<Record<(typeof CAMPOS_DO_PERFIL)[number], string | number | boolean | null>>;

/** Os parâmetros da empresa como dados do perfil (números em vez de Decimal). */
export function dadosDoPerfil(config: Record<string, unknown>): DadosDoPerfil {
  const dados: DadosDoPerfil = {};
  for (const c of CAMPOS_DO_PERFIL) {
    const v = config[c];
    dados[c] = v === undefined || v === null ? null : typeof v === "object" ? Number(v) : (v as string | number | boolean);
  }
  return dados;
}

/** O que o perfil põe na empresa: só os campos conhecidos, sem a convenção que não existe mais. */
export function aplicarPerfil(dados: unknown, convencoesExistentes: ReadonlySet<string>): DadosDoPerfil {
  const d = (dados && typeof dados === "object" ? dados : {}) as Record<string, unknown>;
  const saida: DadosDoPerfil = {};
  for (const c of CAMPOS_DO_PERFIL) {
    if (!(c in d)) continue;
    const v = d[c];
    if (c === "convencaoId" && typeof v === "string" && !convencoesExistentes.has(v)) continue;
    saida[c] = v as string | number | boolean | null;
  }
  return saida;
}
