// "Conferir uma lista de chaves" e o ZIP de XML do acervo (04/12/2026, MIG-1056,
// fase 4): o banco. A regra mora em `chaves.ts` e em `zipDoAcervo.ts`.

import "server-only";
import ExcelJS from "exceljs";
import { getPrisma } from "@/lib/prisma";
import { canViewSector, type AuthContext } from "@/lib/auth/context";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { nomeExibicao } from "@/lib/companyName";
import { formatarNumero } from "@/lib/format";
import { chaveValida, extrairChaves, LIMITE_DE_CHAVES, resumirConferencia, temXmlNoAcervo, type AchadoNoAcervo, type ResultadoDaConferencia } from "./chaves";

const MODULO = "fiscal_documentos";
/** O teto do arquivo enviado para a conferência. */
export const TAMANHO_MAXIMO_DO_ARQUIVO = 8 * 1024 * 1024;

const soDigitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

/** Quem vê o acervo: o setor que opera Documentos fiscais, com o módulo ligado (a régua da tela). */
export async function podeVerOAcervo(ctx: AuthContext): Promise<boolean> {
  if (!ctx.tenantId || !ctx.userId) return false;
  const setores = (await setoresDoModulo(ctx.tenantId, MODULO)) ?? "fiscal";
  return canViewSector(ctx, setores) && (await isModuleEnabled(ctx.tenantId, MODULO));
}

export type GrupoDaEmpresa = {
  empresa: { id: string; nome: string; cnpj: string };
  /** A empresa e as do escritório com a mesma raiz de CNPJ (matriz e filiais). */
  ids: string[];
  raizes: Set<string>;
  /** CNPJ (14 dígitos) → nome, de todas as empresas do escritório. */
  nomes: Map<string, string>;
};

/**
 * A empresa da tela e o grupo dela: as empresas do escritório com a mesma raiz
 * de CNPJ. A nota de uma filial conta como "no sistema" para a lista da matriz,
 * como no SPED Generator, que confere o cliente inteiro. Sem CNPJ, só ela.
 */
export async function grupoDaEmpresa(tenantId: string, companyId: string): Promise<GrupoDaEmpresa | null> {
  const empresas = await getPrisma().company.findMany({ where: { tenantId }, select: { id: true, name: true, displayName: true, cnpj: true } });
  const empresa = empresas.find((e) => e.id === companyId);
  if (!empresa) return null;
  const raiz = soDigitos(empresa.cnpj).slice(0, 8);
  const ids = raiz.length === 8 ? empresas.filter((e) => soDigitos(e.cnpj).slice(0, 8) === raiz).map((e) => e.id) : [empresa.id];
  const nomes = new Map(empresas.filter((e) => soDigitos(e.cnpj).length === 14).map((e) => [soDigitos(e.cnpj), nomeExibicao(e)]));
  return { empresa: { id: empresa.id, nome: nomeExibicao(empresa), cnpj: soDigitos(empresa.cnpj) }, ids, raizes: new Set(raiz.length === 8 ? [raiz] : []), nomes };
}

/**
 * O texto de onde sair as chaves. A planilha vira as células, uma por linha
 * (o texto da célula: chave guardada como número perde dígitos, e a que vem
 * como texto passa inteira); o resto é lido como texto, em UTF-8 e, se não
 * for, em Windows-1252.
 */
export async function textoDoArquivo(arquivo: File): Promise<string> {
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  // xlsx é um zip: começa com "PK".
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && /\.xls[xm]$/i.test(arquivo.name)) {
    const livro = new ExcelJS.Workbook();
    await livro.xlsx.load(bytes.buffer as ArrayBuffer);
    const celulas: string[] = [];
    for (const aba of livro.worksheets) aba.eachRow({ includeEmpty: false }, (linha) => linha.eachCell({ includeEmpty: false }, (c) => { celulas.push(String(c.text ?? "")); }));
    return celulas.join("\n");
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export class ErroDaConferencia extends Error {}

/**
 * A conferência: as chaves do texto contra o acervo do grupo da empresa, pelo
 * índice `(tenantId, accessKey)`, de mil em mil. A nota removida na origem não
 * conta (sumiu da lista do acervo também).
 */
export async function conferirChavesNoAcervo(tenantId: string, grupo: GrupoDaEmpresa, texto: string): Promise<ResultadoDaConferencia> {
  const chaves = extrairChaves(texto);
  if (chaves.length === 0) throw new ErroDaConferencia("Nenhuma chave de 44 dígitos no que foi colado ou enviado.");
  if (chaves.length > LIMITE_DE_CHAVES) throw new ErroDaConferencia(`São ${formatarNumero(chaves.length, 0)} chaves; confira até ${formatarNumero(LIMITE_DE_CHAVES, 0)} por vez.`);
  const validas = chaves.filter(chaveValida);
  const achados = new Map<string, AchadoNoAcervo>();
  for (let i = 0; i < validas.length; i += 1000) {
    const linhas = await getPrisma().fiscalDocument.findMany({
      where: { tenantId, companyId: { in: grupo.ids }, accessKey: { in: validas.slice(i, i + 1000) }, removedAtOrigin: false },
      select: { accessKey: true, origin: true, renderizavel: true, situation: true, issuerName: true },
    });
    for (const d of linhas) {
      if (!d.accessKey) continue;
      const antes = achados.get(d.accessKey);
      // A mesma chave em duas empresas do grupo (a nota entre matriz e filial): basta uma com o XML.
      achados.set(d.accessKey, { comXml: (antes?.comXml ?? false) || temXmlNoAcervo(d), cancelada: (antes?.cancelada ?? false) || d.situation === "CANCELADA", emitente: antes?.emitente || d.issuerName });
    }
  }
  return resumirConferencia(chaves, achados, grupo.raizes, grupo.nomes);
}
