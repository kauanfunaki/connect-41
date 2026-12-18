"use client";
import type { ReactNode } from "react";
import { TabelaDeDados } from "@/components/shared/TabelaDeDados";

/**
 * A tabela das telas do SPED local, de 50 em 50 linhas. Saiu do EstacaoSped
 * (04/12/2026, MIG-1056) para a Classificação e a Apuração usarem a mesma.
 * `marcada` é o índice da linha aberta no painel ao lado (a Classificação).
 *
 * Desde 18/12/2026 (MEL-1473, lote 3) é a `TabelaDeDados`: a moldura do
 * `TabelaPadrao` (rola de lado no celular), a célula no alto e o `Pagination`
 * no lugar do "Anterior / Próxima" à mão. A `chave` volta à primeira página.
 */
export function Tabela({ colunas, linhas, chave = "", marcada }: { colunas: ReactNode[]; linhas: ReactNode[][]; chave?: string; marcada?: number }) {
  return <TabelaDeDados
    colunas={colunas}
    linhas={linhas.map((celulas, i) => ({ id: String(i), celulas, marcada: i === marcada }))}
    chave={chave}
    noCelular="rolar"
    alinhamento="topo"
    vazioComMoldura
    vazio="Nenhum registro neste recorte"
    descricaoVazio="Confira a empresa, o período e os filtros, ou importe os documentos para começar."
  />;
}
