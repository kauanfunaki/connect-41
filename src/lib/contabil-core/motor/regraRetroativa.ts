// Aplicar uma regra aos lançamentos já classificados (09/12/2026, porte do ADR-021 e de
// `domain/regras/retroativa.py` do contabil-core `453cce8`): as partes que não leem o banco, para os testes.
//
// Editar uma regra vale para o que for processado depois, e continua assim. Esta é outra operação: reescrever
// lançamentos que já existem, inclusive de meses fechados, exportados ou entregues. Por isso nunca acontece na
// hora do pedido: o pedido congela a regra e a prévia; quem gere o setor Contábil, que não pode ser quem pediu,
// decide; e só a aprovação, com o termo de responsabilidade aceito, reescreve os lançamentos.

import { dec, soma, texto as textoDec, type Dec } from "./decimal";
import { estrategiaDeMatch } from "./regras";
import { normalizarHistoricoContabil } from "./texto";

/** Acima disto o pedido é recusado: uma aprovação reescreve tudo numa transação de banco. */
export const MAX_LANCAMENTOS_RETROATIVOS = 5000;
/** Linhas listadas na prévia. Os totais sempre contam o conjunto inteiro. */
export const MAX_ITENS_DA_PREVIA = 500;
export const ESTRATEGIA_RETROATIVA = "regra_retroativa";

export const ORIGENS = ["esta_regra", "outra_regra", "favorecido_cliente", "manual", "composicao"] as const;
export type Origem = (typeof ORIGENS)[number];
export const ROTULO_DA_ORIGEM: Record<Origem, string> = {
  esta_regra: "Classificado por esta regra",
  outra_regra: "Classificado por outra regra",
  favorecido_cliente: "Classificado por favorecido/cliente",
  manual: "Classificado manualmente",
  composicao: "Composição (várias contas)",
};

export const TERMO_DE_RESPONSABILIDADE =
  "Declaro que conferi a prévia desta solicitação e autorizo que a regra seja aplicada aos lançamentos já classificados listados nela, " +
  "inclusive aos de períodos que podem ter sido exportados ou entregues. Estou ciente de que esta operação altera lançamentos contábeis " +
  "existentes e assumo a responsabilidade por esta alteração.";

/** A regra como estava no pedido (`snapshot_da_regra`). */
export type RegraCongelada = {
  id: string;
  descricao: string;
  historico: string;
  dc: "D" | "C";
  agenciaId: string | null;
  contaId: string;
  contaCodigo: string | null;
  contaDescricao: string | null;
  manterHistorico: boolean;
  tipo: string;
  ativa: boolean;
};

/** O que muda o resultado da aplicação: a regra editada nesses campos depois do pedido bloqueia a aprovação. */
export function camposQueMudamOResultado(r: RegraCongelada): string {
  return JSON.stringify([r.descricao, r.historico, r.dc, r.agenciaId, r.contaId, r.manterHistorico, r.ativa]);
}

/** Por que a regra não pode ser aplicada ao passado (`_validar_regra_aplicavel`), ou nulo. */
export function recusaDaRegra(r: { ativa: boolean; tipo: string }): string | null {
  if (!r.ativa) return "Regra inativa não pode ser aplicada aos lançamentos.";
  if (r.tipo !== "automatica") return "Só regras automáticas podem ser aplicadas aos lançamentos já feitos.";
  return null;
}

export type PartidaDoAlvo = {
  id: string;
  lancamentoId: string;
  contaId: string;
  dc: string;
  valor: string;
  descricao: string;
  historico: string;
  tipoRegra: string;
  ordemComposicao: number | null;
};

export type TransacaoDoAlvo = { id: string; data: string; valor: string; historico: string; dc: string };

export const historicoDeSaida = (r: RegraCongelada, t: { historico: string }) => (r.manterHistorico ? t.historico : r.descricao);

/** A transação casa com o padrão da regra (a mesma função do motor e da simulação: duas fariam a prévia mentir). */
export const casaComARegra = (r: RegraCongelada, t: { historico: string }) => estrategiaDeMatch(r.historico, t.historico) !== null;

/** O lançamento já está como a regra o deixaria (`_ja_esta_como_a_regra`): não entra na prévia. */
export function jaEstaComoARegra(r: RegraCongelada, t: TransacaoDoAlvo, partidas: readonly PartidaDoAlvo[]): boolean {
  if (partidas.length !== 2 || partidas.some((p) => p.ordemComposicao !== null)) return false;
  const classificacao = partidas.filter((p) => p.dc === r.dc);
  if (classificacao.length !== 1) return false;
  const p = classificacao[0];
  return (
    p.contaId === r.contaId &&
    p.historico === normalizarHistoricoContabil(historicoDeSaida(r, t)) &&
    p.descricao === normalizarHistoricoContabil(r.descricao)
  );
}

