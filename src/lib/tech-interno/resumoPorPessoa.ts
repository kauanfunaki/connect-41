// O Resumo do Controle interno por pessoa (02/12/2026, melhoria-956 — P7,
// alternativa D: "Resumo por pessoa, com o GitHub dentro"). Os números de
// entrega, o fluxo de agora e a tabela por pessoa vêm das contas do Painel da
// Produtividade, parado desde 09/11 (`entregas.ts`, `produtividade.ts`): aqui
// só se recorta pela pessoa escolhida e pelo time do Tech. Puro e testado.

import { formatarNumero } from "@/lib/format";
import { DIAS_PARADO, resumoDoTime, saudeDoFluxo, type ItemAberto } from "./produtividade";
import type { ChamadoParaEntregas, ItemEntregue, MudancaParaEntregas, PessoaNasEntregas } from "./entregas";
import { PERIODO_PADRAO_DO_RESUMO, ehPeriodoDoResumo, type PeriodoDoResumo } from "./resumo";

/** O valor do filtro de pessoa: "" (todas) ou o id dela. "me" vira o id de quem pede. */
export function lerPessoaDoResumo(valor: unknown, quemPede: string): string | null {
  if (typeof valor !== "string") return null;
  const v = valor.trim();
  if (!v || v === "todas") return null;
  if (v === "me") return quemPede;
  return v.length <= 191 ? v : null;
}

export type NumerosDeEntrega = {
  /** Só a entrega validada e com tamanho pontua (P = 1, M = 3, G = 8). */
  pontos: number;
  entregas: number;
  validadas: number;
  /** Validadas sem tamanho: não somaram pontos. */
  semTamanho: number;
  /** Mediana do ciclo (do primeiro "Em andamento" ao "Concluído"). */
  cicloMedianoDias: number | null;
  /** A mediana do time, ao lado da da pessoa; null quando o recorte já é o time. */
  cicloDoTimeDias: number | null;
  voltasDaValidacao: number;
  /** Itens que dizem ter vindo destas entregas. */
  retrabalho: number;
  chamados: number;
  chamadosNoPrazo: number;
  chamadosReabertos: number;
};

/**
 * Os números de entrega do período, do time ou de uma pessoa. Os chamados do
 * time são os ciclos em que alguém do Tech estava (`doTime`), contados uma vez
 * — o painel antigo contava os do escritório inteiro.
 */
export function numerosDeEntrega(
  entregues: ItemEntregue[],
  ciclos: Pick<ChamadoParaEntregas, "userIds" | "resolvedAt" | "resolutionDueAt" | "cycleNumber">[],
  pessoa: string | null,
  doTime: ReadonlySet<string>
): NumerosDeEntrega {
  const daPessoa = pessoa ? entregues.filter((e) => e.assigneeId === pessoa) : entregues;
  const chamados = ciclos.filter((c) => (pessoa ? c.userIds.includes(pessoa) : c.userIds.some((u) => doTime.has(u))));
  const noPrazo = chamados.filter((c) => c.resolvedAt <= c.resolutionDueAt).length;
  const r = resumoDoTime(daPessoa, { total: chamados.length, noPrazo });
  return {
    pontos: r.pontos,
    entregas: r.entregas,
    validadas: r.validadas,
    semTamanho: daPessoa.filter((e) => e.validado && !e.size).length,
    cicloMedianoDias: r.cicloMedianoDias,
    cicloDoTimeDias: pessoa ? resumoDoTime(entregues, { total: 0, noPrazo: 0 }).cicloMedianoDias : null,
    voltasDaValidacao: daPessoa.reduce((s, e) => s + e.voltasDaValidacao, 0),
    retrabalho: r.retrabalho,
    chamados: r.chamados,
    chamadosNoPrazo: r.chamadosNoPrazo,
    chamadosReabertos: chamados.filter((c) => c.cycleNumber > 1).length,
  };
}

/**
 * As linhas da tabela por pessoa: quem entregou item no período e quem é do
 * Tech. Quem só resolveu chamado e não é do Tech (outro setor atendendo) fica
 * de fora — a tabela é do time.
 */
export function pessoasDoResumo(pessoas: PessoaNasEntregas[], doTime: ReadonlySet<string>): PessoaNasEntregas[] {
  return pessoas.filter((p) => p.entregas > 0 || (p.userId !== null && doTime.has(p.userId)));
}

export type FluxoAgora = {
  pendentes: number;
  emAndamento: number;
  emValidacao: number;
  /** Em andamento ou em validação sem mexer há mais de `DIAS_PARADO` dias. */
  parados: number;
  /** Há quantos dias espera o item mais antigo em validação. */
  validacaoMaisAntigaDias: number | null;
  /** Em aberto sem tamanho; `semTamanhoComecados` já saíram de Pendente. */
  semTamanho: number;
  semTamanhoComecados: number;
  /** Em andamento por pessoa (a tabela do Resumo mostra ao lado das entregas). */
  emAndamentoPorPessoa: Map<string, number>;
};

