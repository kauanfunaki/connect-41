// Contribuições em abas (04/12/2026, MIG-1056, fase 3, desenho B). Puro.
//
// O grupo Contribuições do SPED Generator vira uma área com quatro abas, na
// ordem de lá: Parâmetros e ajustes, Fechamento, Demonstrativo e SPED
// Contribuições. As fontes moram em lugares diferentes — o motor (Parâmetros e
// ajustes, Demonstrativo), a etapa local do Fechamento e o Gerar SPED com a
// obrigação PIS e COFINS —, então as abas são links entre as rotas que já
// existem, com o mesmo cabeçalho e a mesma faixa. O menu do Fiscal aponta para
// os mesmos endereços (`menuDoFiscal`).

import type { StatusDaTarefa } from "@/lib/robo/tarefas";

export const ABAS_DE_CONTRIBUICOES = [
  { chave: "parametros", rotulo: "Parâmetros e ajustes", modulo: "fiscal_contribuicoes", href: "/sped-fiscal/motor/contribuicoes", motor: true },
  { chave: "fechamento", rotulo: "Fechamento", modulo: "fiscal_fechamento", href: "/sped-fiscal/fechamento", motor: false },
  { chave: "demonstrativo", rotulo: "Demonstrativo", modulo: "fiscal_contribuicoes", href: "/sped-fiscal/motor/contribuicoes?aba=demonstrativo", motor: true },
  // "Gerar arquivo" era "SPED Contribuições" (06/12/2026, Ajustes Connect ponto 20): o nome diz o que a aba faz.
  { chave: "sped", rotulo: "Gerar arquivo", modulo: "fiscal_operacao", href: "/sped-fiscal/gerar?obrigacao=contribuicoes", motor: false },
] as const;

export type AbaDeContribuicoes = (typeof ABAS_DE_CONTRIBUICOES)[number]["chave"];

/**
 * As duas telas de Contribuições (06/12/2026, MEL-1132, seção 4, alternativa A):
 * "Ajustes e arquivo" (Parâmetros e ajustes e Gerar arquivo) e "Fechamento e
 * demonstrativo". Cada tela mostra só as abas dela; o título é o da tela.
 */
export const TELAS_DE_CONTRIBUICOES = [
  { chave: "ajustes", rotulo: "Ajustes e arquivo", abas: ["parametros", "sped"] },
  { chave: "fechamento", rotulo: "Fechamento e demonstrativo", abas: ["fechamento", "demonstrativo"] },
] as const satisfies readonly { chave: string; rotulo: string; abas: readonly AbaDeContribuicoes[] }[];

export type TelaDeContribuicoes = (typeof TELAS_DE_CONTRIBUICOES)[number];

export function telaDaAbaDeContribuicoes(aba: AbaDeContribuicoes): TelaDeContribuicoes {
  return TELAS_DE_CONTRIBUICOES.find((t) => (t.abas as readonly AbaDeContribuicoes[]).includes(aba))!;
}

/**
 * O recorte que passa de uma aba para a outra. O motor é pela raiz do CNPJ e a
 * etapa local é pela empresa do Connect; a competência vale nas duas, e o
 * motor e o Gerar só aceitam o mês (o Fechamento aceita o ano também).
 */
export type RecorteDeContribuicoes = { raiz?: string | null; empresa?: string | null; competencia?: string | null };

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

export function hrefDeContribuicoes(chave: AbaDeContribuicoes, recorte: RecorteDeContribuicoes = {}): string {
  const aba = ABAS_DE_CONTRIBUICOES.find((a) => a.chave === chave)!;
  const [caminho, busca = ""] = aba.href.split("?");
  const q = new URLSearchParams();
  const mes = recorte.competencia && MES.test(recorte.competencia) ? recorte.competencia : null;
  if (aba.motor) {
    if (recorte.raiz) q.set("raiz", recorte.raiz);
    if (mes) q.set("competencia", mes);
  } else {
    if (recorte.empresa) q.set("empresa", recorte.empresa);
    const competencia = chave === "fechamento" && recorte.competencia && /^\d{4}$/.test(recorte.competencia) ? recorte.competencia : mes;
    if (competencia) q.set("competencia", competencia);
  }
  for (const [k, v] of new URLSearchParams(busca)) q.set(k, v);
  const s = q.toString();
  return s ? `${caminho}?${s}` : caminho;
}

/** As 12 competências do ano, de janeiro a dezembro. */
export function mesesDoAno(ano: string): string[] {
  return Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`);
}

/** Uma geração do EFD Contribuições, como a aba Gerar arquivo a lista. */
export type GeracaoDoAno = { id: string; competencia: string; estado: StatusDaTarefa; tipoSped: "0" | "1"; pedidaEm: string; arquivo: string | null };

/**
 * Uma linha por competência do ano: a última geração pedida (qualquer
 * situação) e a última que devolveu o arquivo. `encerrada` é o mês que já
 * passou no calendário: só ele conta como "sem arquivo" no aviso — o mês
 * corrente e os que vêm ainda não têm o que gerar.
 */
export type MesDoAno = { competencia: string; ultima: GeracaoDoAno | null; comArquivo: GeracaoDoAno | null; encerrada: boolean };

export function mesesDasGeracoes(ano: string, geracoes: readonly GeracaoDoAno[], hoje = new Date()): MesDoAno[] {
  const atual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
  const recentes = [...geracoes].sort((a, b) => b.pedidaEm.localeCompare(a.pedidaEm));
  return mesesDoAno(ano).map((competencia) => {
    const doMes = recentes.filter((g) => g.competencia === competencia);
    return { competencia, ultima: doMes[0] ?? null, comArquivo: doMes.find((g) => g.arquivo !== null) ?? null, encerrada: competencia < atual };
  });
}

/** As competências encerradas do ano sem nenhum arquivo gerado. */
export function encerradasSemArquivo(meses: readonly MesDoAno[]): number {
  return meses.filter((m) => m.encerrada && !m.comArquivo).length;
}
