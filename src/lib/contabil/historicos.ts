// A relação de históricos padrões da Domínio (18/12/2026, MIG-1085), enviada
// pela tela no De-para contábil — no SPED Generator era
// `ferramentas/carregar_historicos.py`, pela TI. Puro: recebe as linhas da
// planilha (salva como .xlsx ou .csv) e devolve código e descrição.
//
// O cabeçalho muda de exportação para exportação ("COD. ", "Código",
// "DESCRIÇÃO HISTORICO "): as colunas são achadas pelo começo do rótulo, sem
// acento. O arquivo não tem empresa: a relação é do escritório na Domínio, e
// aqui fica na empresa base, como o plano.

import { normalizeHeader } from "@/lib/csv";

export type HistoricoDaDominio = { codigo: string; descricao: string };
export type LeituraDosHistoricos = { ok: true; historicos: HistoricoDaDominio[]; ignoradas: number } | { ok: false; erro: string };

function colunas(linha: readonly string[]): { codigo: number; descricao: number } | null {
  const normal = linha.map((c) => normalizeHeader(String(c ?? "")));
  const codigo = normal.findIndex((c) => c.startsWith("cod"));
  const descricao = normal.findIndex((c, i) => i !== codigo && (c.includes("descr") || c.includes("hist")));
  return codigo >= 0 && descricao >= 0 ? { codigo, descricao } : null;
}

export function lerHistoricos(linhas: readonly (readonly string[])[]): LeituraDosHistoricos {
  const inicio = linhas.slice(0, 40).findIndex((l) => colunas(l) !== null);
  if (inicio < 0) return { ok: false, erro: "Não achei as colunas do código e da descrição. É mesmo a relação de históricos da Domínio?" };
  const c = colunas(linhas[inicio])!;
  const porCodigo = new Map<string, string>();
  let ignoradas = 0;
  for (const linha of linhas.slice(inicio + 1)) {
    const codigo = String(linha[c.codigo] ?? "").trim().replace(/\.0+$/, "");
    const descricao = String(linha[c.descricao] ?? "").trim().replace(/\s+/g, " ");
    // Código é inteiro e positivo: zero ou texto faria a Domínio recusar o lote inteiro.
    if (!/^\d{1,10}$/.test(codigo) || !Number(codigo) || !descricao) {
      if (codigo || descricao) ignoradas++;
      continue;
    }
    porCodigo.set(String(Number(codigo)), descricao.slice(0, 255));
  }
  if (!porCodigo.size) return { ok: false, erro: "A planilha não tem nenhum histórico com código e descrição." };
  const historicos = [...porCodigo].map(([codigo, descricao]) => ({ codigo, descricao })).sort((a, b) => Number(a.codigo) - Number(b.codigo));
  return { ok: true, historicos, ignoradas };
}

/**
 * O histórico como a Domínio vai escrever no razão: a descrição do código e o
 * complemento. Código fora da relação carregada sai marcado, para a frase não
 * parecer completa sem ser.
 */
export function historicoNaDominio(codigo: string, complemento: string, descricoes: ReadonlyMap<string, string>): string {
  const cod = (codigo ?? "").trim();
  const resto = (complemento ?? "").trim();
  if (!cod) return resto;
  const descricao = descricoes.get(String(Number(cod)))?.trim();
  if (!descricao) return `[histórico ${cod} não carregado] ${resto}`.trim();
  return `${descricao} ${resto}`.trim();
}

/**
 * O Código Matriz/Filial da Domínio (18/12/2026, MIG-1085): vem do cadastro da
 * empresa (aba SPED), um campo só. O que o Contábil guardava nas contas fixas
 * fica só de reserva, para a empresa que ainda não tem o código no cadastro.
 */
export function codigoDaFilial(daEmpresa: string | null | undefined, doContabil: string | null | undefined): { codigo: string; origem: "empresa" | "contabil" | null } {
  const empresa = (daEmpresa ?? "").trim();
  if (empresa) return { codigo: empresa, origem: "empresa" };
  const contabil = (doContabil ?? "").trim();
  return contabil ? { codigo: contabil, origem: "contabil" } : { codigo: "", origem: null };
}
