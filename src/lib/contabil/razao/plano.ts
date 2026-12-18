// O plano de contas único da empresa (18/12/2026, MEL-894): as regras puras da
// máscara, do nível, da natureza e da carga do plano exportado da Domínio. O
// plano mora na empresa base (a matriz, como o de-para) e é a fonte do razão
// próprio. Sem Prisma: a tela (cliente) e o servidor usam.
//
// Premissas (o setor Contábil não confirmou; escolhido o mais seguro):
// - A máscara é a do plano da Domínio, em grupos de "9" separados por ponto
//   ("9.9.9.99.9999"). Sem máscara gravada, a primeira carga deduz a máscara
//   pelo maior tamanho de cada grupo das classificações do arquivo.
// - A natureza que a Domínio não exporta sai pelo grupo: 1 (Ativo) devedora,
//   2 (Passivo e PL) credora, e nos demais a conta de receita é credora e o
//   resto devedora. A pessoa corrige na tela; a carga seguinte não desfaz.

import type { ContaLida } from "@/lib/contabil/plano";

export type Natureza = "D" | "C";

export const MASCARA_PADRAO = "9.9.9.99.9999";
export const ROTULO_DA_NATUREZA: Record<Natureza, string> = { D: "Devedora", C: "Credora" };

/** Os tamanhos dos grupos da máscara: "9.9.9.99.9999" → [1, 1, 1, 2, 4]. */
export function gruposDaMascara(mascara: string): number[] {
  return mascara.split(".").map((g) => g.length);
}

/** Grupos de "9" separados por ponto, até 10 grupos e 30 dígitos. */
export function mascaraValida(mascara: string): boolean {
  if (!/^9+(\.9+){0,9}$/.test(mascara)) return false;
  return gruposDaMascara(mascara).reduce((s, n) => s + n, 0) <= 30;
}

export type ConferenciaDaClassificacao = { ok: true; nivel: number } | { ok: false; erro: string };

/** A classificação cabe na máscara: cada grupo só com dígitos e no tamanho do grupo da máscara. */
export function conferirClassificacao(classificacao: string, mascara: string): ConferenciaDaClassificacao {
  const partes = classificacao.trim().split(".");
  const grupos = gruposDaMascara(mascara);
  if (!classificacao.trim() || partes.some((p) => !/^\d+$/.test(p))) return { ok: false, erro: "A classificação leva só números separados por ponto." };
  if (partes.length > grupos.length) return { ok: false, erro: `A classificação tem mais níveis que a máscara (${mascara}).` };
  const fora = partes.findIndex((p, i) => p.length !== grupos[i]);
  if (fora >= 0) return { ok: false, erro: `O ${fora + 1}º nível da classificação deve ter ${grupos[fora]} dígito${grupos[fora] > 1 ? "s" : ""} (${mascara}).` };
  return { ok: true, nivel: partes.length };
}

/** Os dígitos digitados sem ponto viram a classificação pela máscara: "11101" → "1.1.1.01". */
export function aplicarMascara(texto: string, mascara: string): string {
  if (texto.includes(".")) return texto.trim();
  const digitos = texto.replace(/\D/g, "");
  const partes: string[] = [];
  let i = 0;
  for (const n of gruposDaMascara(mascara)) {
    if (i >= digitos.length) break;
    partes.push(digitos.slice(i, i + n));
    i += n;
  }
  return partes.join(".");
}

export function nivelDaClassificacao(classificacao: string): number {
  return classificacao.split(".").length;
}

/** A classificação da conta de cima: "1.1.1.01" → "1.1.1"; a do 1º nível não tem. */
export function paiDaClassificacao(classificacao: string): string | null {
  const partes = classificacao.split(".");
  return partes.length > 1 ? partes.slice(0, -1).join(".") : null;
}

