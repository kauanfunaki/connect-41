// O razão próprio do Contábil (18/12/2026, FUN-893): as regras puras do lote
// (partidas dobradas), do histórico padrão, do saldo e da exportação para a
// Domínio. Sem Prisma: a tela confere a diferença D×C enquanto a pessoa digita
// e o servidor confere de novo antes de gravar.
//
// Premissas (o setor Contábil não confirmou; escolhido o mais seguro):
// - Centro de custo e filial são opcionais na partida.
// - O saldo é guardado como débitos menos créditos e mostrado com "D" ou "C",
//   como no razão da Domínio, sem depender da natureza da conta.
// - Na exportação, o lote de um débito e um crédito do mesmo valor sai numa
//   linha só; o de várias partidas sai uma linha por partida (só o débito ou só
//   o crédito), com "S" em "Inicia Lote" na primeira — o mesmo jeito do
//   ConcilPro do Contábil Core. O Cód. Histórico vai vazio e o texto inteiro no
//   Complemento: o código do Connect não é o da tabela de históricos da Domínio.
// - O lote que tem conta sem código reduzido fica fora do arquivo inteiro (meio
//   lote desequilibraria a Domínio), e a tela avisa antes de baixar.

import type { LinhaDaDominio } from "@/lib/financeiro/dominio/planilha";
import { aceitaLancamento, type Natureza } from "./plano";

export const MAX_PARTIDAS = 200;
export const MAX_HISTORICO = 500;

export type PartidaDoLote = {
  contaId: string;
  natureza: Natureza;
  /** Inteiro, em centavos, maior que zero. */
  centavos: number;
  historicoCodigo?: number | null;
  historico: string;
  centroCusto?: string | null;
  filial?: string | null;
};

export type ContaParaLancar = {
  id: string;
  classificacao: string;
  descricao: string;
  analitica: boolean;
  ativa: boolean;
  situacaoDesde?: string | null;
  reduzido: string | null;
};

export type TotaisDoLote = { debitos: number; creditos: number; diferenca: number };

export function totaisDoLote(partidas: readonly Pick<PartidaDoLote, "natureza" | "centavos">[]): TotaisDoLote {
  let debitos = 0;
  let creditos = 0;
  for (const p of partidas) {
    const v = Number.isFinite(p.centavos) ? p.centavos : 0;
    if (p.natureza === "D") debitos += v;
    else creditos += v;
  }
  return { debitos, creditos, diferenca: debitos - creditos };
}

export type ConferenciaDoLote = { ok: true; totais: TotaisDoLote } | { ok: false; erros: string[] };

/** As regras do lote: duas partidas ou mais, débito e crédito, soma D = soma C, conta analítica e ativa na data. */
export function conferirLote(dataKey: string, partidas: readonly PartidaDoLote[], contas: ReadonlyMap<string, ContaParaLancar>): ConferenciaDoLote {
  const erros: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataKey)) erros.push("Informe a data do lote.");
  if (partidas.length < 2) erros.push("O lote precisa de pelo menos duas partidas: um débito e um crédito.");
  if (partidas.length > MAX_PARTIDAS) erros.push(`O lote aceita até ${MAX_PARTIDAS} partidas.`);
  partidas.forEach((p, i) => {
    const n = i + 1;
    if (!Number.isInteger(p.centavos) || p.centavos <= 0) erros.push(`Partida ${n}: o valor deve ser maior que zero.`);
    if (!p.historico.trim()) erros.push(`Partida ${n}: informe o histórico.`);
    else if (p.historico.length > MAX_HISTORICO) erros.push(`Partida ${n}: o histórico passa de ${MAX_HISTORICO} caracteres.`);
    else if (variavelPendente(p.historico)) erros.push(`Partida ${n}: troque ${variavelPendente(p.historico)} no histórico pelo valor.`);
    const conta = contas.get(p.contaId);
    if (!conta) erros.push(`Partida ${n}: escolha a conta.`);
    else if (!conta.analitica) erros.push(`Partida ${n}: ${conta.classificacao} é sintética e não aceita lançamento.`);
    else if (!aceitaLancamento(conta, dataKey)) erros.push(`Partida ${n}: ${conta.classificacao} está inativa nesta data.`);
  });
  const totais = totaisDoLote(partidas);
  if (partidas.length >= 2) {
    if (!partidas.some((p) => p.natureza === "D") || !partidas.some((p) => p.natureza === "C")) erros.push("O lote precisa de ao menos um débito e um crédito.");
    if (totais.diferenca !== 0) erros.push(`A soma dos débitos (${reais(totais.debitos)}) não bate com a dos créditos (${reais(totais.creditos)}).`);
  }
  return erros.length ? { ok: false, erros } : { ok: true, totais };
}