/** De onde veio a classificação atual (`_origem`). `decisao` é a última decisão `associada` da transação. */
export function origemDaClassificacao(regraId: string, partidas: readonly PartidaDoAlvo[], decisao: { regraId: string | null; estrategia: string | null } | null): Origem {
  if (partidas.some((p) => p.ordemComposicao !== null) || partidas.length > 2) return "composicao";
  if (decisao?.regraId) return decisao.regraId === regraId ? "esta_regra" : "outra_regra";
  if (decisao?.estrategia === "contraparte") return "favorecido_cliente";
  return "manual";
}

export type Periodo = { de: string | null; ate: string | null };

/** O dia cai num período já exportado (um arquivo gerado com essa competência). */
export const emPeriodoExportado = (dia: string, periodos: readonly Periodo[]) => periodos.some((p) => (p.de === null || p.de <= dia) && (p.ate === null || dia <= p.ate));

export type Alvo = { transacao: TransacaoDoAlvo; partidas: PartidaDoAlvo[]; origem: Origem; exportado: boolean };

export type ItemDaPrevia = { transacaoId: string; data: string; valor: string; historico: string; origem: Origem; contaAtual: string; emPeriodoExportado: boolean };

export type Previa = {
  dataDe: string;
  dataAte: string;
  contaNova: string;
  total: number;
  valorTotal: string;
  semMudanca: number;
  emPeriodoExportado: number;
  porOrigem: Record<Origem, number>;
  porMes: { mes: string; quantidade: number; valor: string }[];
  itens: ItemDaPrevia[];
  itensTruncados: boolean;
};

export const rotuloDaContaDaRegra = (r: RegraCongelada) => `${r.contaCodigo ?? ""} ${r.contaDescricao ?? ""}`.trim();

function contasDaClassificacao(a: Alvo, dc: string, rotulos: ReadonlyMap<string, string>): string {
  const contas = [...new Set(a.partidas.filter((p) => p.dc === dc).map((p) => rotulos.get(p.contaId) ?? p.contaId))];
  return contas.join(" + ") || "—";
}

/** A prévia (`_montar_previa`): por origem, por mês, o que está em período exportado e as primeiras linhas. */
export function montarPrevia(r: RegraCongelada, dataDe: string, dataAte: string, alvos: readonly Alvo[], semMudanca: number, rotulos: ReadonlyMap<string, string>): Previa {
  const porOrigem = Object.fromEntries(ORIGENS.map((o) => [o, 0])) as Record<Origem, number>;
  const porMes = new Map<string, { quantidade: number; valor: Dec }>();
  let exportados = 0;
  let valorTotal = dec("0");
  const itens: ItemDaPrevia[] = [];
  for (const a of alvos) {
    const t = a.transacao;
    porOrigem[a.origem]++;
    const mes = porMes.get(t.data.slice(0, 7)) ?? { quantidade: 0, valor: dec("0") };
    mes.quantidade++;
    mes.valor = soma(mes.valor, dec(t.valor));
    porMes.set(t.data.slice(0, 7), mes);
    valorTotal = soma(valorTotal, dec(t.valor));
    if (a.exportado) exportados++;
    if (itens.length < MAX_ITENS_DA_PREVIA) {
      itens.push({
        transacaoId: t.id,
        data: t.data,
        valor: t.valor,
        historico: t.historico,
        origem: a.origem,
        contaAtual: contasDaClassificacao(a, r.dc, rotulos),
        emPeriodoExportado: a.exportado,
      });
    }
  }
  return {
    dataDe,
    dataAte,
    contaNova: rotuloDaContaDaRegra(r),
    total: alvos.length,
    valorTotal: textoDec(valorTotal),
    semMudanca,
    emPeriodoExportado: exportados,
    porOrigem,
    porMes: [...porMes.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([mes, v]) => ({ mes, quantidade: v.quantidade, valor: textoDec(v.valor) })),
    itens,
    itensTruncados: alvos.length > itens.length,
  };
}

/** A ordem das partidas no "antes" (`sorted(..., key=(ordem_composicao or 0, dc != regra.dc))`). */
export function ordenarPartidas(partidas: PartidaDoAlvo[], dc: string): PartidaDoAlvo[] {
  return [...partidas].sort((a, b) => (a.ordemComposicao ?? 0) - (b.ordemComposicao ?? 0) || Number(a.dc !== dc) - Number(b.dc !== dc));
}
