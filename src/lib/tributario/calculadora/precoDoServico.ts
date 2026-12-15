// Preço do serviço em 2027 (15/12/2026, MEL-1354): "quanto eu cobro em 2027?".
//
// Em 2027 a CBS e o IBS entram somados ao total da nota, fora do valor do
// serviço, e o PIS e a Cofins saem. Quem cobra R$ 1.000 hoje (com o ISS
// dentro) passa a emitir R$ 1.000 + IBS/CBS, a menos que ajuste o valor. Este
// simulador mostra lado a lado: hoje, 2027 sem ajuste e 2027 com o ajuste —
// mantendo o total de hoje (acha o valor do serviço que fecha no mesmo total)
// ou aplicando um percentual sobre o valor de hoje.
//
// A base do IBS e da CBS não inclui o ISS (LC 214/2025, art. 12, § 2º, V, de
// 2026 a 2032). As alíquotas do ano vêm de `cronograma.ts`; ano sem número
// oficial não calcula ("a confirmar"), nunca estima.
//
// Arredondamento: cada valor em centavos. O IBS é a soma do estadual e do
// municipal, arredondada uma vez só (na nota cada parte arredonda à parte e
// pode dar um centavo de diferença).
//
// Regras puras, sem rede: a tela da equipe, a do portal e os testes usam igual.

import { lerNumeroDigitado } from "../numeroDigitado";
import { anoDoCronograma, type FonteDaAliquota } from "./cronograma";

export const ANO_DO_PRECO_DO_SERVICO = 2027;
/** Teto do ISS (LC 116/2003, art. 8º, II). */
export const ISS_MAXIMO = 5;

export const BASE_SEM_ISS: FonteDaAliquota = {
  norma: "LC 214/2025, art. 12, § 2º, V",
  data: "16/01/2025",
  url: "https://www.planalto.gov.br/ccivil_03/leis/lcp/Lcp214compilado.htm",
};
export const FIM_DO_PIS_COFINS: FonteDaAliquota = {
  norma: "EC 132/2023, art. 126 do ADCT",
  data: "20/12/2023",
  url: "https://www.planalto.gov.br/ccivil_03/constituicao/Emendas/Emc/emc132.htm",
};

export type ModoDoAjuste = "manterTotal" | "percentual";

export type EntradaDoPreco = {
  /** O valor do serviço hoje, em reais, com o ISS dentro ("1.000,00"). */
  valorHoje: string;
  /** O ISS em % ("5"). */
  iss: string;
  modo: ModoDoAjuste;
  /** O reajuste em % no modo "percentual" ("0", "3,5", "-2"). */
  percentual: string;
};

export type CampoDoPreco = "valorHoje" | "iss" | "percentual";
export type ProblemaDoPreco = { campo: CampoDoPreco; mensagem: string };

/** Uma coluna do quadro: tudo em reais. */
export type ColunaDoPreco = {
  /** O valor do serviço (o "valor unitário" da nota), com o ISS dentro. */
  servico: number;
  iss: number;
  /** A base do IBS e da CBS: o serviço sem o ISS. `null` hoje (não há IBS/CBS a pagar). */
  base: number | null;
  cbs: number;
  ibs: number;
  /** O total da nota: o serviço mais o IBS e a CBS. */
  total: number;
};

export type AliquotasDoAno = {
  ano: number;
  cbs: number;
  /** IBS estadual + municipal. */
  ibs: number;
  fontes: FonteDaAliquota[];
};

export type PrecoDoServico =
  | { situacao: "vazio" }
  | { situacao: "problemas"; problemas: ProblemaDoPreco[] }
  | { situacao: "aConfirmar"; ano: number; faltando: string[] }
  | {
      situacao: "calculado";
      aliquotas: AliquotasDoAno;
      hoje: ColunaDoPreco;
      semAjuste: ColunaDoPreco;
      comAjuste: ColunaDoPreco;
      /** Quanto o cliente paga a mais (positivo) ou a menos (negativo) que hoje, com o ajuste. */
      diferencaParaOCliente: number;
      /** Quanto o valor do serviço mudou com o ajuste, em relação a hoje. */
      diferencaNoServico: number;
    };

const centavos = (reais: number) => Math.round(reais * 100 + (reais >= 0 ? 1e-7 : -1e-7));
const reais = (c: number) => c / 100;

/** As alíquotas do ano, do cronograma; `null` nas que ainda não têm número oficial. */
export function aliquotasDoAno(ano: number): { aliquotas: AliquotasDoAno | null; faltando: string[] } {
  const a = anoDoCronograma(ano);
  if (!a) return { aliquotas: null, faltando: ["CBS", "IBS estadual", "IBS municipal"] };
  const faltando = [
    a.cbs.valor === null ? "CBS" : null,
    a.ibsUf.valor === null ? "IBS estadual" : null,
    a.ibsMun.valor === null ? "IBS municipal" : null,
  ].filter((n): n is string => n !== null);
  if (a.cbs.valor === null || a.ibsUf.valor === null || a.ibsMun.valor === null) return { aliquotas: null, faltando };
  const fontes: FonteDaAliquota[] = [];
  for (const f of [a.cbs.fonte, a.ibsUf.fonte, a.ibsMun.fonte]) {
    if (f && !fontes.some((x) => x.norma === f.norma)) fontes.push(f);
  }
  return { aliquotas: { ano, cbs: a.cbs.valor, ibs: Math.round((a.ibsUf.valor + a.ibsMun.valor) * 10000) / 10000, fontes }, faltando: [] };
}

