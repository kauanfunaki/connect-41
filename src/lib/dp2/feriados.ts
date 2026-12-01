// Feriados estaduais e municipais da empresa (30/11/2026, funcionalidade-863).
//
// Como na Domínio (Arquivo › Outros › Feriados e Municípios), para o Brasil
// inteiro:
// - a base pronta (feriadosDoBrasil.ts) traz os feriados estaduais das 27 UFs e
//   os municipais das capitais, com a lei de cada um;
// - o escritório cadastra os dos demais municípios (pelo código IBGE) e o que
//   faltar na base, um a um ou por planilha.
// A empresa usa os da UF dela e os do município dela. Eles somam aos nacionais
// nos dias úteis e de descanso do mês: o DSR sobre as variáveis, o
// vale-transporte e a contagem de dias.
//
// Um feriado é fixo (mesmo dia e mês todo ano), de data única ou móvel pela
// Páscoa (Corpus Christi e Carnaval, comuns em leis municipais).
//
// Puro, sem banco.

import { pascoa } from "./calendario";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => (Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10));
export const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"] as const;
const CONJUNTO_DE_UFS = new Set<string>(UFS);

/** Os móveis pela Páscoa e quantos dias depois (ou antes) dela caem. */
export const REGRAS_MOVEIS = {
  CARNAVAL_SEGUNDA: { nome: "Segunda-feira de Carnaval", dias: -48 },
  CARNAVAL_TERCA: { nome: "Terça-feira de Carnaval", dias: -47 },
  QUARTA_CINZAS: { nome: "Quarta-feira de Cinzas", dias: -46 },
  CORPUS_CHRISTI: { nome: "Corpus Christi", dias: 60 },
  // Nossa Senhora da Penha, no Espírito Santo (Lei estadual 11.010/2019): a segunda-feira oito dias depois da Páscoa.
  PASCOA_MAIS_8: { nome: "Oito dias depois da Páscoa", dias: 8 },
} as const;
export type RegraMovel = keyof typeof REGRAS_MOVEIS;
export const ehRegraMovel = (v: unknown): v is RegraMovel => typeof v === "string" && v in REGRAS_MOVEIS;

export type FeriadoLocal = {
  nome: string;
  uf: string;
  /** Nulo = vale para a UF inteira (estadual). */
  codMunicipioIbge: string | null;
  /** "AAAA-MM-DD" (o fixo usa só "MM-DD"); nulo no móvel. */
  data: string | null;
  fixo: boolean;
  regra: RegraMovel | null;
  /** O nome do município, para casar com a empresa que não tem o código IBGE no cadastro. */
  municipio?: string | null;
  /** De onde veio: a base pronta (com a lei) ou o cadastro do escritório. */
  origem?: string;
};

export function lerFeriado(e: { nome: string; tipo: string; data: string; regra: string; abrangencia: string; uf: string | null; codMunicipioIbge: string | null; municipio: string | null }):
  | { ok: true; feriado: FeriadoLocal & { municipio: string | null } }
  | { ok: false; erro: string } {
  const uf = (e.uf ?? "").toUpperCase();
  if (!CONJUNTO_DE_UFS.has(uf)) return { ok: false, erro: "Informe a UF do feriado." };
  let codMunicipioIbge: string | null = null;
  let municipio: string | null = null;
  if (e.abrangencia === "MUNICIPAL") {
    codMunicipioIbge = (e.codMunicipioIbge ?? "").replace(/\D/g, "");
    if (codMunicipioIbge.length !== 7) return { ok: false, erro: "Informe o código IBGE do município (7 dígitos)." };
    municipio = (e.municipio ?? "").trim().slice(0, 80) || null;
  } else if (e.abrangencia !== "ESTADUAL") return { ok: false, erro: "Escolha se o feriado é estadual ou municipal." };
  let nome = e.nome.trim().slice(0, 120);
  if (e.tipo === "MOVEL") {
    if (!ehRegraMovel(e.regra)) return { ok: false, erro: "Escolha o feriado móvel (Carnaval, Cinzas ou Corpus Christi)." };
    if (nome.length < 3) nome = REGRAS_MOVEIS[e.regra].nome;
    return { ok: true, feriado: { nome, uf, codMunicipioIbge, municipio, data: null, fixo: false, regra: e.regra } };
  }
  if (nome.length < 3) return { ok: false, erro: "Dê o nome do feriado (ex.: aniversário da cidade)." };
  if (!DATA.test(e.data) || iso(new Date(`${e.data}T00:00:00Z`)) !== e.data) return { ok: false, erro: "Informe a data do feriado (uma data que existe)." };
  return { ok: true, feriado: { nome, uf, codMunicipioIbge, municipio, data: e.data, fixo: e.tipo !== "UNICO", regra: null } };
}

