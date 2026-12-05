import type { ReactNode } from "react";
import { ChartPie, CheckCheck, FileSpreadsheet, SquarePen } from "lucide-react";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { ABAS_DE_CONTRIBUICOES, hrefDeContribuicoes, type AbaDeContribuicoes, type RecorteDeContribuicoes } from "@/lib/fiscal/sped/contribuicoes";

/** Os mesmos ícones dos itens do grupo Contribuições no menu. */
const ICONES: Record<AbaDeContribuicoes, ReactNode> = { parametros: <SquarePen />, fechamento: <CheckCheck />, demonstrativo: <ChartPie />, sped: <FileSpreadsheet /> };

/**
 * A faixa de abas da área Contribuições (04/12/2026, MIG-1056, fase 3, desenho
 * B): a mesma em todas as telas do grupo, logo abaixo do período e da filial.
 * Cada aba é uma rota que já existe; o recorte (raiz ou empresa e competência)
 * vai junto. Aba sem acesso não aparece, como no menu.
 */
export function AbasDeContribuicoes({ ativa, recorte, visiveis }: { ativa: AbaDeContribuicoes; recorte: RecorteDeContribuicoes; visiveis: readonly AbaDeContribuicoes[] }) {
  return <AbasDeLink className="mb-5" aria-label="Contribuições" ativa={ativa} abas={ABAS_DE_CONTRIBUICOES.filter((a) => a.chave === ativa || visiveis.includes(a.chave)).map((a) => ({ chave: a.chave, rotulo: a.rotulo, href: hrefDeContribuicoes(a.chave, recorte), icone: ICONES[a.chave] }))} />;
}
