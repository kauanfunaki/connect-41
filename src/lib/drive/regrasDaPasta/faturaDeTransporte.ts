// A leitura do PDF de faturas de transporte do MaisFrete (17/12/2026,
// FUN-1420): uma fatura por página, com os CT-es no "Detalhamento". Porte do
// robô do Victor (omie_invoice_converter), sobre o mesmo texto do PyMuPDF
// (`linhasComoPyMuPdf`), em que cada dado fica numa linha.
//
// - o número efetivo do CT-e é o de antes da barra em "Nº DOC." ("123 / 1"); o
//   de depois é a parcela;
// - o cliente é o sacado, pelo CNPJ ou CPF, nunca quem emitiu a fatura;
// - a soma dos CT-es tem de dar o total da fatura, com 1 centavo de folga;
// - a fatura sem CT-e detalhado vira uma linha pelo total.
//
// Qualquer página que não feche recusa o PDF inteiro. Puro.

import { lerReais } from "./dinheiro";

export class FaturaRecusada extends Error {}

export type CteDaFatura = { numero: string; parcela: number; placa: string; emissao: string; centavos: number };
export type FaturaDeTransporte = {
  numero: string;
  parcela: number | null;
  /** "AAAA-MM-DD". */
  vencimento: string;
  emissao: string;
  documento: string;
  centavos: number;
  observacao: string;
  ctes: CteDaFatura[];
};

const VALOR = /^-?(?:\d{1,3}(?:\.\d{3})*|\d+),\d{2}$/;
const DIA = /^\d{2}\/\d{2}\/\d{2}$/;
const NUMERO_E_PARCELA = /^(\d+)\s*\/\s*(\d+)$/;
const PLACA = /^[A-Z]{3}[0-9A-Z]{4}$/;
const CNPJ = /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/;
const CPF = /\d{3}\.\d{3}\.\d{3}[/-]\d{2}/;