// ─── Histórico padrão ───────────────────────────────────────────────────────

export const VARIAVEIS_DO_HISTORICO = ["data", "mes", "documento", "complemento"] as const;
export type VariaveisDoHistorico = Partial<Record<(typeof VARIAVEIS_DO_HISTORICO)[number], string>>;

/**
 * O texto do histórico com as variáveis trocadas. {data} e {mes} saem da data do lote.
 * Variável sem valor some; com `manter`, fica escrita para a pessoa completar na partida
 * (é assim que a tela preenche o histórico padrão escolhido).
 */
export function aplicarHistorico(texto: string, dataKey: string, variaveis: VariaveisDoHistorico = {}, { manter = false }: { manter?: boolean } = {}): string {
  const [a, m, d] = dataKey.split("-");
  const valores: Record<string, string> = { data: a && m && d ? `${d}/${m}/${a}` : "", mes: a && m ? `${m}/${a}` : "", ...variaveis };
  return texto
    .replace(/\{(\w+)\}/g, (inteiro, nome: string) => {
      if (!(VARIAVEIS_DO_HISTORICO as readonly string[]).includes(nome)) return inteiro;
      const valor = (valores[nome] ?? "").trim();
      return valor || (manter ? inteiro : "");
    })
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** A variável do histórico que ficou sem trocar ("{documento}"), ou null. */
export function variavelPendente(historico: string): string | null {
  const achada = historico.match(/\{(documento|complemento|data|mes)\}/);
  return achada ? achada[0] : null;
}

// ─── Saldo e razão ──────────────────────────────────────────────────────────

/** O saldo como na Domínio: "1.234,56 D" (devedor), "1.234,56 C" (credor), "0,00". */
export function rotuloDoSaldo(centavos: number): string {
  if (centavos === 0) return "0,00";
  return `${reais(Math.abs(centavos))} ${centavos > 0 ? "D" : "C"}`;
}

const DUAS_CASAS = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function reais(centavos: number): string {
  return DUAS_CASAS.format(centavos / 100);
}

export type MovimentoDaConta = {
  loteNumero: number;
  dataKey: string;
  natureza: Natureza;
  centavos: number;
  historico: string;
  /** A outra conta do lote (a única), ou "várias". */
  contrapartida: string;
};
export type LinhaDoRazao = MovimentoDaConta & { saldo: number };

/** O razão de uma conta: o saldo anterior e cada movimento com o saldo corrido (débitos menos créditos). */
export function razaoDaConta(saldoAnterior: number, movimentos: readonly MovimentoDaConta[]): { linhas: LinhaDoRazao[]; debitos: number; creditos: number; saldoFinal: number } {
  const ordenados = [...movimentos].sort((a, b) => (a.dataKey < b.dataKey ? -1 : a.dataKey > b.dataKey ? 1 : a.loteNumero - b.loteNumero));
  let saldo = saldoAnterior;
  let debitos = 0;
  let creditos = 0;
  const linhas = ordenados.map((m) => {
    if (m.natureza === "D") { saldo += m.centavos; debitos += m.centavos; } else { saldo -= m.centavos; creditos += m.centavos; }
    return { ...m, saldo };
  });
  return { linhas, debitos, creditos, saldoFinal: saldo };
}

/** A contrapartida de uma partida no lote: a conta do outro lado, se for uma só. */
export function contrapartidaNoLote(natureza: Natureza, partidas: readonly { natureza: Natureza; conta: string }[]): string {
  const outras = [...new Set(partidas.filter((p) => p.natureza !== natureza).map((p) => p.conta))];
  return outras.length === 1 ? outras[0] : "várias";
}

export type SaldoDaConta = { contaId: string; anterior: number; debitos: number; creditos: number; final: number };

/** O saldo de cada conta no período: anterior (antes do início), débitos e créditos do período e final. */
export function saldosDoPeriodo(anteriores: ReadonlyMap<string, number>, movimentos: readonly { contaId: string; natureza: Natureza; centavos: number }[]): SaldoDaConta[] {
  const porConta = new Map<string, SaldoDaConta>();
  const da = (contaId: string) => {
    let s = porConta.get(contaId);
    if (!s) { s = { contaId, anterior: anteriores.get(contaId) ?? 0, debitos: 0, creditos: 0, final: 0 }; porConta.set(contaId, s); }
    return s;
  };
  for (const contaId of anteriores.keys()) da(contaId);
  for (const m of movimentos) {
    const s = da(m.contaId);
    if (m.natureza === "D") s.debitos += m.centavos;
    else s.creditos += m.centavos;
  }
  for (const s of porConta.values()) s.final = s.anterior + s.debitos - s.creditos;
  return [...porConta.values()];
}

// ─── Exportação para a Domínio ──────────────────────────────────────────────

export type PartidaParaExportar = {
  natureza: Natureza;
  centavos: number;
  historico: string;
  centroCusto?: string | null;
  filial?: string | null;
  conta: { classificacao: string; descricao: string; reduzido: string | null };
};
export type LoteParaExportar = { numero: number; dataKey: string; partidas: PartidaParaExportar[] };

export type ExportacaoDoRazao = {
  linhas: LinhaDaDominio[];
  lotesExportados: number;
  /** Lotes que ficaram fora por conta sem código reduzido. */
  lotesFora: number[];
  /** As contas sem código reduzido usadas no período, com os lotes em que aparecem. */
  semReduzido: { classificacao: string; descricao: string; lotes: number[] }[];
};

/** As linhas do leiaute de importação da Domínio para os lotes do período (ver as premissas no topo). */
export function exportacaoParaADominio(lotes: readonly LoteParaExportar[], codigoFilialPadrao = ""): ExportacaoDoRazao {
  const linhas: LinhaDaDominio[] = [];
  const lotesFora: number[] = [];
  const semReduzido = new Map<string, { classificacao: string; descricao: string; lotes: number[] }>();
  const ordenados = [...lotes].sort((a, b) => (a.dataKey < b.dataKey ? -1 : a.dataKey > b.dataKey ? 1 : a.numero - b.numero));
  for (const lote of ordenados) {
    const faltando = lote.partidas.filter((p) => !p.conta.reduzido);
    if (faltando.length) {
      lotesFora.push(lote.numero);
      for (const p of faltando) {
        const s = semReduzido.get(p.conta.classificacao) ?? { classificacao: p.conta.classificacao, descricao: p.conta.descricao, lotes: [] };
        if (!s.lotes.includes(lote.numero)) s.lotes.push(lote.numero);
        semReduzido.set(p.conta.classificacao, s);
      }
      continue;
    }
    const filial = (p: PartidaParaExportar) => (p.filial ?? "").trim() || codigoFilialPadrao;
    const d = lote.partidas.filter((p) => p.natureza === "D");
    const c = lote.partidas.filter((p) => p.natureza === "C");
    if (d.length === 1 && c.length === 1 && d[0].centavos === c[0].centavos) {
      linhas.push({
        dataKey: lote.dataKey, debito: d[0].conta.reduzido!, credito: c[0].conta.reduzido!, centavos: d[0].centavos,
        codigoHistorico: "", complemento: d[0].historico, codigoFilial: filial(d[0]),
        centroCustoDebito: d[0].centroCusto ?? "", centroCustoCredito: c[0].centroCusto ?? "",
      });
      continue;
    }
    lote.partidas.forEach((p, i) => {
      const debito = p.natureza === "D";
      linhas.push({
        dataKey: lote.dataKey, debito: debito ? p.conta.reduzido! : "", credito: debito ? "" : p.conta.reduzido!, centavos: p.centavos,
        codigoHistorico: "", complemento: p.historico, codigoFilial: filial(p), iniciaLote: i === 0 ? "S" : "",
        centroCustoDebito: debito ? p.centroCusto ?? "" : "", centroCustoCredito: debito ? "" : p.centroCusto ?? "",
      });
    });
  }
  return { linhas, lotesExportados: ordenados.length - lotesFora.length, lotesFora, semReduzido: [...semReduzido.values()] };
}

/** Centavos do texto digitado ("1.234,56", "1234.56", "1234"). Inválido dá NaN. */
export function centavosDoTexto(texto: string): number {
  const t = texto.trim().replace(/\s/g, "").replace(/^R\$/, "");
  if (!t) return NaN;
  const normal = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  if (!/^\d+(\.\d{1,2})?$/.test(normal)) return NaN;
  return Math.round(Number(normal) * 100);
}