/** A máscara que cabe em todas as classificações: o maior tamanho de cada grupo. */
export function mascaraDasClassificacoes(classificacoes: readonly string[]): string {
  const tamanhos: number[] = [];
  for (const c of classificacoes) c.split(".").forEach((p, i) => { tamanhos[i] = Math.max(tamanhos[i] ?? 0, p.length); });
  return tamanhos.length ? tamanhos.map((n) => "9".repeat(Math.max(1, n))).join(".") : MASCARA_PADRAO;
}

/** A natureza pelo grupo da conta (ver as premissas no topo). */
export function naturezaPadrao(classificacao: string, descricao: string): Natureza {
  const grupo = classificacao.trim().split(".")[0];
  if (grupo === "1") return "D";
  if (grupo === "2") return "C";
  return /^\s*(\(?[-+]?\)?\s*)?receitas?\b/i.test(descricao) ? "C" : "D";
}

/** Uma conta pronta para gravar no plano único. */
export type ContaDoPlanoUnico = {
  classificacao: string;
  reduzido: string | null;
  descricao: string;
  analitica: boolean;
  natureza: Natureza;
  nivel: number;
};

export type CargaDoPlano = {
  mascara: string;
  contas: ContaDoPlanoUnico[];
  /** Classificações que não cabem na máscara, com o motivo. Ficam de fora. */
  recusadas: { classificacao: string; erro: string }[];
  /** Reduzidos repetidos no arquivo: a segunda conta fica sem reduzido. */
  reduzidosRepetidos: string[];
};

/**
 * O plano lido da planilha da Domínio (o leitor do de-para, `lerPlanoDeContas`),
 * pronto para o plano único. Com `mascara`, confere contra ela; sem, deduz.
 */
export function cargaDoPlano(lidas: readonly ContaLida[], mascara?: string | null): CargaDoPlano {
  const usada = mascara && mascaraValida(mascara) ? mascara : mascaraDasClassificacoes(lidas.map((c) => c.classificacao));
  const contas: ContaDoPlanoUnico[] = [];
  const recusadas: CargaDoPlano["recusadas"] = [];
  const reduzidos = new Set<string>();
  const repetidos: string[] = [];
  const vistas = new Set<string>();
  for (const c of lidas) {
    const conferida = conferirClassificacao(c.classificacao, usada);
    if (!conferida.ok) { recusadas.push({ classificacao: c.classificacao, erro: conferida.erro }); continue; }
    if (vistas.has(c.classificacao)) continue;
    vistas.add(c.classificacao);
    let reduzido: string | null = c.reduzido || null;
    if (reduzido && reduzidos.has(reduzido)) { repetidos.push(reduzido); reduzido = null; }
    if (reduzido) reduzidos.add(reduzido);
    contas.push({ classificacao: c.classificacao, reduzido, descricao: c.nome, analitica: c.analitica, natureza: naturezaPadrao(c.classificacao, c.nome), nivel: conferida.nivel });
  }
  return { mascara: usada, contas: contas.sort((a, b) => compararClassificacao(a.classificacao, b.classificacao)), recusadas, reduzidosRepetidos: repetidos };
}

/** Ordem do plano: grupo a grupo, pelo número ("1.10" depois de "1.9"). */
export function compararClassificacao(a: string, b: string): number {
  const pa = a.split(".");
  const pb = b.split(".");
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if (pa[i] === undefined) return -1;
    if (pb[i] === undefined) return 1;
    const d = Number(pa[i]) - Number(pb[i]);
    if (d) return d;
  }
  return 0;
}

/** A conta que aceita lançamento: analítica e ativa na data (a data "a partir de" vale para a situação). */
export function aceitaLancamento(conta: { analitica: boolean; ativa: boolean; situacaoDesde?: string | null }, dataKey: string): boolean {
  if (!conta.analitica) return false;
  const desde = conta.situacaoDesde ?? null;
  if (conta.ativa) return !desde || dataKey >= desde;
  // Inativa a partir de uma data: antes dela ainda aceita (lançamento retroativo do período em que valia).
  return !!desde && dataKey < desde;
}
