// O imobilizado do Contábil (18/12/2026, FUN-1469): a depreciação mensal dos
// bens de uma empresa, o lançamento do mês no leiaute de importação da Domínio
// e o relatório por conta. Puro (sem banco): o servidor lê os bens e entrega
// aqui; os testes conferem as contas sem tela.
//
// Premissas (o Contábil não respondeu; escolhido o padrão mais seguro):
// - Depreciação linear, em centavos, começando no mês SEGUINTE ao da aquisição
//   (o bem entra em uso no mês da compra; o primeiro mês cheio é o seguinte).
// - A baixa para a depreciação a partir do mês seguinte ao da baixa: o mês da
//   baixa ainda deprecia.
// - Nunca passa do valor do bem: o acumulado é min(valor, valor × taxa × meses / 1.200),
//   arredondado ao centavo; o mês é a diferença entre dois acumulados, então a
//   soma dos meses bate com o acumulado, sem sobra de arredondamento.
// - A taxa sugerida é a da IN RFB 1.700/2017, Anexo III, para as categorias
//   mais comuns, e é editável em cada bem (`taxaAnual`).

import type { LinhaDaDominio } from "@/lib/financeiro/dominio/planilha";

export const MODULO_IMOBILIZADO = "contabil_imobilizado";

/** As categorias com a taxa anual sugerida (IN RFB 1.700/2017, Anexo III). "outro" não sugere taxa. */
export const CATEGORIAS_DO_IMOBILIZADO = [
  { chave: "edificacoes", rotulo: "Edificações", taxa: 4 },
  { chave: "maquinas", rotulo: "Máquinas e equipamentos", taxa: 10 },
  { chave: "moveis", rotulo: "Móveis e utensílios", taxa: 10 },
  { chave: "veiculos", rotulo: "Veículos", taxa: 20 },
  { chave: "computadores", rotulo: "Computadores e periféricos", taxa: 20 },
  { chave: "instalacoes", rotulo: "Instalações", taxa: 10 },
  { chave: "outro", rotulo: "Outro", taxa: null },
] as const;

export type CategoriaDoImobilizado = (typeof CATEGORIAS_DO_IMOBILIZADO)[number]["chave"];

export function taxaSugerida(categoria: string): number | null {
  return CATEGORIAS_DO_IMOBILIZADO.find((c) => c.chave === categoria)?.taxa ?? null;
}

export function rotuloDaCategoria(categoria: string): string {
  return CATEGORIAS_DO_IMOBILIZADO.find((c) => c.chave === categoria)?.rotulo ?? categoria;
}

/** O bem como as contas leem: datas "AAAA-MM-DD", valor em centavos e taxa em porcento. */
export type BemParaDepreciar = {
  id: string;
  descricao: string;
  categoria: string;
  contaBem: string;
  contaDepreciacao: string;
  contaDespesa: string;
  dataAquisicao: string;
  valorCentavos: number;
  taxaAnual: number;
  dataBaixa: string | null;
};

/** "AAAA-MM" → índice do mês (ano × 12 + mês − 1). */
function indiceDoMes(competencia: string): number {
  const [a, m] = competencia.split("-").map(Number);
  return a * 12 + (m - 1);
}

export function competenciaValida(texto: string | null | undefined): string | null {
  return texto && /^\d{4}-(0[1-9]|1[0-2])$/.test(texto) ? texto : null;
}

/** Quantos meses o bem depreciou até o fim da competência (inclusive). */
export function mesesDepreciados(bem: Pick<BemParaDepreciar, "dataAquisicao" | "dataBaixa">, competencia: string): number {
  const aquisicao = indiceDoMes(bem.dataAquisicao.slice(0, 7));
  let meses = indiceDoMes(competencia) - aquisicao;
  if (bem.dataBaixa) meses = Math.min(meses, indiceDoMes(bem.dataBaixa.slice(0, 7)) - aquisicao);
  return Math.max(0, meses);
}

/** A depreciação acumulada até o fim da competência, em centavos — nunca acima do valor do bem. */
export function acumuladaAte(bem: BemParaDepreciar, competencia: string): number {
  const meses = mesesDepreciados(bem, competencia);
  if (meses === 0 || bem.taxaAnual <= 0) return 0;
  return Math.min(bem.valorCentavos, Math.round((bem.valorCentavos * bem.taxaAnual * meses) / 1200));
}

