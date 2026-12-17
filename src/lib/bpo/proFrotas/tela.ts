// O que a tela da validação Pro Frotas decide sem banco e sem React (17/12/2026,
// FUN-1437).

import type { TomDoSelo } from "@/components/ui/Selo";
import type { Category, ResultNote, XmlNote } from "./tipos";

/** O que pede atenção primeiro; as idênticas por último. */
export const ORDEM_NA_TELA: readonly Category[] = ["divergentGroup", "divergent", "cancelled", "notFound", "disregarded", "identical"];

export const TOM_DA_SITUACAO: Record<Category, TomDoSelo> = {
  identical: "sucesso",
  divergentGroup: "atencao",
  divergent: "atencao",
  cancelled: "perigo",
  notFound: "perigo",
  disregarded: "neutro",
};

export const ROTULO_NO_SELO: Record<Category, string> = {
  identical: "Idêntica",
  divergentGroup: "Divergente, em grupo",
  divergent: "Divergente",
  cancelled: "Cancelada",
  notFound: "Não encontrada",
  disregarded: "Desconsiderada",
};

/** Soma em reais, sem o ruído do ponto flutuante. */
export const somar = (valores: readonly number[]): number => Math.round(valores.reduce((s, v) => s + v, 0) * 100) / 100;

/** Pelo número da nota (inteiro), por parte do CNPJ do posto ou pelo nome dele. */
export function notaCasaComABusca(nota: { numero: string; cnpj: string; nomes: readonly string[] }, busca: string): boolean {
  const q = busca.trim().toLowerCase();
  if (!q) return true;
  const digitos = q.replace(/\D/g, "");
  return (
    (digitos !== "" && nota.numero === digitos.replace(/^0+/, "")) ||
    (digitos.length >= 4 && nota.cnpj.includes(digitos)) ||
    nota.nomes.some((n) => n.toLowerCase().includes(q))
  );
}

/**
 * As NF-e sem cobrança, separadas: as de posto que aparece na planilha e as de
 * outro fornecedor. O acervo do Connect tem toda nota recebida pela empresa
 * (pneu, peça, escritório), e não só combustível: sem separar, a lista de
 * pendentes seria o contas a pagar inteiro. Nenhuma some: as de outro
 * fornecedor ficam a um clique, porque um posto pode não ter vindo na cobrança.
 */
export function separarPendentes(pendentes: readonly XmlNote[], notas: readonly ResultNote[]): { dosPostos: XmlNote[]; deOutros: XmlNote[] } {
  const postos = new Set(notas.map((n) => n.sheet.stationCnpj));
  return { dosPostos: pendentes.filter((x) => postos.has(x.issuerCnpj)), deOutros: pendentes.filter((x) => !postos.has(x.issuerCnpj)) };
}

export type QualZip = "conciliadas" | "conferencia" | "pendentes";

/** As chaves de cada ZIP: o que está na cobrança, o que pede conferência e o que ainda não foi cobrado. */
export function chavesDoZip(qual: QualZip, notas: readonly ResultNote[], dosPostos: readonly XmlNote[]): string[] {
  const de = (situacoes: readonly Category[]) => notas.filter((n) => situacoes.includes(n.category)).map((n) => n.xml?.key ?? "");
  const chaves =
    qual === "pendentes" ? dosPostos.map((x) => x.key) : qual === "conciliadas" ? de(["identical", "divergentGroup", "divergent"]) : de(["divergentGroup", "divergent", "cancelled", "disregarded"]);
  return [...new Set(chaves.filter(Boolean))];
}