/** A foto de agora — não depende do período —, do time ou de uma pessoa. */
export function fluxoAgora(abertos: ItemAberto[], mudancas: MudancaParaEntregas[], agora: Date, pessoa: string | null): FluxoAgora {
  const daPessoa = pessoa ? abertos.filter((i) => i.assigneeId === pessoa) : abertos;
  const saude = saudeDoFluxo(daPessoa, mudancas, [], agora);
  const conta = (s: ItemAberto["status"]) => daPessoa.filter((i) => i.status === s).length;
  return {
    pendentes: conta("PENDING"),
    emAndamento: conta("IN_PROGRESS"),
    emValidacao: conta("VALIDATION"),
    parados: saude.parados.total,
    validacaoMaisAntigaDias: saude.esperandoValidacao.maisAntigoDias,
    semTamanho: saude.semTamanho.total,
    semTamanhoComecados: saude.semTamanho.comecados,
    emAndamentoPorPessoa: new Map(saude.emAndamentoPorPessoa.map((p) => [p.chave, p.total])),
  };
}

// ─── Os números em texto (a tela e o PDF do Exportar leem os mesmos) ─────

const plural = (n: number, um: string, varios: string) => `${formatarNumero(n, 0)} ${n === 1 ? um : varios}`;
const dias = (n: number | null) => (n === null ? "—" : `${formatarNumero(n, 1)} dias`);

export type CartaoDoResumo = { chave: string; rotulo: string; valor: string; detalhe: string };

/** Os quatro números de entrega. Com uma pessoa, o ciclo do time vem ao lado e as voltas sobem no lugar do retrabalho. */
export function cartoesDeEntrega(n: NumerosDeEntrega, umaPessoa: boolean): CartaoDoResumo[] {
  return [
    {
      chave: "pontos", rotulo: "Pontos entregues", valor: formatarNumero(n.pontos, 0),
      detalhe: [plural(n.entregas, "concluído", "concluídos"), plural(n.validadas, "validado", "validados"), ...(n.semTamanho ? [`${formatarNumero(n.semTamanho, 0)} sem tamanho`] : [])].join(" · "),
    },
    {
      chave: "ciclo", rotulo: "Ciclo (mediana)", valor: dias(n.cicloMedianoDias),
      detalhe: umaPessoa ? `time: ${dias(n.cicloDoTimeDias)}` : "do Em andamento ao Concluído",
    },
    umaPessoa
      ? { chave: "voltas", rotulo: "Voltas da validação", valor: formatarNumero(n.voltasDaValidacao, 0), detalhe: `${plural(n.retrabalho, "item", "itens")} de retrabalho` }
      : { chave: "retrabalho", rotulo: "Retrabalho", valor: plural(n.retrabalho, "item", "itens"), detalhe: plural(n.voltasDaValidacao, "volta da validação", "voltas da validação") },
    {
      chave: "chamados", rotulo: "Chamados no prazo", valor: n.chamados ? `${formatarNumero(n.chamadosNoPrazo, 0)} de ${formatarNumero(n.chamados, 0)}` : "—",
      detalhe: n.chamados ? plural(n.chamadosReabertos, "reaberto", "reabertos") : "nenhum chamado resolvido",
    },
  ];
}

/** O fluxo de agora, um cartão por situação em aberto e o que falta tamanho. `situacao` é o filtro da lista. */
export function cartoesDoFluxo(f: FluxoAgora): (CartaoDoResumo & { situacao?: "PENDING" | "IN_PROGRESS" | "VALIDATION"; alerta: boolean })[] {
  return [
    { chave: "andamento", situacao: "IN_PROGRESS", rotulo: "Em andamento", valor: formatarNumero(f.emAndamento, 0), alerta: f.parados > 0,
      detalhe: f.parados ? `${plural(f.parados, "parado", "parados")} há mais de ${DIAS_PARADO} dias` : "nenhum parado" },
    { chave: "validacao", situacao: "VALIDATION", rotulo: "Em validação", valor: formatarNumero(f.emValidacao, 0), alerta: (f.validacaoMaisAntigaDias ?? 0) > DIAS_PARADO,
      detalhe: f.validacaoMaisAntigaDias === null ? "nada esperando" : `mais antigo: ${plural(f.validacaoMaisAntigaDias, "dia", "dias")}` },
    { chave: "pendentes", situacao: "PENDING", rotulo: "Pendentes", valor: formatarNumero(f.pendentes, 0), alerta: false, detalhe: "na fila" },
    { chave: "tamanho", rotulo: "Sem tamanho", valor: formatarNumero(f.semTamanho, 0), alerta: f.semTamanhoComecados > 0,
      detalhe: f.semTamanhoComecados ? `${plural(f.semTamanhoComecados, "já começou", "já começaram")} sem tamanho` : "em aberto, sem P, M ou G" },
  ];
}

const DATA_DO_RESUMO = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** O período, a data e a pessoa da tela do Resumo (e do PDF dela): o que não vale cai na semana de hoje e em "todas". */
export function lerTelaDoResumo(params: Record<string, string | string[] | undefined>, hoje: string, quemPede: string): { periodo: PeriodoDoResumo; dataIso: string; pessoa: string | null } {
  const periodo: PeriodoDoResumo = ehPeriodoDoResumo(params.periodo) ? params.periodo : PERIODO_PADRAO_DO_RESUMO;
  const pedida = typeof params.data === "string" && DATA_DO_RESUMO.test(params.data) ? params.data : hoje; // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos — regex sem quantificador aninhado, sem retrocesso exponencial (MEL-1032)
  const dataIso = new Date(`${pedida}T00:00:00Z`).toISOString().slice(0, 10) === pedida ? pedida : hoje;
  return { periodo, dataIso, pessoa: lerPessoaDoResumo(params.pessoa, quemPede) };
}
