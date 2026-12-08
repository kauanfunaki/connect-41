// A ocasião do dia da abertura e do cartão do dia (04/12/2026, FUN-1066;
// calendário completo em 07/12/2026, MEL-1188): estação, data do escritório ou
// data da própria pessoa. Puro, sem banco — a galeria da abertura empacota este
// arquivo para o simulador por data, então só importa regras de data.
//
// A prioridade é a ordem de `REGRAS`: a primeira que vale no dia ganha. As
// datas curtas (1 a 7 dias) ficam acima da véspera de feriado e, quando ganham
// dela, a frase leva "Amanhã é feriado: …" no fim — a véspera não se perde.
// As estações ficam por último e cobrem o resto do ano.
//
// Datas em texto "AAAA-MM-DD", no dia de Brasília, como no resto do Connect.

import { diaDaSemana, diasNoMes, ehFimDeSemana, MESES, somarDias } from "@/lib/datas/calendario";
import { domingoDePascoa } from "@/lib/datas/feriadosNacionais";

/** Todas as ocasiões, na ordem de prioridade (a de cima ganha). */
export const IDS_DAS_OCASIOES = [
  "aniversario",
  "aniversario-de-casa",
  "natal",
  "ano-novo",
  "black-friday",
  "dia-do-contador",
  "dia-da-mulher",
  "dia-do-cliente",
  "dia-das-criancas",
  "meio-ambiente",
  "dia-da-arvore",
  "folclore",
  "dia-do-amigo",
  "dia-do-cafe",
  "carnaval",
  "pascoa",
  "imposto-de-renda",
  "decimo-terceiro",
  "dia-das-maes",
  "dia-dos-pais",
  "vespera",
  "festa-junina",
  "fechamento",
  "verao",
  "outono",
  "inverno",
  "primavera",
] as const;

export type IdDaOcasiao = (typeof IDS_DAS_OCASIOES)[number];

export type OcasiaoDoDia = {
  id: IdDaOcasiao;
  /** O nome curto, para o selo do cartão. */
  rotulo: string;
  /** A frase curta da abertura. */
  frase: string;
};

/**
 * As datas da própria pessoa, lidas do cadastro dela (nunca pedidas de novo):
 * só ela vê a abertura do aniversário. Sem a data, a ocasião não existe.
 */
export type DatasDaPessoa = {
  /** "MM-DD": o aniversário (só dia e mês). */
  aniversario?: string | null;
  /** "AAAA-MM-DD": a admissão no escritório, para o aniversário de casa. */
  admissao?: string | null;
};

/** As ocasiões que só existem com uma data da pessoa. */
export const OCASIOES_PESSOAIS: readonly IdDaOcasiao[] = ["aniversario", "aniversario-de-casa"];

/** "MM-DD" de uma data, para comparar datas do ano sem o ano. */
const mesDia = (iso: string) => iso.slice(5);
const p2 = (n: number) => String(n).padStart(2, "0");
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * A estação no hemisfério sul, pelas datas aproximadas de sempre (o dia exato
 * do equinócio e do solstício varia um dia de um ano para o outro).
 */
export function estacaoDoDia(hoje: string): "verao" | "outono" | "inverno" | "primavera" {
  const md = mesDia(hoje);
  if (md >= "12-21" || md <= "03-19") return "verao";
  if (md <= "06-20") return "outono";
  if (md <= "09-22") return "inverno";
  return "primavera";
}

const ESTACAO: Record<"verao" | "outono" | "inverno" | "primavera", string> = {
  verao: "Verão",
  outono: "Outono",
  inverno: "Inverno",
  primavera: "Primavera",
};

/** Uma frase por mês, para os dias sem data especial. */
export const FRASE_DO_MES = [
  "Janeiro, ano novo e agenda nova. Bom trabalho!",
  "Fevereiro, o mês mais curto: cada dia útil conta.",
  "Março, o mês de fechar o primeiro trimestre.",
  "Abril, o segundo trimestre começando.",
  "Maio, o mês do trabalhador.",
  "Junho, a metade do ano à vista.",
  "Julho, o segundo semestre começando.",
  "Agosto, o segundo semestre em ritmo.",
  "Setembro, o mês da chegada da primavera.",
  "Outubro, o último trimestre começando.",
  "Novembro, a reta final do ano.",
  "Dezembro, o mês de fechar o ano. Bom trabalho!",
];

