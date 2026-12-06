// A tela Cobertura do Fiscal (04/12/2026, MIG-1056 fase 3, desenho A). Puro.
//
// O veredito, os motivos e a variação de CT-e vêm prontos do motor
// (`avaliacao`, API-CONNECT §11.1.4). Aqui só se arruma para a tela: o nome do
// veredito, a variação de NF-e e de cada série contra o mês anterior (a conta
// simples de dois números que o motor já deu) e um dia por coluna no gráfico.

import type { AvaliacaoDaCobertura, CoberturaDoMotor } from "@/lib/sped/telasDoMotor";

export const CAMINHO_DA_COBERTURA = "/sped-fiscal/cobertura";

export type Veredito = { rotulo: string; tom: "sucesso" | "atencao" | "perigo" | "neutro" };

/** O nome do SPED Generator para cada cor do semáforo. */
export function vereditoDaCobertura(semaforo: AvaliacaoDaCobertura["semaforo"] | null | undefined): Veredito {
  if (semaforo === "verde") return { rotulo: "Pode gerar", tom: "sucesso" };
  if (semaforo === "amarelo") return { rotulo: "Gere sabendo disto", tom: "atencao" };
  if (semaforo === "vermelho") return { rotulo: "Não gere assim", tom: "perigo" };
  return { rotulo: "Sem avaliação", tom: "neutro" };
}

const PERCENTUAL = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1, signDisplay: "exceptZero" });

/** A variação como o motor manda (fração: "-0.4100" é −41%) em texto: "−41%". `null` é "—". */
export function variacaoEmTexto(fracao: number | null): string {
  if (fracao === null || !Number.isFinite(fracao)) return "—";
  return `${PERCENTUAL.format(fracao * 100).replace("-", "−")}%`;
}

/** A fração de `atual` contra `anterior`; sem o anterior (ou zero), não há variação. */
export function variacao(atual: number | null, anterior: number | null): number | null {
  if (atual === null || anterior === null || anterior === 0) return null;
  return (atual - anterior) / anterior;
}

