// Os reajustes vencidos e a vencer (17/12/2026, FUN-1428). Arquivo puro.
//
// A data-base é o dia 1º do mês do contrato. Vencido: a última data-base passou
// e ninguém gravou valor a partir dela. A vencer: a próxima está dentro da
// janela. Valor com menos de um ano na data-base não reajusta (a mesma regra da
// tela "Reajuste do ano").

import { diasEntre, somarMeses } from "./datas";
import { valorReajustado, type ContratoParaReajuste, type IndiceComReajuste } from "@/lib/honorarios/contrato/reajuste";

export const JANELA_EM_DIAS = 60;

/** A variação mensal do índice, por mês ("AAAA-MM" → %). */
export type SerieDoIndice = ReadonlyMap<string, number>;
export type Series = Partial<Record<IndiceComReajuste, SerieDoIndice>>;

/** O acumulado dos 12 meses que terminam em `ate`. Nulo se faltar algum mês (o índice ainda não saiu). */
export function acumuladoEm12Meses(serie: SerieDoIndice | undefined, ate: string): number | null {
  if (!serie) return null;
  let fator = 1;
  for (let i = 0; i < 12; i++) {
    const v = serie.get(somarMeses(ate, -i));
    if (v === undefined) return null;
    fator *= 1 + v / 100;
  }
  return Math.round((fator - 1) * 1_000_000) / 10_000;
}

export type ReajustePendente = {
  companyId: string;
  nome: string;
  indice: IndiceComReajuste;
  situacao: "vencido" | "a_vencer";
  /** O dia 1º do mês da data-base. */
  dataBase: string;
  /** Dias desde (vencido) ou até (a vencer) a data-base. */
  dias: number;
  atual: { valor: number; desde: string };
  percentual: number | null;
  novo: number | null;
  /** O dia em que o valor novo passa a valer, se gravado agora. */
  valeDesde: string;
  /** Por que não dá para gravar por aqui; nulo quando dá. */
  impedimento: string | null;
};

const ROTULO: Record<IndiceComReajuste, string> = { IPCA: "IPCA", IGPM: "IGP-M", INPC: "INPC" };

export function reajustesPendentes(contratos: readonly ContratoParaReajuste[], series: Series, hoje: string, janela = JANELA_EM_DIAS): ReajustePendente[] {
  const mesDeHoje = hoje.slice(0, 7);
  const lista: ReajustePendente[] = [];
  for (const c of contratos) {
    if (c.indice === "NENHUM") continue;
    const indice = c.indice;
    const doAno = `${hoje.slice(0, 4)}-${String(c.mesDataBase).padStart(2, "0")}`;
    const ultima = doAno <= mesDeHoje ? doAno : somarMeses(doAno, -12);
    for (const [mes, situacao] of [[ultima, "vencido"], [somarMeses(ultima, 12), "a_vencer"]] as const) {
      const dataBase = `${mes}-01`;
      const dias = Math.abs(diasEntre(dataBase, hoje));
      if (situacao === "a_vencer" && dias > janela) continue;
      if (c.vigencias.some((v) => v.desde >= dataBase)) continue;
      const atual = [...c.vigencias].sort((a, b) => b.desde.localeCompare(a.desde))[0];
      if (!atual || atual.desde > `${somarMeses(mes, -12)}-01`) continue;
      const percentual = acumuladoEm12Meses(series[indice], somarMeses(mes, -1));
      const impedimento =
        percentual === null
          ? series[indice]
            ? `O ${ROTULO[indice]} do mês anterior à data-base ainda não saiu`
            : `Não deu para ler o ${ROTULO[indice]} no Banco Central`
          : percentual <= 0
            ? `O ${ROTULO[indice]} acumulado não subiu: decida na ficha do contrato`
            : null;
      lista.push({
        companyId: c.companyId,
        nome: c.nome,
        indice,
        situacao,
        dataBase,
        dias,
        atual: { valor: atual.valor, desde: atual.desde },
        percentual,
        novo: percentual === null ? null : valorReajustado(atual.valor, percentual),
        // O vencido não cobra para trás: vale a partir do mês que vem.
        valeDesde: situacao === "vencido" ? `${somarMeses(mesDeHoje, 1)}-01` : dataBase,
        impedimento,
      });
      break; // vencido e a vencer ao mesmo tempo é um reajuste só: o vencido
    }
  }
  return lista.sort((a, b) => a.dataBase.localeCompare(b.dataBase) || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Quanto entra a mais por mês se todos os que dá para gravar forem gravados. */
export const ganhoDosReajustes = (lista: readonly ReajustePendente[]) =>
  Math.round(lista.reduce((s, r) => s + (r.impedimento === null && r.novo !== null ? r.novo - r.atual.valor : 0), 0) * 100) / 100;