/** A competência anterior ("2026-01" → "2025-12"). */
export function competenciaAnterior(competencia: string): string {
  const i = indiceDoMes(competencia) - 1;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

/** A depreciação do mês, em centavos. */
export function depreciacaoDoMes(bem: BemParaDepreciar, competencia: string): number {
  return acumuladaAte(bem, competencia) - acumuladaAte(bem, competenciaAnterior(competencia));
}

/** O bem existe na competência: adquirido até o fim dela e sem baixa antes dela. */
export function bemNaCompetencia(bem: Pick<BemParaDepreciar, "dataAquisicao" | "dataBaixa">, competencia: string): boolean {
  if (indiceDoMes(bem.dataAquisicao.slice(0, 7)) > indiceDoMes(competencia)) return false;
  return !bem.dataBaixa || indiceDoMes(bem.dataBaixa.slice(0, 7)) >= indiceDoMes(competencia);
}

/** O último dia da competência, "AAAA-MM-DD". */
export function ultimoDiaDoMes(competencia: string): string {
  const [a, m] = competencia.split("-").map(Number);
  const dia = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${competencia}-${String(dia).padStart(2, "0")}`;
}

/**
 * O lançamento do mês: uma partida por bem com depreciação (D despesa / C
 * depreciação acumulada), no último dia da competência, no leiaute que o
 * Connect já gera para a Domínio (`xlsxDaDominio`/`txtDaDominio`).
 */
export function lancamentosDoMes(bens: readonly BemParaDepreciar[], competencia: string, codigoFilial: string): LinhaDaDominio[] {
  const data = ultimoDiaDoMes(competencia);
  const [ano, mes] = competencia.split("-");
  return bens
    .map((b) => ({ b, valor: depreciacaoDoMes(b, competencia) }))
    .filter((x) => x.valor > 0)
    .map(({ b, valor }) => ({
      dataKey: data,
      debito: b.contaDespesa,
      credito: b.contaDepreciacao,
      centavos: valor,
      codigoHistorico: "",
      complemento: `Depreciação ${mes}/${ano} - ${b.descricao}`.slice(0, 200),
      codigoFilial,
    }));
}

export type LinhaDoRelatorio = {
  contaBem: string;
  bens: number;
  valorCentavos: number;
  acumuladaCentavos: number;
  doMesCentavos: number;
  residualCentavos: number;
};

/** O relatório do imobilizado por conta do bem, na competência: só os bens que existem nela. */
export function relatorioPorConta(bens: readonly BemParaDepreciar[], competencia: string): { linhas: LinhaDoRelatorio[]; total: LinhaDoRelatorio } {
  const porConta = new Map<string, LinhaDoRelatorio>();
  const total: LinhaDoRelatorio = { contaBem: "Total", bens: 0, valorCentavos: 0, acumuladaCentavos: 0, doMesCentavos: 0, residualCentavos: 0 };
  for (const b of bens) {
    if (!bemNaCompetencia(b, competencia)) continue;
    const linha = porConta.get(b.contaBem) ?? { contaBem: b.contaBem, bens: 0, valorCentavos: 0, acumuladaCentavos: 0, doMesCentavos: 0, residualCentavos: 0 };
    const acumulada = acumuladaAte(b, competencia);
    const doMes = depreciacaoDoMes(b, competencia);
    for (const alvo of [linha, total]) {
      alvo.bens += 1;
      alvo.valorCentavos += b.valorCentavos;
      alvo.acumuladaCentavos += acumulada;
      alvo.doMesCentavos += doMes;
      alvo.residualCentavos += b.valorCentavos - acumulada;
    }
    porConta.set(b.contaBem, linha);
  }
  return { linhas: [...porConta.values()].sort((a, b) => a.contaBem.localeCompare(b.contaBem, "pt-BR", { numeric: true })), total };
}

/** A taxa digitada ("10", "10,5"), entre 0 e 100; `null` quando não é número. */
export function taxaDeTexto(texto: string | null | undefined): number | null {
  const t = (texto ?? "").trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n >= 0 && n <= 100 ? n : null;
}
