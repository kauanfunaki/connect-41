// A NFS-e do padrão "número, CNPJ do tomador e valor" e a NFS-e em XML
// (17/12/2026, FUN-1420). Substitui o robô das notas de serviço da Shopee.
//
// - No PDF, o DANFSe nacional é lido pelo `lerNfse`; o que faltar é procurado
//   pelos rótulos, como o robô fazia, no texto na ordem do arquivo. Um campo com
//   dois valores diferentes não vale: fica faltando, e a nota vai para revisão.
// - O valor é o bruto do serviço, nunca o líquido nem o imposto.
// - No XML, o nacional é lido campo a campo (o número da nota, e não o da DPS);
//   o dos municípios (ABRASF), pelo leitor do acervo fiscal.
//
// Puro: recebe o texto, devolve os campos.

import { isValidCNPJ } from "@/lib/validation/common";
import { lerXmlFiscal } from "@/lib/fiscal/xml";
import { abrirXml, em, filhos, txt } from "./arvoreXml";
import { centavosEmReais } from "./dinheiro";
import { nomeSemDocumento, valorNoFormatoDaNota } from "./nfe";
import type { NfseLida } from "./nfse";
import { semCaracteresProibidos } from "./regras";

const semAcento = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();

const CNPJ = /(?<!\d)(?:\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{14})(?!\d)/;

/** O único valor da lista; `null` sem nenhum, ou com dois diferentes. */
function unico(valores: readonly string[]): string | null {
  const distintos = new Set(valores);
  return distintos.size === 1 ? [...distintos][0] : null;
}

const ROTULO_DO_TOMADOR = /TOMADOR(?:\s*\/\s*ADQUIRENTE|\s+(?:DE|DO)\s+SERVICOS?)?|ADQUIRENTE/g;
const FIM_DO_TOMADOR = /\n\s*(?:PRESTADOR|FORNECEDOR|INTERMEDIARIO|SERVICO PRESTADO|DISCRIMINACAO|DESCRICAO DO SERVICO|TRIBUTACAO)/;

/** Os CNPJs nos blocos que começam em cada rótulo, um por bloco. */
function cnpjsDosBlocos(texto: string, rotulo: RegExp, tamanho: number, fim?: RegExp): string[] {
  const achados: string[] = [];
  for (const m of texto.matchAll(rotulo)) {
    const bloco = texto.slice(m.index + m[0].length, m.index + m[0].length + tamanho);
    const cnpj = (fim ? bloco.split(fim)[0] : bloco).match(CNPJ);
    if (cnpj) achados.push(cnpj[0].replace(/\D/g, ""));
  }
  return achados;
}

const ROTULOS_DO_VALOR = [/VALOR DA OPERACAO\s*\/\s*SERVICO/g, /VALOR TOTAL (?:DA\s+)?NFS\s*-?\s*E/g, /VALOR TOTAL (?:DOS?\s+)?SERVICOS?/g, /\bTOTAL\b/g];
/** Depois do rótulo. Alguns PDFs escrevem "R$ ,51000", sem a parte inteira e com casas a mais. */
const VALOR_DEPOIS = /^\s*[:=]?\s*(?:R\$\s*)?((?:\d{1,3}(?:\.\d{3})*|\d+)?),(\d{2,6})(?!\d)/;

/** O número, o CNPJ do tomador e o valor bruto, pelos rótulos. */
export function lerPelosRotulos(textoDoPdf: string): { numero: string | null; cnpjDoTomador: string | null; valorBruto: string | null } {
  const texto = semAcento(textoDoPdf);
  const numeros = [...texto.matchAll(/(?:NUMERO\s+(?:DA\s+)?NFS\s*-?\s*E|NUMERO\s+DA\s+NOTA(?:\s+FISCAL)?)[ \t:]*\n?[ \t]*(\d{1,20})(?!\d|[/.,])/g)].map((m) => m[1]);
  if (numeros.length === 0) numeros.push(...[...texto.matchAll(/\bN[°ºO]?\s*(\d{1,20})(?!\d)/g)].map((m) => m[1]));

  let cnpjs = cnpjsDosBlocos(texto, ROTULO_DO_TOMADOR, 1200, FIM_DO_TOMADOR);
  if (cnpjs.length === 0) cnpjs = cnpjsDosBlocos(texto, /SACADO/g, 500);
  const cnpj = unico(cnpjs);

  let valores: string[] = [];
  for (const rotulo of ROTULOS_DO_VALOR) {
    valores = [...texto.matchAll(rotulo)].flatMap((m) => {
      const v = texto.slice(m.index + m[0].length, m.index + m[0].length + 120).match(VALOR_DEPOIS);
      if (!v) return [];
      return [centavosEmReais(Math.round(Number(`${v[1].replace(/\./g, "") || "0"}.${v[2]}`) * 100))];
    });
    if (valores.length > 0) break;
  }
  return { numero: unico(numeros)?.replace(/^0+(?=\d)/, "") ?? null, cnpjDoTomador: cnpj && isValidCNPJ(cnpj) ? cnpj : null, valorBruto: unico(valores) };
}

