// A carteira de clientes ao longo do tempo (17/12/2026, FUN-1429): quem entrou,
// quem saiu, quanto tempo ficou e quanto de honorário foi junto. Arquivo puro.
//
// Cliente é a empresa com a situação Ativo. Sair é deixar de ser Ativo, para
// Cancelado ou Inativo: nos dois o escritório para de atender e de cobrar.
// Prospecto não é entrada nem saída.

import { ultimoDia } from "./datas";

export const MOTIVOS_DA_SAIDA = ["preco", "atendimento", "concorrente", "encerrou", "inadimplencia", "escritorio", "outro"] as const;
export type MotivoDaSaida = (typeof MOTIVOS_DA_SAIDA)[number];
export const ROTULO_DO_MOTIVO: Record<MotivoDaSaida, string> = {
  preco: "Preço do honorário",
  atendimento: "Insatisfação com o atendimento",
  concorrente: "Foi para outro escritório",
  encerrou: "A empresa encerrou ou parou",
  inadimplencia: "Falta de pagamento",
  escritorio: "Decisão do escritório",
  outro: "Outro motivo",
};
export const ehMotivo = (v: unknown): v is MotivoDaSaida => typeof v === "string" && (MOTIVOS_DA_SAIDA as readonly string[]).includes(v);
export const rotuloDoMotivo = (v: string | null) => (ehMotivo(v) ? ROTULO_DO_MOTIVO[v] : null);

export type TipoDeMovimento = "entrada" | "saida";

/** O que a troca de situação registra. Nulo quando a empresa não entra nem sai da carteira. */
export function movimentoDaTroca(antes: string | null, depois: string): TipoDeMovimento | null {
  if (antes === depois) return null;
  if (depois === "ACTIVE") return "entrada";
  if (antes === "ACTIVE" && depois !== "PROSPECT") return "saida";
  return null;
}

export type Movimento = { tipo: TipoDeMovimento; data: string };
export type ValorDesde = { valor: number; desde: string };

export type EmpresaDaCarteira = {
  id: string;
  nome: string;
  ativa: boolean;
  /** O começo conhecido (início do serviço ou do contrato), quando não há entrada registrada. */
  inicio: string | null;
  movimentos: Movimento[];
  vigencias: ValorDesde[];
};

/** Um período como cliente: `de` nulo = desde antes do que se sabe; `ate` nulo = segue cliente. `ate` é o primeiro dia fora. */
export type Periodo = { de: string | null; ate: string | null };

/**
 * Os períodos da empresa na carteira. A que está fora sem saída registrada
 * devolve lista vazia: não se sabe quando saiu, e contá-la num mês qualquer
 * inventaria o número.
 */
export function periodosDoCliente(e: Pick<EmpresaDaCarteira, "ativa" | "inicio" | "movimentos">): Periodo[] {
  const ordem = [...e.movimentos].sort((a, b) => a.data.localeCompare(b.data));
  const periodos: Periodo[] = [];
  let aberto: Periodo | null = ordem[0]?.tipo === "entrada" ? null : { de: e.inicio, ate: null };
  for (const m of ordem) {
    if (m.tipo === "entrada") {
      aberto ??= { de: m.data, ate: null };
    } else if (aberto) {
      periodos.push({ de: aberto.de !== null && aberto.de > m.data ? null : aberto.de, ate: m.data });
      aberto = null;
    }
  }
  if (e.ativa) periodos.push(aberto ?? { de: null, ate: null });
  else if (aberto && ordem.length === 0) return [];
  return periodos;
}

export const eraClienteEm = (periodos: readonly Periodo[], dia: string) => periodos.some((p) => (p.de === null || p.de <= dia) && (p.ate === null || p.ate > dia));

/** O honorário que valia no dia: a vigência mais recente que já tinha começado. */
export function honorarioEm(vigencias: readonly ValorDesde[], dia: string): number | null {
  let achada: ValorDesde | null = null;
  for (const v of vigencias) if (v.desde <= dia && (!achada || v.desde > achada.desde)) achada = v;
  return achada?.valor ?? null;
}

export type MesDaCarteira = { mes: string; clientes: number; honorarios: number; semValor: number; entradas: number; saidas: number; honorarioQueEntrou: number; honorarioQueSaiu: number };

/** A carteira no fim de cada mês (o mês de hoje, até hoje) e o que entrou e saiu nele. */
export function serieDaCarteira(empresas: readonly EmpresaDaCarteira[], meses: readonly string[], hoje: string): MesDaCarteira[] {
  const comPeriodos = empresas.map((e) => ({ e, periodos: periodosDoCliente(e) }));
  return meses.map((mes) => {
    const fim = ultimoDia(mes) < hoje ? ultimoDia(mes) : hoje;
    const r: MesDaCarteira = { mes, clientes: 0, honorarios: 0, semValor: 0, entradas: 0, saidas: 0, honorarioQueEntrou: 0, honorarioQueSaiu: 0 };
    for (const { e, periodos } of comPeriodos) {
      if (eraClienteEm(periodos, fim)) {
        r.clientes++;
        const v = honorarioEm(e.vigencias, fim);
        if (v === null) r.semValor++;
        else r.honorarios += v;
      }
      for (const p of periodos) {
        if (p.de?.startsWith(mes) && p.de <= hoje) {
          r.entradas++;
          r.honorarioQueEntrou += honorarioEm(e.vigencias, fim) ?? 0;
        }
        if (p.ate?.startsWith(mes) && p.ate <= hoje) {
          r.saidas++;
          r.honorarioQueSaiu += honorarioEm(e.vigencias, p.ate) ?? 0;
        }
      }
    }
    return r;
  });
}

/** "2 anos e 3 meses", "5 meses", "menos de 1 mês". */
export function tempoComoCliente(de: string, ate: string): string {
  let meses = (Number(ate.slice(0, 4)) - Number(de.slice(0, 4))) * 12 + Number(ate.slice(5, 7)) - Number(de.slice(5, 7));
  if (ate.slice(8) < de.slice(8)) meses--;
  if (meses < 1) return "menos de 1 mês";
  const anos = Math.floor(meses / 12);
  const resto = meses % 12;
  const partes = [anos > 0 && `${anos} ${anos === 1 ? "ano" : "anos"}`, resto > 0 && `${resto} ${resto === 1 ? "mês" : "meses"}`].filter(Boolean);
  return partes.join(" e ");
}
