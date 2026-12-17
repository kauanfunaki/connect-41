// A planilha de contas a receber do Omie, preenchida em cima do modelo do
// escritório (17/12/2026, FUN-1420). Porte do robô do Victor: só o XML da aba
// "Omie_Contas_Receber" muda. O resto do arquivo (listas de validação, outras
// abas, estilos) sai byte a byte igual, porque o importador do Omie depende
// dele, e reescrever pelo ExcelJS perderia as validações.
//
// O modelo é do escritório e fica na própria pasta da regra: o Connect não traz
// um. Puro: recebe os bytes do modelo e as contas, devolve os bytes da planilha.

import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { lerXlsx } from "@/lib/contabil-core/planilha/xlsx";
import { placaLimpa, type ContaDoOmie } from "./faturaDeTransporte";

export class ModeloRecusado extends Error {}

const ABA = "Omie_Contas_Receber";
/** O cabeçalho do modelo fica na linha 5 e os dados começam na 6. */
const LINHA_DO_CABECALHO = 5;
const MAXIMO_DE_LINHAS = 10_000;

/** Cada campo e o começo do título da coluna. */
const COLUNAS = {
  cliente: ["Cliente *"],
  categoria: ["Categoria *"],
  conta: ["Conta Corrente *"],
  valor: ["Valor da Conta *"],
  projeto: ["Projeto"],
  emissao: ["Data de Emiss"],
  registro: ["Data de Registro *"],
  vencimento: ["Data de Vencimento *"],
  observacoes: ["Observa"],
  tipo: ["Tipo de Documento"],
  documento: ["Número do Documento", "Numero do Documento"],
  parcela: ["Parcela"],
  nota: ["Nota Fiscal"],
  departamento: ["Departamento (100%)"],
} as const;
type Campo = keyof typeof COLUNAS;

/** 1 → "A", 28 → "AB". */
function letraDaColuna(n: number): string {
  let letra = "";
  for (let i = n; i > 0; i = Math.floor((i - 1) / 26)) letra = String.fromCharCode(65 + ((i - 1) % 26)) + letra;
  return letra;
}

function colunasDoModelo(modelo: Uint8Array): Record<Campo, string> {
  let aba;
  try {
    aba = lerXlsx(modelo, { folhas: "todas", maxLinha: LINHA_DO_CABECALHO }).find((f) => f.nome === ABA);
  } catch {
    throw new ModeloRecusado("Não deu para abrir o modelo do Omie que está na pasta.");
  }
  if (!aba) throw new ModeloRecusado(`O modelo do Omie não tem a aba ${ABA}. Baixe de novo do Omie o modelo de contas a receber.`);
  const titulos = (aba.linhas[LINHA_DO_CABECALHO - 1] ?? []).map((c) => (typeof c === "string" ? c.trim() : ""));
  return Object.fromEntries(
    Object.entries(COLUNAS).map(([campo, comecos]) => {
      const achadas = titulos.flatMap((t, i) => (comecos.some((c) => t.startsWith(c)) ? [i + 1] : []));
      if (achadas.length !== 1) throw new ModeloRecusado(`Não achei no modelo do Omie a coluna “${comecos[0]}”, na linha ${LINHA_DO_CABECALHO}.`);
      return [campo, letraDaColuna(achadas[0])];
    })
  ) as Record<Campo, string>;
}

/** O arquivo da aba dentro do zip, pelo nome dela. */
function arquivoDaAba(partes: Record<string, Uint8Array>): string {
  const pasta = strFromU8(partes["xl/workbook.xml"] ?? new Uint8Array());
  const relacoes = strFromU8(partes["xl/_rels/workbook.xml.rels"] ?? new Uint8Array());
  const folha = [...pasta.matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)].map((m) => m[0]).find((t) => t.includes(`name="${ABA}"`));
  const id = folha?.match(/\b\w+:id="([^"]+)"/)?.[1];
  const relacao = [...relacoes.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((t) => id && t.includes(`Id="${id}"`));
  const alvo = relacao?.match(/Target="([^"]+)"/)?.[1];
  const caminho = alvo ? (alvo.startsWith("/") ? alvo.slice(1) : `xl/${alvo}`) : "";
  if (!partes[caminho]) throw new ModeloRecusado("Não deu para ler a aba de contas a receber do modelo do Omie.");
  return caminho;
}