// ─── As contas de data ──────────────────────────────────────────────────────

type Dia = {
  hoje: string;
  ano: number;
  md: string;
  feriados: ReadonlyMap<string, string>;
  pessoa: DatasDaPessoa;
};

const ehUtil = (d: string, feriados: ReadonlyMap<string, string>) => !ehFimDeSemana(d) && !feriados.has(d);

/** O último dia útil antes de `data` (no máximo duas semanas para trás). */
function diaUtilAntes(data: string, feriados: ReadonlyMap<string, string>): string | null {
  for (let d = somarDias(data, -1), i = 0; i < 14; d = somarDias(d, -1), i++) if (ehUtil(d, feriados)) return d;
  return null;
}

/** O último dia útil em ou antes de `data`: o prazo legal que antecipa. */
function prazoQueAntecipa(data: string, feriados: ReadonlyMap<string, string>): string {
  return ehUtil(data, feriados) ? data : (diaUtilAntes(data, feriados) ?? data);
}

/** O primeiro dos `n` dias úteis que terminam em `prazo` (inclusive). */
function inicioDaJanelaUtil(prazo: string, n: number, feriados: ReadonlyMap<string, string>): string {
  let inicio = prazo;
  for (let i = 1; i < n; i++) inicio = diaUtilAntes(inicio, feriados) ?? inicio;
  return inicio;
}

/** "MM-DD" no ano: 29/02 vira 28/02 no ano que não é bissexto. */
function noAno(ano: number, md: string): string {
  const [m, d] = md.split("-").map(Number);
  return `${ano}-${p2(m!)}-${p2(Math.min(d!, diasNoMes(ano, m!)))}`;
}

const NO_DIA = ["Na segunda", "Na terça", "Na quarta", "Na quinta", "Na sexta", "No sábado", "No domingo"];
const DIA_CURTO = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];

/** "Amanhã" ou "No domingo": quando a data vem depois de hoje. */
function quando(hoje: string, data: string): string {
  return somarDias(hoje, 1) === data ? "Amanhã" : NO_DIA[diaDaSemana(data)]!;
}

/** "segunda, 31/05": o prazo na frase. */
const prazoNaFrase = (data: string) => `${DIA_CURTO[diaDaSemana(data)]}, ${ddmm(data)}`;

/**
 * Uma data fixa do ano ("MM-DD") vale no próprio dia e, quando ele não é dia
 * útil (fim de semana ou feriado), também no último dia útil antes — assim
 * toda data aparece para quem trabalha, todo ano. Devolve a data do ano que
 * vale hoje e se hoje é a antecipada, ou `null`. Olha o ano que vem também: a
 * data de 01/01 pode ser antecipada para 31/12.
 */
function naDataFixa(dia: Dia, md: string): { data: string; antes: boolean } | null {
  for (const ano of [dia.ano, dia.ano + 1]) {
    const data = noAno(ano, md);
    if (data === dia.hoje) return { data, antes: false };
    if (!ehUtil(data, dia.feriados) && diaUtilAntes(data, dia.feriados) === dia.hoje) return { data, antes: true };
  }
  return null;
}

/** O n-ésimo domingo do mês. */
function domingoDoMes(ano: number, mes: number, n: number): string {
  const primeiro = `${ano}-${p2(mes)}-01`;
  const ateDomingo = (6 - diaDaSemana(primeiro) + 7) % 7;
  return somarDias(primeiro, ateDomingo + 7 * (n - 1));
}

// ─── As regras, na ordem de prioridade ──────────────────────────────────────

/**
 * O que a regra diz do dia. `citaAmanha`: a frase já fala do feriado de
 * amanhã (a data antecipada é o próprio feriado), não precisa repetir.
 */
type Resultado = { frase: string; citaAmanha?: boolean };
type Regra = { id: IdDaOcasiao; rotulo: string; vale: (dia: Dia) => Resultado | null; curta?: boolean };

