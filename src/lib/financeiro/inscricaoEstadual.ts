// Inscrição estadual e "contribuinte do ICMS" do cliente ou fornecedor
// (09/12/2026, MEL-1295 — retorno do BPO no CHA-21). Puro, sem banco.
//
// O indicador segue o da NF-e (`indIEDest` do destinatário):
//
// - **1** — contribuinte do ICMS, com a IE informada;
// - **2** — contribuinte isento de inscrição: a IE fica vazia (desde a NF-e
//   3.10 a palavra "ISENTO" não vai mais no campo da IE);
// - **9** — não contribuinte, com ou sem IE.
//
// A IE é conferida no **formato** da UF da ficha (quantos dígitos cada estado
// usa, pelas regras do SINTEGRA em http://www.sintegra.gov.br/insc_est.html).
// O dígito verificador não é conferido aqui: são 27 regras diferentes, e uma
// regra errada recusaria IE válida — quem confere é a SEFAZ, na emissão.
//
// A IE não vem da consulta do CNPJ: a BrasilAPI não traz, e as fontes que
// trazem pedem contrato, captcha ou certificado (ver o MEL-1295). O
// preenchimento é manual.

export const INDICADORES_DO_ICMS = ["1", "2", "9"] as const;
export type IndicadorDoIcms = (typeof INDICADORES_DO_ICMS)[number];

export const ROTULO_DO_INDICADOR: Record<IndicadorDoIcms, string> = {
  "1": "Contribuinte (com IE)",
  "2": "Contribuinte isento de inscrição",
  "9": "Não contribuinte",
};

export function indicadorDoIcms(valor: string | null | undefined): IndicadorDoIcms | null {
  return (INDICADORES_DO_ICMS as readonly string[]).includes(valor ?? "") ? (valor as IndicadorDoIcms) : null;
}

/**
 * Quantos dígitos a IE tem em cada UF (com os zeros à esquerda). Onde a UF
 * trocou de formato e os dois convivem, os dois valem: BA (8 e 9), PE (9 do
 * e-Fisco e 14 do CACEPE), RN (9 e 10), RO (9 e 14), TO (9 e 11). MT aceita de
 * 9 a 11 porque o cadastro costuma vir sem os zeros da frente.
 */
const DIGITOS_POR_UF: Record<string, readonly number[]> = {
  AC: [13],
  AL: [9],
  AM: [9],
  AP: [9],
  BA: [8, 9],
  CE: [9],
  DF: [13],
  ES: [9],
  GO: [9],
  MA: [9],
  MG: [13],
  MS: [9],
  MT: [9, 10, 11],
  PA: [9],
  PB: [9],
  PE: [9, 14],
  PI: [9],
  PR: [10],
  RJ: [8],
  RN: [9, 10],
  RO: [9, 14],
  RR: [9],
  RS: [10],
  SC: [9],
  SE: [9],
  SP: [12],
  TO: [9, 11],
};

/** "123.456.789-0", " 12 345 " → só dígitos; o "P" do produtor rural de SP fica, em maiúscula. "isento" → "ISENTO". */
export function normalizarIe(valor: string | null | undefined): string {
  const v = (valor ?? "").trim().toUpperCase();
  if (v === "ISENTO" || v === "ISENTA") return "ISENTO";
  const rural = v.startsWith("P");
  const digitos = v.replace(/\D/g, "");
  return rural ? `P${digitos}` : digitos;
}

/** Texto não vazio só com 0–9, sem regex (o Semgrep barra regex em entrada do usuário). */
function soDigitos(texto: string): boolean {
  if (!texto) return false;
  for (const c of texto) if (c < "0" || c > "9") return false;
  return true;
}

function emLista(ns: readonly number[]): string {
  return ns.length === 1 ? String(ns[0]) : `${ns.slice(0, -1).join(", ")} ou ${ns[ns.length - 1]}`;
}

/**
 * Confere o formato da IE (já normalizada) na UF. Sem UF, só o tamanho que
 * alguma UF usa. Devolve a mensagem de erro, ou `null` quando está no formato.
 */