/** Completa a nota lida pelo desenho do DANFSe com o que os rótulos acharam. */
export function completarPelosRotulos(nota: NfseLida, textoDoPdf: string): NfseLida {
  const r = lerPelosRotulos(textoDoPdf);
  const tomador = nota.tomador.documento && isValidCNPJ(nota.tomador.documento) ? nota.tomador : { ...nota.tomador, documento: r.cnpjDoTomador };
  return { ...nota, numero: nota.numero ?? r.numero, tomador, valorBruto: r.valorBruto ?? nota.valor };
}

/** O texto de uma tag que tem de existir uma vez só. */
function umaVez(no: unknown, ...caminho: string[]): string | null {
  const pai = caminho.length > 1 ? em(no, ...caminho.slice(0, -1)) : no;
  const achadas = filhos(pai, caminho[caminho.length - 1]);
  return achadas.length === 1 ? txt(pai, caminho[caminho.length - 1]) || null : null;
}

const limpo = (nome: string | null) => nomeSemDocumento(nome);

/** Lê a NFS-e do XML. A recusa vem com a frase que a tela mostra. */
export function lerNfseDoXml(xml: string): { ok: true; nota: NfseLida } | { ok: false; motivo: string } {
  const raiz = abrirXml(xml);
  if (!raiz) return { ok: false, motivo: "Não deu para ler o XML: o arquivo pode estar corrompido." };
  const nacional = filhos(raiz, "NFSe");
  if (nacional.length > 0) {
    const blocos = filhos(nacional[0], "infNFSe");
    if (nacional.length !== 1 || blocos.length !== 1) return { ok: false, motivo: "O XML precisa ter uma nota só." };
    const inf = blocos[0];
    const dps = em(inf, "DPS", "infDPS");
    const numero = umaVez(inf, "nNFSe");
    const tomador = em(dps, "toma");
    const documento = (umaVez(tomador, "CNPJ") ?? umaVez(tomador, "CPF"))?.replace(/\D/g, "") ?? null;
    const bruto = umaVez(dps, "valores", "vServPrest", "vServ");
    const valor = bruto && /^\d+(\.\d{1,2})?$/.test(bruto) ? valorNoFormatoDaNota(bruto) : null;
    const prestador = em(inf, "emit") ?? em(dps, "prest");
    const cidade = semCaracteresProibidos(txt(inf, "xLocPrestacao").toUpperCase());
    return {
      ok: true,
      nota: {
        numero: numero && /^\d{1,20}$/.test(numero) ? numero.replace(/^0+(?=\d)/, "") : null,
        prestador: { nome: limpo(txt(prestador, "xNome") || null), documento: (txt(prestador, "CNPJ") || txt(prestador, "CPF")).replace(/\D/g, "") || null },
        tomador: { nome: limpo(txt(tomador, "xNome") || null), documento: documento && (documento.length !== 14 || isValidCNPJ(documento)) ? documento : null },
        cidade: cidade || null,
        valor,
        valorBruto: valor,
        cancelada: false,
      },
    };
  }
  const r = lerXmlFiscal(xml);
  if (!r.ok || r.documento.tipo !== "NFSE") return { ok: false, motivo: "O XML não é de uma nota de serviço (NFS-e)." };
  const d = r.documento;
  const valor = valorNoFormatoDaNota(d.valorTotal);
  return {
    ok: true,
    nota: {
      numero: d.numero.replace(/^0+(?=\d)/, ""),
      prestador: { nome: limpo(d.emitente.nome), documento: d.emitente.documento },
      tomador: { nome: limpo(d.destinatario.nome), documento: d.destinatario.documento },
      // O ABRASF traz só o código do município.
      cidade: null,
      valor,
      valorBruto: valor,
      cancelada: d.cancelada,
    },
  };
}