/** Uma data fixa de um dia: "Hoje é o Dia do Contador! …" ou "No domingo é o Dia do Contador. …". */
function dataDoAno(id: IdDaOcasiao, rotulo: string, md: string, nome: string, complemento: string): Regra {
  return {
    id,
    rotulo,
    curta: true,
    vale: (dia) => {
      const r = naDataFixa(dia, md);
      if (!r) return null;
      if (!r.antes) return { frase: `Hoje é ${nome}! ${complemento}` };
      const feriado = dia.feriados.has(r.data);
      return { frase: `${quando(dia.hoje, r.data)} é ${nome}${feriado ? ", e feriado" : ""}. ${complemento}`, citaAmanha: feriado };
    },
  };
}

/** A semana que termina no domingo da data (Dia das Mães, Dia dos Pais). */
function semanaDoDomingo(id: IdDaOcasiao, rotulo: string, mes: number, nome: string, complemento: string): Regra {
  return {
    id,
    rotulo,
    curta: true,
    vale: ({ hoje, ano }) => {
      const domingo = domingoDoMes(ano, mes, 2);
      if (hoje < somarDias(domingo, -6) || hoje > domingo) return null;
      return { frase: hoje === domingo ? `Feliz ${nome}! ${complemento}` : `${quando(hoje, domingo)} é ${nome}. ${complemento}` };
    },
  };
}

/** Os `n` dias úteis até um prazo que antecipa (13º, Imposto de Renda). */
function reta(dia: Dia, dataLegal: string, n: number): { prazo: string } | null {
  const prazo = prazoQueAntecipa(dataLegal, dia.feriados);
  if (dia.hoje < inicioDaJanelaUtil(prazo, n, dia.feriados) || dia.hoje > prazo) return null;
  return { prazo };
}

/** Anos completos de `de` até a data `ate` ("AAAA-MM-DD"), pelo ano. */
const anosAte = (de: string, ate: string) => Number(ate.slice(0, 4)) - Number(de.slice(0, 4));