/** A coluna de um ano com IBS/CBS, a partir do valor do serviço em centavos. */
export function colunaDoAno(servicoEmCentavos: number, issPercentual: number, aliquotas: Pick<AliquotasDoAno, "cbs" | "ibs">): ColunaDoPreco {
  const iss = centavos(reais(servicoEmCentavos) * (issPercentual / 100));
  const base = servicoEmCentavos - iss;
  const cbs = centavos(reais(base) * (aliquotas.cbs / 100));
  const ibs = centavos(reais(base) * (aliquotas.ibs / 100));
  return { servico: reais(servicoEmCentavos), iss: reais(iss), base: reais(base), cbs: reais(cbs), ibs: reais(ibs), total: reais(servicoEmCentavos + cbs + ibs) };
}

/**
 * O valor do serviço que fecha no total pedido. Parte da conta exata
 * (total ÷ (1 + (1 − ISS) × alíquota)) e procura, a um ou dois centavos dela, o
 * valor cujo total chega mais perto, sem passar do pedido no empate.
 */
export function servicoQueFechaNoTotal(totalEmCentavos: number, issPercentual: number, aliquotas: Pick<AliquotasDoAno, "cbs" | "ibs">): number {
  const fator = 1 + (1 - issPercentual / 100) * ((aliquotas.cbs + aliquotas.ibs) / 100);
  const estimado = Math.round(totalEmCentavos / fator);
  let melhor = estimado;
  let melhorDistancia = Infinity;
  for (let d = -2; d <= 2; d++) {
    const candidato = estimado + d;
    if (candidato < 0) continue;
    const total = centavos(colunaDoAno(candidato, issPercentual, aliquotas).total);
    const distancia = Math.abs(total - totalEmCentavos);
    const passou = total > totalEmCentavos;
    if (distancia < melhorDistancia || (distancia === melhorDistancia && !passou && candidato > melhor)) {
      melhor = candidato;
      melhorDistancia = distancia;
    }
  }
  return melhor;
}

export function calcularPrecoDoServico(entrada: EntradaDoPreco, ano: number = ANO_DO_PRECO_DO_SERVICO): PrecoDoServico {
  if (entrada.valorHoje.trim() === "") return { situacao: "vazio" };

  const problemas: ProblemaDoPreco[] = [];
  const valor = lerNumeroDigitado(entrada.valorHoje, true);
  if (typeof valor !== "number" || valor <= 0) problemas.push({ campo: "valorHoje", mensagem: "Informe o valor de hoje em reais, maior que zero." });

  const iss = entrada.iss.trim() === "" ? 0 : lerNumeroDigitado(entrada.iss, false);
  if (typeof iss !== "number" || iss < 0 || iss > ISS_MAXIMO) problemas.push({ campo: "iss", mensagem: `O ISS vai de 0% a ${ISS_MAXIMO}%.` });

  let reajuste = 0;
  if (entrada.modo === "percentual") {
    const p = entrada.percentual.trim() === "" ? 0 : lerNumeroDigitado(entrada.percentual, false);
    if (typeof p !== "number" || p <= -100) problemas.push({ campo: "percentual", mensagem: "O percentual é um número maior que −100 (negativo é desconto)." });
    else reajuste = p;
  }

  if (problemas.length > 0 || typeof valor !== "number" || typeof iss !== "number") return { situacao: "problemas", problemas };

  const { aliquotas, faltando } = aliquotasDoAno(ano);
  if (!aliquotas) return { situacao: "aConfirmar", ano, faltando };

  const hojeEmCentavos = centavos(valor);
  const issHoje = centavos(valor * (iss / 100));
  const hoje: ColunaDoPreco = { servico: reais(hojeEmCentavos), iss: reais(issHoje), base: null, cbs: 0, ibs: 0, total: reais(hojeEmCentavos) };
  const semAjuste = colunaDoAno(hojeEmCentavos, iss, aliquotas);
  const servicoAjustado =
    entrada.modo === "manterTotal" ? servicoQueFechaNoTotal(hojeEmCentavos, iss, aliquotas) : centavos(reais(hojeEmCentavos) * (1 + reajuste / 100));
  const comAjuste = colunaDoAno(servicoAjustado, iss, aliquotas);

  return {
    situacao: "calculado",
    aliquotas,
    hoje,
    semAjuste,
    comAjuste,
    diferencaParaOCliente: reais(centavos(comAjuste.total) - hojeEmCentavos),
    diferencaNoServico: reais(servicoAjustado - hojeEmCentavos),
  };
}
