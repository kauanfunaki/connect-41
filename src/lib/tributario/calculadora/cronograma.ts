// As alíquotas da reforma ano a ano, com a fonte de cada número (15/12/2026).
//
// A calculadora da Receita só tem as alíquotas de 2026 na base dela; de 2027 em
// diante a consulta volta 404 e a pessoa precisava digitar tudo. Aqui ficam as
// que já estão em lei ou em resolução do Senado, para a tela preencher os
// campos e dizer de onde veio cada número. O que ainda não foi fixado fica
// `null` — "a confirmar" na tela —, nunca uma estimativa.
//
// Regras puras, sem rede: a tela da equipe, a do portal e os testes usam igual.
//
// Quando sair número novo (o Senado fixa a referência da CBS todo ano até 2033,
// e a do IBS de 2029 em diante), é só preencher o ano aqui com a fonte e a data.

import { dataValida, type AliquotasDeReferencia } from "./regras";

export type FonteDaAliquota = {
  /** "LC 214/2025, art. 346". */
  norma: string;
  /** DD/MM/AAAA: a data da norma (ou da aprovação, na resolução do Senado). */
  data: string;
  url: string;
};

/** `valor` em %; `null` é "a confirmar": ainda não há número oficial para o ano. */
export type AliquotaPrevista = { valor: number | null; fonte: FonteDaAliquota | null };

export type AnoDoCronograma = {
  ano: number;
  cbs: AliquotaPrevista;
  ibsUf: AliquotaPrevista;
  ibsMun: AliquotaPrevista;
  /** O que acontece com os tributos antigos no ano, numa frase. */
  tributosAntigos: string;
};

const LC_214 = "https://www.planalto.gov.br/ccivil_03/leis/lcp/Lcp214compilado.htm";
const EC_132 = "https://www.planalto.gov.br/ccivil_03/constituicao/Emendas/Emc/emc132.htm";
const SENADO_CBS_2027 =
  "https://www12.senado.leg.br/noticias/materias/2026/12/09/senado-fixa-em-10-5-a-aliquota-de-referencia-da-cbs-novo-tributo-para-2027";

const lc214 = (artigo: string): FonteDaAliquota => ({ norma: `LC 214/2025, ${artigo}`, data: "16/01/2025", url: LC_214 });

/**
 * A alíquota de referência da CBS de 2027, fixada pelo Senado: 10,5%. O
 * Plenário aprovou o PRS 76/2026 em 09/12/2026. O número da resolução publicada
 * no Diário Oficial ainda está a confirmar — por isso a fonte cita o projeto.
 */
export const REFERENCIA_DA_CBS_2027 = 10.5;
/** Em 2027 e 2028 a CBS cai 0,1 ponto, o tamanho do IBS do período (LC 214/2025, art. 347). */
export const REDUCAO_DA_CBS_2027_2028 = 0.1;

const CBS_2027: AliquotaPrevista = {
  valor: Math.round((REFERENCIA_DA_CBS_2027 - REDUCAO_DA_CBS_2027_2028) * 100) / 100,
  fonte: { norma: "Senado Federal, PRS 76/2026 (referência de 10,5%), com a redução de 0,1 ponto da LC 214/2025, art. 347", data: "09/12/2026", url: SENADO_CBS_2027 },
};

const A_CONFIRMAR: AliquotaPrevista = { valor: null, fonte: null };
const IBS_2027_2028 = (): Pick<AnoDoCronograma, "ibsUf" | "ibsMun"> => ({
  ibsUf: { valor: 0.05, fonte: lc214("art. 344") },
  ibsMun: { valor: 0.05, fonte: lc214("art. 344") },
});

/** De 2029 a 2032 o ICMS e o ISS caem a 9/10, 8/10, 7/10 e 6/10 das alíquotas de hoje (EC 132/2023, ADCT art. 128). */
const icmsIss = (fracao: number) =>
  `ICMS e ISS cobrados a ${Math.round(fracao * 100)}% das alíquotas atuais (EC 132/2023, art. 128 do ADCT). O IBS cresce no lugar deles.`;