const REGRAS: Regra[] = [
  {
    // O dia da pessoa ganha de tudo, inclusive do Natal: é uma vez por ano e só ela vê.
    id: "aniversario",
    rotulo: "Seu aniversário",
    curta: true,
    vale: (dia) => {
      const md = dia.pessoa.aniversario;
      if (!md || !/^\d{2}-\d{2}$/.test(md)) return null;
      const r = naDataFixa(dia, md);
      if (!r) return null;
      if (!r.antes) return { frase: "Feliz aniversário! Que o seu dia seja leve." };
      const feriado = dia.feriados.has(r.data);
      return { frase: `${quando(dia.hoje, r.data)} é o seu aniversário${feriado ? ", e feriado" : ""}. Parabéns adiantado!`, citaAmanha: feriado };
    },
  },
  {
    id: "aniversario-de-casa",
    rotulo: "Aniversário de casa",
    curta: true,
    vale: (dia) => {
      const adm = dia.pessoa.admissao;
      if (!adm || !/^\d{4}-\d{2}-\d{2}$/.test(adm)) return null;
      const r = naDataFixa(dia, mesDia(adm));
      if (!r) return null;
      const anos = anosAte(adm, r.data);
      if (anos < 1) return null;
      const tempo = anos === 1 ? "1 ano" : `${anos} anos`;
      if (!r.antes) return { frase: `Hoje você completa ${tempo} de casa. Obrigado por fazer parte!` };
      const feriado = dia.feriados.has(r.data);
      return { frase: `${quando(dia.hoje, r.data)} você completa ${tempo} de casa${feriado ? ", num feriado" : ""}. Obrigado por fazer parte!`, citaAmanha: feriado };
    },
  },
  {
    id: "natal",
    rotulo: "Natal",
    vale: ({ md }) => (md === "12-24" || md === "12-25" ? { frase: "Feliz Natal! Bom trabalho a quem está por aqui." } : null),
  },
  {
    // 26/12 a 05/01 (até 07/12/2026 ia a 02/01): a primeira semana de janeiro ainda é de ano-novo.
    id: "ano-novo",
    rotulo: "Ano-novo",
    vale: ({ md }) => {
      if (md >= "12-26") return { frase: "Boas festas e um bom começo de ano." };
      if (md <= "01-05") return { frase: "Feliz ano novo! Um bom começo de ano para você." };
      return null;
    },
  },
  // As datas de um dia ganham das janelas de vários dias (Carnaval, Páscoa, retas de prazo, semanas): elas perdem um dia, a data perderia o ano.
  {
    // A sexta depois da quarta quinta-feira de novembro.
    id: "black-friday",
    rotulo: "Black Friday",
    curta: true,
    vale: ({ hoje, ano }) => {
      const primeiro = `${ano}-11-01`;
      const quinta = somarDias(primeiro, ((3 - diaDaSemana(primeiro) + 7) % 7) + 21);
      return hoje === somarDias(quinta, 1) ? { frase: "Black Friday: dia de vendas fortes para os clientes do comércio." } : null;
    },
  },
  dataDoAno("dia-do-contador", "Dia do Contador", "04-25", "o Dia do Contador", "Parabéns a quem faz os números fecharem."),
  dataDoAno("dia-da-mulher", "Dia da Mulher", "03-08", "o Dia Internacional da Mulher", "Um abraço a todas as mulheres do escritório."),
  dataDoAno("dia-do-cliente", "Dia do Cliente", "09-15", "o Dia do Cliente", "Um bom dia para agradecer a quem confia no escritório."),
  dataDoAno("dia-das-criancas", "Dia das Crianças", "10-12", "o Dia das Crianças", "Um abraço às crianças da família do escritório."),
  dataDoAno("meio-ambiente", "Meio Ambiente", "06-05", "o Dia do Meio Ambiente", "Que tal imprimir só o que precisa?"),
  dataDoAno("dia-da-arvore", "Dia da Árvore", "09-21", "o Dia da Árvore", "A primavera está chegando."),
  dataDoAno("folclore", "Folclore", "08-22", "o Dia do Folclore", "Se a pasta sumiu, foi o Saci."),
  dataDoAno("dia-do-amigo", "Dia do Amigo", "07-20", "o Dia do Amigo", "Um café com os colegas cai bem."),
  dataDoAno("dia-do-cafe", "Dia do Café", "10-01", "o Dia Internacional do Café", "O combustível oficial do fechamento."),
  {
    // Do sábado de Carnaval à Quarta-feira de Cinzas.
    id: "carnaval",
    rotulo: "Carnaval",
    vale: ({ hoje, ano }) => {
      const pascoa = domingoDePascoa(ano);
      return hoje >= somarDias(pascoa, -50) && hoje <= somarDias(pascoa, -46) ? { frase: "Semana de Carnaval. Bom trabalho a quem está no escritório!" } : null;
    },
  },
  {
    // Da Sexta-feira Santa à segunda depois da Páscoa; a quinta continua a véspera do feriado.
    id: "pascoa",
    rotulo: "Páscoa",
    vale: ({ hoje, ano }) => {
      const pascoa = domingoDePascoa(ano);
      if (hoje < somarDias(pascoa, -2) || hoje > somarDias(pascoa, 1)) return null;
      return { frase: hoje < pascoa ? "Bom feriado de Páscoa!" : "Feliz Páscoa! Que sobre chocolate para a semana." };
    },
  },
  {
    // Os 5 dias úteis até o último dia útil de maio, o prazo da declaração nos últimos anos.
    id: "imposto-de-renda",
    rotulo: "Imposto de Renda",
    curta: true,
    vale: (dia) => {
      const r = reta(dia, `${dia.ano}-05-31`, 5);
      if (!r) return null;
      return { frase: dia.hoje === r.prazo ? "Último dia para entregar a declaração do Imposto de Renda." : `Reta final do Imposto de Renda: o prazo é ${prazoNaFrase(r.prazo)}.` };
    },
  },
  {
    // Os 3 dias úteis até cada parcela: 30/11 (1ª) e 20/12 (2ª), antecipando quando não é dia útil.
    id: "decimo-terceiro",
    rotulo: "13º salário",
    curta: true,
    vale: (dia) => {
      for (const [dataLegal, parcela] of [[`${dia.ano}-11-30`, "1ª"], [`${dia.ano}-12-20`, "2ª"]] as const) {
        const r = reta(dia, dataLegal, 3);
        if (!r) continue;
        return { frase: dia.hoje === r.prazo ? `Hoje é o prazo da ${parcela} parcela do 13º salário.` : `A ${parcela} parcela do 13º salário vence ${prazoNaFrase(r.prazo)}.` };
      }
      return null;
    },
  },
  semanaDoDomingo("dia-das-maes", "Dia das Mães", 5, "Dia das Mães", "Um abraço a todas as mães do escritório."),
  semanaDoDomingo("dia-dos-pais", "Dia dos Pais", 8, "Dia dos Pais", "Um abraço a todos os pais do escritório."),
  {
    id: "vespera",
    rotulo: "Feriado amanhã",
    vale: ({ hoje, feriados }) => {
      const nome = feriados.get(somarDias(hoje, 1));
      return nome && !feriados.has(hoje) ? { frase: `Amanhã é feriado: ${nome}.` } : null;
    },
  },
  {
    // Santo Antônio (13/06), São João (24/06) e São Pedro (29/06).
    id: "festa-junina",
    rotulo: "Festa junina",
    vale: ({ md }) => (md >= "06-12" && md <= "06-30" ? { frase: "Época de festa junina. Bom trabalho!" } : null),
  },
  {
    id: "fechamento",
    rotulo: "Fechamento do ano",
    vale: ({ md }) => (md >= "12-01" && md <= "12-23" ? { frase: FRASE_DO_MES[11]! } : null),
  },
];

