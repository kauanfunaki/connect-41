import type { ReactNode } from "react";
import { ChartPie, CheckCheck, FileSpreadsheet, SquarePen } from "lucide-react";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { ABAS_DE_CONTRIBUICOES, hrefDeContribuicoes, telaDaAbaDeContribuicoes, type AbaDeContribuicoes, type RecorteDeContribuicoes } from "@/lib/fiscal/sped/contribuicoes";

/** Os mesmos ícones dos itens do grupo Contribuições no menu. */
const ICONES: Record<AbaDeContribuicoes, ReactNode> = { parametros: <SquarePen />, fechamento: <CheckCheck />, demonstrativo: <ChartPie />, sped: <FileSpreadsheet /> };

/**
 * A faixa de abas de uma tela de Contribuições (04/12/2026, MIG-1056, fase 3;
 * em duas telas desde 06/12/2026, MEL-1132): só as abas da tela da aba ativa,
 * logo abaixo do período e da filial. Cada aba é uma rota que já existe; o
 * recorte (raiz ou empresa e competência) vai junto. Aba sem acesso não
 * aparece, como no menu; com uma aba só, a faixa não aparece.
 */
export function AbasDeContribuicoes({ ativa, recorte, visiveis }: { ativa: AbaDeContribuicoes; recorte: RecorteDeContribuicoes; visiveis: readonly AbaDeContribuicoes[] }) {
  const daTela: readonly AbaDeContribuicoes[] = telaDaAbaDeContribuicoes(ativa).abas;
  const abas = ABAS_DE_CONTRIBUICOES.filter((a) => daTela.includes(a.chave) && (a.chave === ativa || visiveis.includes(a.chave)));
  if (abas.length < 2) return null;
  return <AbasDeLink className="mb-5" aria-label={telaDaAbaDeContribuicoes(ativa).rotulo} ativa={ativa} abas={abas.map((a) => ({ chave: a.chave, rotulo: a.rotulo, href: hrefDeContribuicoes(a.chave, recorte), icone: ICONES[a.chave] }))} />;
}
