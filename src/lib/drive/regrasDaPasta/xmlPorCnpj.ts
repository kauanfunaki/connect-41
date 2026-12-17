// A regra "Separar XMLs por empresa e mês" (17/12/2026, FUN-1420). Substitui o
// robô separador de XMLs do Victor, com as mesmas decisões:
//
// - a pasta é o CNPJ (ou CPF) de quem emitiu, só os caracteres, e dentro dela o
//   mês "AAAA-MM" da emissão. No evento (cancelamento, carta de correção), o
//   autor e a data do evento;
// - o CNPJ com letras, que começa em 2026, é aceito;
// - o mês é o da data como está escrita, sem converter fuso.
//
// Puro: recebe o texto do XML.

import { abrirXml, acharPrimeira, txt } from "./arvoreXml";

/** Os blocos cujo `<emit>` diz a empresa: NF-e e NFC-e, CT-e, MDF-e, NF3-e, NFCom e BP-e. */
const DOCUMENTOS = ["infNFe", "infCte", "infMDFe", "infNF3e", "infNFCom", "infBPe"] as const;
const BLOCOS: ReadonlySet<string> = new Set([...DOCUMENTOS, "infEvento"]);

const NOME_DO_DOCUMENTO: Record<string, string> = {
  infNFe: "NF-e",
  infCte: "CT-e",
  infMDFe: "MDF-e",
  infNF3e: "NF3-e",
  infNFCom: "NFCom",
  infBPe: "BP-e",
  infEvento: "evento",
};

export type DonoDoXml = { documento: string; mes: string; tipo: string };

export function donoDoXml(xml: string): ({ ok: true } & DonoDoXml) | { ok: false; motivo: string } {
  const raiz = abrirXml(xml);
  if (!raiz) return { ok: false, motivo: "Não deu para ler o XML: o arquivo pode estar corrompido." };
  const bloco = acharPrimeira(raiz, BLOCOS);
  if (!bloco) return { ok: false, motivo: "Não reconheci o documento: não é NF-e, CT-e, MDF-e nem evento." };
  const evento = bloco.nome === "infEvento";
  const tipo = NOME_DO_DOCUMENTO[bloco.nome];
  const dono = evento ? [] : ["emit"];
  const cnpj = txt(bloco.no, ...dono, "CNPJ").replace(/[.\-/\s]/g, "").toUpperCase();
  const cpf = txt(bloco.no, ...dono, "CPF").replace(/[.\-/\s]/g, "");
  if (!cnpj && !cpf) return { ok: false, motivo: `O XML (${tipo}) não diz o CNPJ de quem emitiu.` };
  if (cnpj ? !/^[0-9A-Z]{12}\d{2}$/.test(cnpj) : !/^\d{11}$/.test(cpf)) return { ok: false, motivo: `O CNPJ de quem emitiu o XML (${tipo}) está errado: ${cnpj || cpf}.` };
  const data = evento ? txt(bloco.no, "dhEvento") : txt(bloco.no, "ide", "dhEmi") || txt(bloco.no, "ide", "dEmi");
  const m = /^(\d{4})-(0[1-9]|1[0-2])-\d{2}/.exec(data);
  if (!m) return { ok: false, motivo: `O XML (${tipo}) não tem a data de emissão.` };
  return { ok: true, documento: cnpj || cpf, mes: `${m[1]}-${m[2]}`, tipo };
}