/** A ordem das regras, para o teste conferir com `IDS_DAS_OCASIOES`. */
export const ORDEM_DAS_REGRAS: readonly IdDaOcasiao[] = [...REGRAS.map((r) => r.id), "verao", "outono", "inverno", "primavera"];

/**
 * A ocasião de `hoje`: a primeira de `REGRAS` que vale e, sem nenhuma, a
 * estação. `feriados` são os do escritório (nacionais + cadastrados),
 * "AAAA-MM-DD" → nome. `pessoa` traz as datas da própria pessoa.
 *
 * Quando uma data curta ganha da véspera de feriado, a frase leva "Amanhã é
 * feriado: …" no fim.
 */
export function ocasiaoDoDia(hoje: string, feriados: ReadonlyMap<string, string>, pessoa: DatasDaPessoa = {}): OcasiaoDoDia {
  const dia: Dia = { hoje, ano: Number(hoje.slice(0, 4)), md: mesDia(hoje), feriados, pessoa };
  for (const regra of REGRAS) {
    const r = regra.vale(dia);
    if (!r) continue;
    let frase = r.frase;
    const feriadoDeAmanha = feriados.get(somarDias(hoje, 1));
    if (regra.curta && !r.citaAmanha && feriadoDeAmanha && !feriados.has(hoje)) frase += ` Amanhã é feriado: ${feriadoDeAmanha}.`;
    return { id: regra.id, rotulo: regra.rotulo, frase };
  }
  const estacao = estacaoDoDia(hoje);
  return { id: estacao, rotulo: ESTACAO[estacao], frase: FRASE_DO_MES[Number(hoje.slice(5, 7)) - 1]! };
}

/** "MM-DD" de uma data de nascimento gravada ("AAAA-MM-DD…" ou `Date`), ou `null`. */
export function mesDiaDoNascimento(data: Date | string | null | undefined): string | null {
  if (!data) return null;
  const iso = typeof data === "string" ? data.slice(0, 10) : data.toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.slice(5) : null;
}

/** "12 de março" de um "MM-DD". */
export function aniversarioPorExtenso(md: string): string {
  const [m, d] = md.split("-").map(Number);
  return `${d} de ${MESES[m! - 1] ?? ""}`;
}

/** Confere o "MM-DD" do aniversário digitado: mês 1–12 e dia que existe no mês (29/02 vale). */
export function lerAniversario(dia: unknown, mes: unknown): string | null {
  const d = Number(dia);
  const m = Number(mes);
  if (!Number.isInteger(d) || !Number.isInteger(m) || m < 1 || m > 12 || d < 1 || d > diasNoMes(2024, m)) return null;
  return `${p2(m)}-${p2(d)}`;
}