const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** "2026-10-05" → o número de série do Excel. */
const serial = (iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);

type Valor = { texto: string } | { numero: number | string };

function celula(original: string, valor: Valor): string {
  const abertura = original.slice(0, original.indexOf(">")).replace(/\/$/, "").replace(/\s+t="[^"]*"/, "");
  if ("texto" in valor) return `${abertura} t="inlineStr"><is><t xml:space="preserve">${escapar(valor.texto)}</t></is></c>`;
  return `${abertura}><v>${valor.numero}</v></c>`;
}

export type DadosDoOmie = { categoria: string; conta: string; projeto: string };

export function preencherModeloDoOmie(modelo: Uint8Array, contas: readonly ContaDoOmie[], dados: DadosDoOmie): Uint8Array {
  if (contas.length === 0) throw new ModeloRecusado("Não há fatura para lançar.");
  if (contas.length > MAXIMO_DE_LINHAS) throw new ModeloRecusado("São mais de 10.000 linhas, e o modelo do Omie não comporta.");
  const coluna = colunasDoModelo(modelo);
  const partes = unzipSync(modelo);
  const folha = arquivoDaAba(partes);

  const trocas = new Map<string, Valor>();
  contas.forEach((c, i) => {
    const linha = LINHA_DO_CABECALHO + 1 + i;
    const por = (campo: Campo, valor: Valor | null) => valor && trocas.set(`${coluna[campo]}${linha}`, valor);
    por("cliente", { texto: c.cliente });
    por("categoria", { texto: dados.categoria });
    por("conta", { texto: dados.conta });
    por("projeto", dados.projeto ? { texto: dados.projeto } : null);
    por("valor", { numero: (c.centavos / 100).toFixed(2) });
    por("emissao", { numero: serial(c.emissao) });
    por("registro", { numero: serial(c.emissao) });
    por("vencimento", { numero: serial(c.vencimento) });
    por("observacoes", { texto: c.observacoes });
    por("departamento", { texto: c.departamento });
    por("parcela", c.parcela === null ? null : { numero: c.parcela });
    // O número do CT-e vai nos dois campos: o Omie não tem uma coluna de CT-e.
    por("documento", c.cte ? { texto: c.cte } : null);
    por("nota", c.cte ? { texto: c.cte } : null);
    por("tipo", c.cte ? { texto: "CT-e" } : null);
  });

  const xml = strFromU8(partes[folha]).replace(/<c r="([A-Z]+\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g, (original, onde: string) => {
    const valor = trocas.get(onde);
    if (!valor) return original;
    trocas.delete(onde);
    return celula(original, valor);
  });
  if (trocas.size > 0) throw new ModeloRecusado("O modelo do Omie não tem linhas prontas para todas as contas. Baixe de novo do Omie o modelo em branco.");
  return zipSync({ ...partes, [folha]: strToU8(xml) });
}

// ─── Frota ───────────────────────────────────────────────────────────────────

/**
 * Placa → departamento, da planilha da frota (colunas "Descrição" e
 * "Situação", com "PLACA - ABC1D23 - …" na descrição). Só as ativas.
 */
export function lerFrota(bytes: Uint8Array): Map<string, string> {
  const linhas = lerXlsx(bytes, { folhas: "ativa" })[0]?.linhas ?? [];
  const texto = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const frota = new Map<string, string>();
  for (const linha of linhas.slice(1)) {
    const descricao = texto(linha[0]);
    const situacao = texto(linha[1]).toLowerCase();
    const placa = descricao.match(/PLACA\s*-\s*([A-Z0-9-]+)/i)?.[1];
    if (placa && (!situacao || situacao === "ativo")) frota.set(placaLimpa(placa), descricao);
  }
  return frota;
}
