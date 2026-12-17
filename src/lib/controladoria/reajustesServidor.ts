// Os reajustes pendentes no banco, com o índice lido do Banco Central
// (17/12/2026, FUN-1428).
//
// A série é pública e sem chave (SGS do Banco Central): nada do escritório vai
// na consulta. Guardada por 12 horas no cache do Next; se a leitura falhar, a
// lista abre do mesmo jeito, sem o valor novo, e diz por quê.

import { getPrisma } from "@/lib/prisma";
import { hojeEmBrasilia, INDICES, type IndiceDoReajuste } from "@/lib/honorarios/contrato/regras";
import { INDICES_COM_REAJUSTE, type ContratoParaReajuste, type IndiceComReajuste } from "@/lib/honorarios/contrato/reajuste";
import { registrarVigencia } from "@/lib/honorarios/contrato/servidor";
import { noEscritorio } from "@/lib/honorarios/servidor/contexto";
import { SO_EMPRESA_DE_VERDADE } from "@/lib/demonstracao/marca";
import { nomeExibicao } from "@/lib/companyName";
import { mesCurto, somarMeses } from "./datas";
import { reajustesPendentes, type ReajustePendente, type SerieDoIndice, type Series } from "./reajustes";

const CODIGO_NO_BANCO_CENTRAL: Record<IndiceComReajuste, number> = { IPCA: 433, IGPM: 189, INPC: 188 };
const DOZE_HORAS = 12 * 60 * 60;

/** A resposta do SGS ("01/11/2026", "0.36") como mês → variação. Exportada para o teste. */
export function lerSerie(json: unknown): SerieDoIndice | undefined {
  if (!Array.isArray(json)) return undefined;
  const serie = new Map<string, number>();
  for (const x of json as { data?: unknown; valor?: unknown }[]) {
    const m = typeof x?.data === "string" ? /^\d{2}\/(\d{2})\/(\d{4})$/.exec(x.data) : null;
    const v = typeof x?.valor === "string" ? Number(x.valor.replace(",", ".")) : Number.NaN;
    if (m && Number.isFinite(v)) serie.set(`${m[2]}-${m[1]}`, v);
  }
  return serie.size > 0 ? serie : undefined;
}

async function serieDoBancoCentral(indice: IndiceComReajuste, hoje: string): Promise<SerieDoIndice | undefined> {
  // A data-base vencida mais antiga é de 11 meses atrás, e pede os 12 anteriores.
  const de = somarMeses(hoje.slice(0, 7), -24);
  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${CODIGO_NO_BANCO_CENTRAL[indice]}/dados?formato=json&dataInicial=01/${de.slice(5)}/${de.slice(0, 4)}&dataFinal=${hoje.split("-").reverse().join("/")}`;
  try {
    const res = await fetch(url, { next: { revalidate: DOZE_HORAS }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return undefined;
    return lerSerie(await res.json());
  } catch (err) {
    console.error(`[controladoria] índice ${indice} no Banco Central`, err instanceof Error ? err.message : err);
    return undefined;
  }
}

export async function lerIndices(hoje = hojeEmBrasilia()): Promise<Series> {
  const lidos = await Promise.all(INDICES_COM_REAJUSTE.map(async (i) => [i, await serieDoBancoCentral(i, hoje)] as const));
  return Object.fromEntries(lidos.filter(([, s]) => s)) as Series;
}

async function contratosDoEscritorio(tenantId: string): Promise<ContratoParaReajuste[]> {
  const lista = await getPrisma().honorarioContrato.findMany({
    where: { tenantId, company: { status: "ACTIVE", ...SO_EMPRESA_DE_VERDADE } },
    select: { companyId: true, indice: true, mesDataBase: true, company: { select: { name: true, displayName: true } }, vigencias: { select: { id: true, valor: true, desde: true } } },
  });
  return lista.map((c) => ({
    companyId: c.companyId,
    nome: nomeExibicao(c.company),
    indice: (INDICES as readonly string[]).includes(c.indice) ? (c.indice as IndiceDoReajuste) : "NENHUM",
    mesDataBase: c.mesDataBase,
    // A conta só usa o valor e o começo de cada um.
    vigencias: c.vigencias.map((v) => ({ id: v.id, valor: Number(v.valor), desde: v.desde.toISOString().slice(0, 10), motivo: "contrato" as const, indice: null, percentual: null, documento: null, observacao: null, registradoPor: "", registradoEm: v.desde })),
  }));
}

export async function reajustesDoEscritorio(tenantId: string, hoje = hojeEmBrasilia()): Promise<ReajustePendente[]> {
  const [contratos, series] = await Promise.all([contratosDoEscritorio(tenantId), lerIndices(hoje)]);
  return reajustesPendentes(contratos, series, hoje);
}

/** Só quantos: não lê o Banco Central. Para o cartão do Início e o painel. */
export async function contarReajustes(tenantId: string, hoje = hojeEmBrasilia()): Promise<{ vencidos: number; aVencer: number }> {
  const lista = reajustesPendentes(await contratosDoEscritorio(tenantId), {}, hoje);
  return { vencidos: lista.filter((r) => r.situacao === "vencido").length, aVencer: lista.filter((r) => r.situacao === "a_vencer").length };
}

/**
 * Grava os escolhidos. A lista é refeita aqui, com o banco e o índice de agora:
 * quem já foi reajustado, ou não dá para gravar, é pulado.
 */
export async function gravarReajustesPendentes(tenantId: string, conta: string, companyIds: readonly string[]): Promise<{ gravados: number; ignorados: number }> {
  const escolhidas = new Set(companyIds);
  const lista = (await reajustesDoEscritorio(tenantId)).filter((r) => escolhidas.has(r.companyId) && r.impedimento === null && r.novo !== null);
  await noEscritorio(tenantId, async () => {
    for (const r of lista) {
      await registrarVigencia(conta, {
        companyId: r.companyId,
        valor: r.novo!,
        desde: r.valeDesde,
        motivo: "reajuste",
        documento: null,
        observacao: `Reajuste da data-base ${mesCurto(r.dataBase.slice(0, 7))}`,
        indice: r.indice,
        percentual: r.percentual,
      });
    }
  });
  return { gravados: lista.length, ignorados: escolhidas.size - lista.length };
}