export const CRONOGRAMA_DA_REFORMA: readonly AnoDoCronograma[] = [
  {
    ano: 2026,
    cbs: { valor: 0.9, fonte: lc214("art. 346") },
    ibsUf: { valor: 0.1, fonte: lc214("art. 343") },
    ibsMun: { valor: 0, fonte: lc214("art. 343") },
    tributosAntigos:
      "Ano de teste: tudo segue como hoje. O que for pago de CBS e IBS é compensado com o PIS e a Cofins (LC 214/2025, art. 348). Não vale para o Simples Nacional.",
  },
  {
    ano: 2027,
    cbs: CBS_2027,
    ...IBS_2027_2028(),
    tributosAntigos:
      "A CBS substitui o PIS e a Cofins, que deixam de existir; o IPI vai a zero, menos para o que é feito na Zona Franca de Manaus; começa o Imposto Seletivo (EC 132/2023, art. 126 do ADCT). ICMS e ISS seguem iguais.",
  },
  {
    ano: 2028,
    cbs: A_CONFIRMAR,
    ...IBS_2027_2028(),
    tributosAntigos: "Igual a 2027. A alíquota da CBS de 2028 ainda vai ser fixada pelo Senado (cai 0,1 ponto, como em 2027).",
  },
  { ano: 2029, cbs: A_CONFIRMAR, ibsUf: A_CONFIRMAR, ibsMun: A_CONFIRMAR, tributosAntigos: icmsIss(0.9) },
  { ano: 2030, cbs: A_CONFIRMAR, ibsUf: A_CONFIRMAR, ibsMun: A_CONFIRMAR, tributosAntigos: icmsIss(0.8) },
  { ano: 2031, cbs: A_CONFIRMAR, ibsUf: A_CONFIRMAR, ibsMun: A_CONFIRMAR, tributosAntigos: icmsIss(0.7) },
  { ano: 2032, cbs: A_CONFIRMAR, ibsUf: A_CONFIRMAR, ibsMun: A_CONFIRMAR, tributosAntigos: icmsIss(0.6) },
  {
    ano: 2033,
    cbs: A_CONFIRMAR,
    ibsUf: A_CONFIRMAR,
    ibsMun: A_CONFIRMAR,
    tributosAntigos: "Sistema completo: ICMS e ISS deixam de existir (EC 132/2023, art. 129 do ADCT). Ficam CBS, IBS e Imposto Seletivo.",
  },
];

/** A fonte geral do cronograma, para o rodapé do bloco. */
export const FONTES_DO_CRONOGRAMA: readonly FonteDaAliquota[] = [
  { norma: "EC 132/2023", data: "20/12/2023", url: EC_132 },
  { norma: "LC 214/2025 (texto com as mudanças da LC 227/2026)", data: "16/01/2025", url: LC_214 },
  CBS_2027.fonte as FonteDaAliquota,
];

export function anoDoCronograma(ano: number): AnoDoCronograma | null {
  return CRONOGRAMA_DA_REFORMA.find((a) => a.ano === ano) ?? null;
}

/** De onde veio a alíquota no campo: da base da Receita, da lei (ou do Senado), ou de lugar nenhum ainda. */
export type OrigemDaAliquota = "receita" | "lei" | null;

export type ReferenciaCompleta = {
  aliquotas: AliquotasDeReferencia;
  origem: { cbs: OrigemDaAliquota; ibsUf: OrigemDaAliquota; ibsMun: OrigemDaAliquota };
  /** As fontes das alíquotas que vieram da lei, sem repetir. */
  fontes: FonteDaAliquota[];
  /** Os tributos sem número oficial para o ano ("CBS"). */
  aConfirmar: string[];
};

const NOME: Record<keyof AliquotasDeReferencia, string> = { cbs: "CBS", ibsUf: "IBS estadual", ibsMun: "IBS municipal" };

/**
 * As alíquotas da data: as da Receita quando a base dela tem; senão, as da lei
 * para o ano; senão, `null` (a confirmar). A da Receita vence porque é a que a
 * calculadora oficial usaria sozinha — de 2027 em diante a base dela ainda não
 * tem nenhuma.
 */
export function referenciaCompleta(daReceita: AliquotasDeReferencia | null, data: string): ReferenciaCompleta {
  const doAno = dataValida(data) ? anoDoCronograma(Number(data.slice(0, 4))) : null;
  const aliquotas: AliquotasDeReferencia = { cbs: null, ibsUf: null, ibsMun: null };
  const origem: ReferenciaCompleta["origem"] = { cbs: null, ibsUf: null, ibsMun: null };
  const fontes: FonteDaAliquota[] = [];
  const aConfirmar: string[] = [];
  for (const campo of ["cbs", "ibsUf", "ibsMun"] as const) {
    const receita = daReceita?.[campo] ?? null;
    const lei = doAno?.[campo] ?? A_CONFIRMAR;
    if (receita !== null) {
      aliquotas[campo] = receita;
      origem[campo] = "receita";
    } else if (lei.valor !== null) {
      aliquotas[campo] = lei.valor;
      origem[campo] = "lei";
      if (lei.fonte && !fontes.some((f) => f.norma === lei.fonte?.norma)) fontes.push(lei.fonte);
    } else aConfirmar.push(NOME[campo]);
  }
  return { aliquotas, origem, fontes, aConfirmar };
}

/** "LC 214/2025, art. 344 (16/01/2025)". */
export function citarFonte(f: FonteDaAliquota): string {
  return `${f.norma} (${f.data})`;
}