export const nomeDeCidade = (n: string | null | undefined) =>
  (n ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Os feriados que valem para a empresa: os da UF dela e os do município dela,
 * pelo código IBGE; sem o código no cadastro da empresa, pelo nome da cidade.
 */
export function feriadosDaEmpresa<T extends FeriadoLocal>(feriados: readonly T[], empresa: { uf: string | null; codMunicipioIbge: string | null; cidade?: string | null }): T[] {
  const uf = (empresa.uf ?? "").toUpperCase();
  const ibge = (empresa.codMunicipioIbge ?? "").replace(/\D/g, "");
  const cidade = nomeDeCidade(empresa.cidade);
  return feriados.filter((f) => {
    if (f.uf !== uf) return false;
    if (f.codMunicipioIbge === null) return true;
    if (ibge) return f.codMunicipioIbge === ibge;
    return !!cidade && nomeDeCidade(f.municipio) === cidade;
  });
}

/** A data do feriado no ano ("AAAA-MM-DD"), ou nula quando não cai nesse ano. */
export function dataNoAno(f: Pick<FeriadoLocal, "data" | "fixo" | "regra">, ano: number): string | null {
  if (f.regra) {
    const d = pascoa(ano);
    d.setUTCDate(d.getUTCDate() + REGRAS_MOVEIS[f.regra].dias);
    return iso(d);
  }
  if (!f.data) return null;
  const mmdd = f.data.length === 5 ? f.data : f.data.slice(5);
  if (f.fixo) {
    const data = `${ano}-${mmdd}`;
    // 29/02 só nos anos bissextos.
    return iso(new Date(`${data}T00:00:00Z`)) === data ? data : null;
  }
  return f.data.startsWith(`${ano}-`) ? f.data : null;
}

/** Os feriados no mês, sem repetir a data (o primeiro nome fica). */
export function feriadosNoMes<T extends FeriadoLocal>(feriados: readonly T[], ano: number, mes: number): { data: string; nome: string }[] {
  const prefixo = `${ano}-${String(mes).padStart(2, "0")}-`;
  const porData = new Map<string, string>();
  for (const f of feriados) {
    const data = dataNoAno(f, ano);
    if (data && data.startsWith(prefixo) && !porData.has(data)) porData.set(data, f.nome);
  }
  return [...porData.entries()].map(([data, nome]) => ({ data, nome })).sort((a, b) => a.data.localeCompare(b.data));
}

/** "08/09 Nossa Senhora da Luz": como o feriado aparece na memória do DSR. */
export const rotuloDosFeriados = (lista: readonly { data: string; nome: string }[]) => lista.map((f) => `${f.data.slice(8, 10)}/${f.data.slice(5, 7)} ${f.nome}`).join(", ");

// ─── Planilha ───────────────────────────────────────────────────────────────

export type LinhaLida = { linha: number; feriado?: FeriadoLocal & { municipio: string | null }; erro?: string };

/**
 * Lê a planilha de feriados colada (CSV com ";" ou tabulação), uma linha por
 * feriado: UF; código IBGE (vazio = estadual); município; data (DD/MM fixo,
 * DD/MM/AAAA de data única) ou a regra móvel; nome. A primeira linha pode ser
 * o cabeçalho.
 */
export function lerPlanilhaDeFeriados(texto: string): LinhaLida[] {
  const saida: LinhaLida[] = [];
  const linhas = texto.split(/\r?\n/);
  for (const [i, bruta] of linhas.entries()) {
    if (!bruta.trim()) continue;
    const partes = bruta.split(bruta.includes("\t") ? "\t" : ";").map((p) => p.trim());
    if (i === 0 && /^uf$/i.test(partes[0] ?? "")) continue;
    if (partes.length < 5) {
      saida.push({ linha: i + 1, erro: "Use: UF; código IBGE; município; data ou regra; nome." });
      continue;
    }
    const [uf, ibge, municipio, quando, ...resto] = partes;
    const nome = resto.join(" ").trim();
    const regra = quando.toUpperCase().replace(/\s+/g, "_");
    let tipo = "FIXO";
    let data = "";
    if (ehRegraMovel(regra)) tipo = "MOVEL";
    else {
      const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(quando);
      if (!m) {
        saida.push({ linha: i + 1, erro: `Data "${quando}": use DD/MM (todo ano), DD/MM/AAAA (só nesse ano) ou a regra móvel.` });
        continue;
      }
      const [, d, mm, a] = m;
      tipo = a ? "UNICO" : "FIXO";
      data = `${a ?? "2000"}-${mm.padStart(2, "0")}-${d.padStart(2, "0")}`;
    }
    const r = lerFeriado({ nome, tipo, data, regra, abrangencia: ibge ? "MUNICIPAL" : "ESTADUAL", uf, codMunicipioIbge: ibge || null, municipio: municipio || null });
    saida.push(r.ok ? { linha: i + 1, feriado: r.feriado } : { linha: i + 1, erro: r.erro });
  }
  return saida;
}