export function erroDoFormatoDaIe(ie: string, uf: string | null | undefined): string | null {
  const estado = (uf ?? "").toUpperCase();
  if (ie.startsWith("P")) {
    if (estado && estado !== "SP") return "IE com \"P\" é a do produtor rural de SP; confira a UF.";
    const resto = ie.slice(1);
    return resto.length === 12 && soDigitos(resto) ? null : "IE de produtor rural de SP é \"P\" seguido de 12 dígitos.";
  }
  if (!soDigitos(ie)) return "Inscrição estadual aceita só números (ou \"P\" do produtor rural de SP).";
  if ([...ie].every((c) => c === "0")) return "Inscrição estadual só com zeros não existe.";
  const tamanhos = DIGITOS_POR_UF[estado];
  if (!tamanhos) {
    return ie.length >= 8 && ie.length <= 14 ? null : "Inscrição estadual tem de 8 a 14 dígitos.";
  }
  if (tamanhos.includes(ie.length)) return null;
  return `A inscrição estadual de ${estado} tem ${emLista(tamanhos)} dígitos (com os zeros da frente); esta tem ${ie.length}.`;
}

/**
 * UFs cuja SEFAZ recusa a NF-e para destinatário "contribuinte isento de
 * inscrição" (rejeição 805), segundo a ajuda do Omie
 * (https://ajuda.omie.com.br/pt-BR/articles/6610038, lida em 09/12/2026).
 * É aviso na tela, não recusa: a ficha pode ser de quem só compra serviço.
 */
export const UFS_QUE_RECUSAM_ISENTO: readonly string[] = ["AM", "BA", "CE", "GO", "MG", "MS", "MT", "PA", "PE", "RN", "SE", "SP"];

export function ufRecusaIsento(uf: string | null | undefined): boolean {
  return UFS_QUE_RECUSAM_ISENTO.includes((uf ?? "").toUpperCase());
}

export type DadosFiscais = {
  stateRegistration: string | null;
  icmsTaxpayer: IndicadorDoIcms | null;
  simplesNacional: "S" | "N" | null;
};

/**
 * Os três campos fiscais da ficha, juntos — um depende do outro:
 *
 * - "ISENTO" digitado na IE vira o indicador 2 com a IE vazia;
 * - o indicador 1 pede a IE; o 2 não aceita IE (quem tem IE não é isento);
 * - IE sem indicador vale como 1: quem informou a inscrição é contribuinte;
 * - o Simples é "S", "N" ou não informado.
 */
export function validarDadosFiscais(
  entrada: { stateRegistration: string | null; icmsTaxpayer: string | null; simplesNacional: string | null },
  uf: string | null
): { ok: true; dados: DadosFiscais } | { ok: false; erro: string } {
  let ie = normalizarIe(entrada.stateRegistration) || null;
  const bruto = (entrada.icmsTaxpayer ?? "").trim();
  let indicador = bruto === "" ? null : indicadorDoIcms(bruto);
  if (bruto !== "" && !indicador) return { ok: false, erro: "Contribuinte do ICMS: escolha 1, 2 ou 9." };

  if (ie === "ISENTO") {
    if (indicador === "1") return { ok: false, erro: "Contribuinte com IE precisa do número da inscrição; para isento, escolha \"Contribuinte isento de inscrição\"." };
    ie = null;
    indicador = indicador ?? "2";
  }
  if (ie) {
    const erro = erroDoFormatoDaIe(ie, uf);
    if (erro) return { ok: false, erro };
    if (indicador === "2") return { ok: false, erro: "Contribuinte isento não tem inscrição estadual: apague a IE ou escolha \"Contribuinte (com IE)\"." };
    indicador = indicador ?? "1";
  } else if (indicador === "1") {
    return { ok: false, erro: "Informe a inscrição estadual do contribuinte do ICMS." };
  }

  const simples = (entrada.simplesNacional ?? "").trim().toUpperCase();
  if (simples !== "" && simples !== "S" && simples !== "N") return { ok: false, erro: "Optante do Simples: Sim, Não ou não informado." };
  return { ok: true, dados: { stateRegistration: ie, icmsTaxpayer: indicador, simplesNacional: simples === "" ? null : (simples as "S" | "N") } };
}

/** O resumo da linha do bloco recolhível: "Contribuinte · IE 1234567890 · Simples". */
export function resumoFiscal(f: { stateRegistration?: string | null; icmsTaxpayer?: string | null; simplesNacional?: string | null }): string {
  const indicador = indicadorDoIcms(f.icmsTaxpayer);
  const partes = [
    indicador === "1" ? "Contribuinte" : indicador === "2" ? "Isento" : indicador === "9" ? "Não contribuinte" : null,
    f.stateRegistration ? `IE ${f.stateRegistration}` : null,
    f.simplesNacional === "S" ? "Simples" : f.simplesNacional === "N" ? "Fora do Simples" : null,
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Não informado";
}
