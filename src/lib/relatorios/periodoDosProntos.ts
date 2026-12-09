// O período dos relatórios prontos do BPO, por dia (09/12/2026, MEL-1291,
// retorno do BPO no CHA-21). Até aqui os relatórios recortavam por mês (a
// pílula de Competência, `?de=AAAA-MM&ate=AAAA-MM`); o BPO pediu data inicial
// e final. O endereço passa a guardar o dia (`?de=AAAA-MM-DD&ate=AAAA-MM-DD`)
// e continua aceitando o endereço antigo por mês — o link guardado abre o mês
// inteiro — e o ano sozinho ("AAAA", o "Ano inteiro" da competência).
//
// Puro.

import { atalhosDeMesesEmDias, atalhosDePeriodo, dataBR, diasNoMes, lerAnoIso, lerIso, lerMesIso, paraIso } from "@/lib/datas/calendario";
import { formatarCompetencia } from "@/lib/format";

/** Um período em dias de São Paulo, "AAAA-MM-DD", as duas pontas inclusas. */
export type PeriodoEmDias = { de: string; ate: string };

/**
 * Uma ponta do endereço como dia: o dia como veio; o mês ("AAAA-MM", o
 * endereço antigo) vira o primeiro ou o último dia dele; o ano ("AAAA"), o
 * 1º de janeiro ou o 31 de dezembro. O resto é `null`.
 */
export function pontaDoPeriodo(v: string | null | undefined, lado: "inicio" | "fim"): string | null {
  if (!v) return null;
  if (lerIso(v)) return v;
  const m = lerMesIso(v);
  if (m) return paraIso({ ...m, dia: lado === "inicio" ? 1 : diasNoMes(m.ano, m.mes) });
  const ano = lerAnoIso(v);
  if (ano !== null) return paraIso({ ano, mes: lado === "inicio" ? 1 : 12, dia: lado === "inicio" ? 1 : 31 });
  return null;
}

/**
 * O período do endereço, ou `null` quando ele não diz nenhum (a tela usa o
 * padrão dela, ou "qualquer data"). Com uma ponta só, a outra vem do mesmo
 * valor: `de=2026-03` é o mês inteiro, `de=2026-03-10` é só o dia. Invertido,
 * troca de lugar.
 */
export function lerPeriodoOpcional(p: { de?: string; ate?: string }): PeriodoEmDias | null {
  const de = pontaDoPeriodo(p.de, "inicio") ?? pontaDoPeriodo(p.ate, "inicio");
  const ate = pontaDoPeriodo(p.ate, "fim") ?? pontaDoPeriodo(p.de, "fim");
  if (!de || !ate) return null;
  if (de <= ate) return { de, ate };
  // Invertido: o começo é a ponta de `ate` e o fim, a de `de` (o mês de trás inteiro).
  return { de: pontaDoPeriodo(p.ate, "inicio") ?? ate, ate: pontaDoPeriodo(p.de, "fim") ?? de };
}

/** O período do endereço, ou o padrão da tela. */
export function lerPeriodoEmDias(p: { de?: string; ate?: string }, padrao: PeriodoEmDias): PeriodoEmDias {
  return lerPeriodoOpcional(p) ?? padrao;
}

/** O período de um atalho da pílula ("Mês passado", "Este ano"…), para o padrão da tela. */
export function periodoDoAtalho(rotulo: string, hoje: string): PeriodoEmDias {
  const a = [...atalhosDePeriodo(hoje), ...atalhosDeMesesEmDias(hoje)].find((x) => x.rotulo === rotulo);
  if (!a) throw new Error(`Atalho de período desconhecido: ${rotulo}`);
  return { de: a.de, ate: a.ate };
}

/** O dia ("AAAA-MM-DD") cai no período? Sem dia, não. */
export function noPeriodo(dia: string | null | undefined, p: PeriodoEmDias): boolean {
  return !!dia && dia >= p.de && dia <= p.ate;
}

/** O período cobre meses inteiros? Devolve o primeiro e o último ("AAAA-MM"). */
export function mesesInteiros(p: PeriodoEmDias): { de: string; ate: string } | null {
  const a = lerIso(p.de);
  const b = lerIso(p.ate);
  if (!a || !b || a.dia !== 1 || b.dia !== diasNoMes(b.ano, b.mes)) return null;
  return { de: p.de.slice(0, 7), ate: p.ate.slice(0, 7) };
}

/**
 * O período escrito no cabeçalho da exportação: o mês ("Nov/26") ou os meses
 * ("Out/26 a Nov/26") quando são inteiros, senão os dias ("10/11/2026 a
 * 20/11/2026").
 */
export function periodoDoRelatorioPorExtenso(p: PeriodoEmDias | null, vazio = "Qualquer data"): string {
  if (!p) return vazio;
  const meses = mesesInteiros(p);
  if (meses) return meses.de === meses.ate ? formatarCompetencia(meses.de) : `${formatarCompetencia(meses.de)} a ${formatarCompetencia(meses.ate)}`;
  return p.de === p.ate ? dataBR(p.de) : `${dataBR(p.de)} a ${dataBR(p.ate)}`;
}

/**
 * O período no nome do arquivo: o mês ("2026-11"), o ano ("2026"), os meses
 * ("2026-10-a-2026-11") ou os dias ("2026-11-10-a-2026-11-20").
 */
export function periodoNoArquivo(p: PeriodoEmDias | null): string {
  if (!p) return "todas-as-datas";
  const meses = mesesInteiros(p);
  if (meses) {
    if (meses.de.endsWith("-01") && meses.ate.endsWith("-12") && meses.de.slice(0, 4) === meses.ate.slice(0, 4)) return meses.de.slice(0, 4);
    return meses.de === meses.ate ? meses.de : `${meses.de}-a-${meses.ate}`;
  }
  return p.de === p.ate ? p.de : `${p.de}-a-${p.ate}`;
}

/** O período de volta ao endereço. */
export function porNoEndereco(q: URLSearchParams, p: PeriodoEmDias | null): URLSearchParams {
  if (p) {
    q.set("de", p.de);
    q.set("ate", p.ate);
  }
  return q;
}