/** "05/10/26" ou "05/10/2026" → "2026-10-05". */
function dia(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/.exec(texto.trim());
  if (!m) return null;
  const iso = `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}

function ctesDoDetalhe(linhas: readonly string[], fatura: string): CteDaFatura[] {
  const ctes: CteDaFatura[] = [];
  for (let i = 0; i < linhas.length; i++) {
    if (!DIA.test(linhas[i]) || !PLACA.test(linhas[i + 1] ?? "")) continue;
    const tipo = linhas.slice(0, i + 13).indexOf("CT", i + 3);
    const numero = tipo > 0 ? NUMERO_E_PARCELA.exec(linhas[tipo - 1]) : null;
    const emissao = dia(linhas[i]);
    if (!numero || !emissao) throw new FaturaRecusada(`${fatura}: um CT-e está sem o número ou sem a data.`);
    const depois = linhas.slice(tipo + 1);
    const fim = depois.findIndex((l) => l.includes("=>") || DIA.test(l) || l.startsWith("---"));
    const valores = (fim < 0 ? depois : depois.slice(0, fim)).filter((l) => VALOR.test(l));
    const centavos = valores.length >= 3 ? lerReais(valores[valores.length - 1]) : null;
    if (!centavos || centavos <= 0) throw new FaturaRecusada(`${fatura}: o CT-e ${numero[1]} está sem o valor.`);
    ctes.push({ numero: numero[1], parcela: Number(numero[2]), placa: linhas[i + 1], emissao, centavos });
  }
  return ctes;
}

function faturaDaPagina(linhas: readonly string[], pagina: number): FaturaDeTransporte {
  const onde = `Página ${pagina}`;
  const cabecalho = linhas.indexOf("VENCIMENTO");
  const sacado = linhas.indexOf("NOME DO SACADO:");
  const detalhe = linhas.findIndex((l) => l.replace(/\s/g, "") === "DETALHAMENTO");
  if (cabecalho < 0 || sacado < 0 || detalhe < sacado) throw new FaturaRecusada(`${onde}: não é uma fatura do MaisFrete, ou falta o vencimento ou o sacado.`);
  const numero = linhas[cabecalho + 3] ?? "";
  if (!/^\d+$/.test(numero)) throw new FaturaRecusada(`${onde}: não achei o número da fatura.`);
  const fatura = `Fatura ${numero} (página ${pagina})`;
  const centavos = lerReais(linhas[cabecalho + 4]);
  const vencimento = dia(linhas[cabecalho + 7] ?? "");
  const emissao = dia((linhas.slice(0, cabecalho).find((l) => l.startsWith("DATA DA EMISS")) ?? "").split(":").slice(1).join(":"));
  if (centavos === null || !vencimento || !emissao) throw new FaturaRecusada(`${fatura}: falta o valor, o vencimento ou a data de emissão.`);
  const doSacado = linhas.slice(sacado, detalhe);
  const documento = doSacado.map((l) => l.match(CNPJ)?.[0]).find(Boolean) ?? doSacado.map((l) => l.match(CPF)?.[0].replace("/", "-")).find(Boolean);
  if (!documento || new Set(documento.replace(/\D/g, "")).size === 1) throw new FaturaRecusada(`${fatura}: não achei o CNPJ nem o CPF do sacado.`);
  const recorte = linhas.slice(detalhe + 1);
  const fim = recorte.findIndex((l) => l.startsWith("Recorte Aqui"));
  const parcela = NUMERO_E_PARCELA.exec(linhas[cabecalho + 5] ?? "");
  return {
    numero,
    parcela: parcela ? Number(parcela[2]) : null,
    vencimento,
    emissao,
    documento,
    centavos,
    observacao: linhas.slice(0, detalhe).find((l) => l.toUpperCase().startsWith("OBS.:")) ?? "",
    ctes: ctesDoDetalhe(fim < 0 ? recorte : recorte.slice(0, fim), fatura),
  };
}

/** As faturas de um PDF: as linhas de cada página, na ordem. */
export function lerFaturas(paginas: readonly (readonly string[])[]): FaturaDeTransporte[] {
  return paginas.map((linhas, i) => faturaDaPagina(linhas, i + 1));
}

// ─── Faturas → contas a receber do Omie ──────────────────────────────────────

export type ContaDoOmie = {
  cliente: string;
  emissao: string;
  vencimento: string;
  centavos: number;
  departamento: string;
  observacoes: string;
  parcela: number | null;
  /** O número do CT-e; vazio na fatura sem CT-e detalhado. */
  cte: string;
};

/** O departamento da placa que não está na frota. */
export const SEM_PLACA_NA_FROTA = "AGREGADOS";
const FOLGA_EM_CENTAVOS = 1;

export const placaLimpa = (p: string) => p.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function contasDasFaturas(faturas: readonly FaturaDeTransporte[], frota: ReadonlyMap<string, string>): ContaDoOmie[] {
  return faturas.flatMap((f): ContaDoOmie[] => {
    const comum = { cliente: f.documento, vencimento: f.vencimento };
    if (f.ctes.length === 0) {
      if (f.centavos <= 0) throw new FaturaRecusada(`Fatura ${f.numero}: o valor total está zerado.`);
      const observacoes = `FATURA ${f.numero}${f.observacao ? ` ${f.observacao}` : ""}`;
      return [{ ...comum, emissao: f.emissao, centavos: f.centavos, departamento: SEM_PLACA_NA_FROTA, observacoes, parcela: f.parcela, cte: "" }];
    }
    const soma = f.ctes.reduce((s, c) => s + c.centavos, 0);
    if (Math.abs(soma - f.centavos) > FOLGA_EM_CENTAVOS) {
      throw new FaturaRecusada(`Fatura ${f.numero}: a soma dos CT-es (${(soma / 100).toFixed(2)}) não bate com o total da fatura (${(f.centavos / 100).toFixed(2)}).`);
    }
    return f.ctes.map((c) => ({
      ...comum,
      emissao: c.emissao,
      centavos: c.centavos,
      departamento: frota.get(placaLimpa(c.placa)) ?? SEM_PLACA_NA_FROTA,
      observacoes: `FATURA ${f.numero}`,
      parcela: c.parcela,
      cte: c.numero,
    }));
  });
}