export function fracaoDoMotor(v: string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export type DiaDoGrafico = { dia: string; data: string; cte: number; semNada: boolean };

/**
 * Um dia por coluna, do 1º ao último dia da competência: o dia sem CT-e entra
 * com zero (não some do eixo), e o motor diz quais dias não tiveram documento
 * nenhum (`dias_sem_nada`).
 */
export function diasDoGrafico(competencia: string, registro: Pick<CoberturaDoMotor, "cte_por_dia" | "dias_sem_nada">): DiaDoGrafico[] {
  const [a, m] = competencia.split("-").map(Number);
  if (!a || !m) return [];
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const semNada = new Set(registro.dias_sem_nada.map((d) => d.slice(0, 10)));
  return Array.from({ length: ultimo }, (_, i) => {
    const dia = String(i + 1).padStart(2, "0");
    const data = `${competencia}-${dia}`;
    return { dia, data, cte: registro.cte_por_dia[data] ?? 0, semNada: semNada.has(data) };
  });
}

export type LinhaDaSerie = { serie: string; atual: number | null; anterior: number | null; variacao: number | null };

/** As séries de CT-e das duas competências, lado a lado; a que só existe numa aparece com "—" na outra. */
export function seriesComparadas(atual: Record<string, number>, anterior: Record<string, number> | null): LinhaDaSerie[] {
  const series = [...new Set([...Object.keys(atual), ...Object.keys(anterior ?? {})])].sort((x, y) => x.localeCompare(y, "pt-BR", { numeric: true }));
  return series.map((serie) => {
    const a = atual[serie] ?? null;
    const b = anterior ? (anterior[serie] ?? null) : null;
    return { serie, atual: a, anterior: b, variacao: variacao(a, b) };
  });
}

// ─── A cobertura no Progresso (06/12/2026, MEL-1132, seção 5 A) ──────────────
//
// A tela Cobertura virou o alto do Progresso: o que chegou de cada tipo de
// documento contra o mês anterior (o "esperado" que o motor conhece) e, embaixo,
// os 12 meses do ano. Só os tipos que a cobertura do motor conta: CT-e de saída
// e NF-e de entrada. Os outros tipos não têm contagem por estabelecimento na API.

export type TipoDaCobertura = {
  chave: "cte" | "nfe";
  rotulo: string;
  /** Contagem do motor; `null` quando não há o que mostrar ("nada ainda"). */
  quantidade: number | null;
  /** "−41% contra out/2026", "Sem mês anterior apurado" ou o caminho quando não chegou nada. */
  detalhe: string;
};

type RegistroDosTipos = Pick<CoberturaDoMotor, "cte_total" | "nfe_total" | "competencia">;

/**
 * CT-e de saída e NF-e de entrada da competência. Sem a cobertura apurada, ou
 * com zero de um tipo, o tipo fica sem número ("nada ainda"): a tela mostra o
 * caminho para enviar, e não um zero que pareça conferido.
 */
export function tiposDaCobertura(
  registro: RegistroDosTipos | null,
  anterior: RegistroDosTipos | null,
  variacaoCteDoMotor: string | null | undefined,
): TipoDaCobertura[] {
  const contra = (v: number | null) => (v === null ? (anterior ? "Sem comparação" : "Sem mês anterior apurado") : `${variacaoEmTexto(v)} contra ${competenciaCurta(anterior?.competencia ?? null)}`);
  const tipo = (chave: TipoDaCobertura["chave"], rotulo: string, atual: number | null, v: number | null): TipoDaCobertura => {
    if (!registro) return { chave, rotulo, quantidade: null, detalhe: "Cobertura não apurada: envie os documentos ou apure" };
    if (!atual) return { chave, rotulo, quantidade: null, detalhe: "Envie os documentos do mês" };
    return { chave, rotulo, quantidade: atual, detalhe: contra(v) };
  };
  const cte = registro?.cte_total ?? null;
  const nfe = registro?.nfe_total ?? null;
  return [
    tipo("cte", "CT-e de saída", cte, fracaoDoMotor(variacaoCteDoMotor ?? null) ?? variacao(cte, anterior?.cte_total ?? null)),
    tipo("nfe", "NF-e de entrada", nfe, variacao(nfe, anterior?.nfe_total ?? null)),
  ];
}

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2026-10" → "out/2026"; sem a competência, "o mês anterior". */
function competenciaCurta(c: string | null): string {
  const m = c ? /^(\d{4})-(\d{2})$/.exec(c) : null;
  return m ? `${MESES_CURTOS[Number(m[2]) - 1]}/${m[1]}` : "o mês anterior";
}

export type SituacaoDoMesNoAno = { tom: "neutro" | "marca" | "atencao" | "perigo" | "sucesso"; texto: string };
export type MesDoAno = { competencia: string; rotulo: string; situacao: SituacaoDoMesNoAno; apurada: boolean };

type ItemDoAno = Pick<CoberturaDoMotor, "competencia" | "estado" | "abandonada"> & { avaliacao: Pick<AvaliacaoDaCobertura, "semaforo"> | null };

/**
 * Os 12 meses do ano da competência, de janeiro a dezembro, com a situação da
 * cobertura apurada de cada um (as mesmas palavras da etapa Documentos). Mês
 * sem apuração fica "Não apurada": a tela não supõe que faltou documento.
 */
export function mesesDoAno(competencia: string, itens: readonly ItemDoAno[]): MesDoAno[] {
  const ano = /^(\d{4})-\d{2}$/.exec(competencia)?.[1];
  if (!ano) return [];
  // A lista vem da mais nova para a mais antiga; vale a primeira de cada mês.
  const porMes = new Map<string, ItemDoAno>();
  for (const i of itens) if (!porMes.has(i.competencia)) porMes.set(i.competencia, i);
  return MESES_CURTOS.map((rotulo, k) => {
    const c = `${ano}-${String(k + 1).padStart(2, "0")}`;
    const i = porMes.get(c);
    return { competencia: c, rotulo, apurada: !!i, situacao: i ? situacaoDoItem(i) : { tom: "neutro", texto: "Não apurada" } };
  });
}

function situacaoDoItem(i: ItemDoAno): SituacaoDoMesNoAno {
  if (i.estado === "apurando" && !i.abandonada) return { tom: "marca", texto: "Apurando" };
  if (i.estado === "apurando") return { tom: "atencao", texto: "Abandonada" };
  if (i.estado === "erro") return { tom: "perigo", texto: "Erro" };
  const s = i.avaliacao?.semaforo;
  if (s === "verde") return { tom: "sucesso", texto: "Coberta" };
  if (s === "amarelo") return { tom: "atencao", texto: "Conferir" };
  if (s === "vermelho") return { tom: "perigo", texto: "Incompleta" };
  return { tom: "neutro", texto: "Apurada" };
}
