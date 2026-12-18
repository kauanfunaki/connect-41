// O encerramento do razão próprio (18/12/2026, FUN-896): a trava do mês
// fechado e o zeramento das contas de resultado. Puro.
//
// Premissas (o setor Contábil não confirmou; escolhido o mais seguro):
// - Conta de resultado é a de grupo (1º nível) fora do 1 (Ativo) e do 2
//   (Passivo e PL); a pessoa pode trocar os grupos na tela.
// - O zeramento leva cada conta de resultado com saldo até a data a zero, no
//   lado contrário do saldo, e a diferença vai para a conta de apuração que a
//   pessoa escolhe (a conta de apuração fica fora do zeramento mesmo que seja
//   de um grupo de resultado). O saldo é o acumulado até a data: um zeramento
//   anterior já deixou as contas em zero, então o seguinte só pega o que veio
//   depois.
// - Fechar o mês é de quem lança (nível "agir"); reabrir, só de quem gere o
//   setor Contábil. A reabertura fica na auditoria.
// - O CMV/CPV pelo inventário está em `cmv.ts` e vem antes do zeramento.

import type { Natureza } from "./plano";

export const GRUPOS_DE_RESULTADO_PADRAO: readonly string[] = ["3", "4", "5", "6", "7", "8", "9"];
export const ORIGEM_DO_ZERAMENTO = "zeramento";

export const competenciaDaData = (dataKey: string) => dataKey.slice(0, 7);

/** Os grupos digitados ("3, 4") como lista de 1º nível, sem repetir e sem o 1 e o 2. */
export function gruposDeResultado(texto: string | readonly string[] | null | undefined): string[] {
  const lista = typeof texto === "string" ? texto.split(/[\s,;]+/) : texto ?? GRUPOS_DE_RESULTADO_PADRAO;
  const grupos = [...new Set(lista.map((g) => g.trim()).filter((g) => /^\d+$/.test(g) && g !== "1" && g !== "2"))];
  return grupos.length ? grupos : [...GRUPOS_DE_RESULTADO_PADRAO];
}

export function ehContaDeResultado(classificacao: string, grupos: readonly string[]): boolean {
  return grupos.includes(classificacao.split(".")[0]);
}

/** A mensagem de recusa quando o lote cai num mês fechado. */
export function mesFechadoNoLote(competencias: readonly string[], fechados: ReadonlySet<string>): string | null {
  const fechado = competencias.find((c) => fechados.has(c));
  if (!fechado) return null;
  const [a, m] = fechado.split("-");
  return `O mês ${m}/${a} está fechado. Peça a quem gere o Contábil para reabrir antes de mudar lançamentos dele.`;
}

export type SaldoParaZerar = { contaId: string; classificacao: string; descricao: string; analitica: boolean; saldo: number };
export type PartidaDoZeramento = { contaId: string; classificacao: string; descricao: string; natureza: Natureza; centavos: number; historico: string };
export type PreviaDoZeramento = {
  partidas: PartidaDoZeramento[];
  /** Saldo líquido das contas de resultado (D − C): positivo é prejuízo, negativo é lucro. */
  resultado: number;
  contasZeradas: number;
};

/** As partidas do zeramento: cada conta de resultado contra a conta de apuração. */
export function previaDoZeramento(
  saldos: readonly SaldoParaZerar[],
  apuracao: { id: string; classificacao: string; descricao: string },
  grupos: readonly string[],
  dataKey: string,
): PreviaDoZeramento {
  const [a, m, d] = dataKey.split("-");
  const historico = `Zeramento das contas de resultado em ${d}/${m}/${a}`;
  const partidas: PartidaDoZeramento[] = [];
  let resultado = 0;
  const ordenados = [...saldos].sort((x, y) => (x.classificacao < y.classificacao ? -1 : x.classificacao > y.classificacao ? 1 : 0));
  for (const s of ordenados) {
    if (!s.saldo || !s.analitica || s.contaId === apuracao.id || !ehContaDeResultado(s.classificacao, grupos)) continue;
    resultado += s.saldo;
    partidas.push({ contaId: s.contaId, classificacao: s.classificacao, descricao: s.descricao, natureza: s.saldo > 0 ? "C" : "D", centavos: Math.abs(s.saldo), historico });
  }
  if (resultado) {
    partidas.push({
      contaId: apuracao.id, classificacao: apuracao.classificacao, descricao: apuracao.descricao,
      natureza: resultado > 0 ? "D" : "C", centavos: Math.abs(resultado),
      historico: `${resultado > 0 ? "Prejuízo" : "Lucro"} do exercício apurado em ${d}/${m}/${a}`,
    });
  }
  // Com resultado zero (receitas = despesas), as contas zeram entre si e o lote fecha sem a conta de apuração.
  return { partidas, resultado, contasZeradas: partidas.filter((p) => p.contaId !== apuracao.id).length };
}
