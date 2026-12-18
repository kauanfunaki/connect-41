// O que o servidor do razão próprio entrega às telas (18/12/2026). Só tipos,
// fora do `servidor.ts`, para o componente cliente não puxar o Prisma.

import type { Natureza } from "./plano";
import type { ContaParaLancar } from "./partidas";
import type { PartidaDoPadrao } from "./esquemas";

export type ContaNaTela = ContaParaLancar & { natureza: Natureza; nivel: number; /** A conta referencial da Receita (FUN-897). */ referencial?: string | null };

export type PartidaNaTela = {
  id: string; contaId: string; classificacao: string; descricao: string; reduzido: string | null;
  natureza: Natureza; centavos: number; historicoCodigo: number | null; historico: string; centroCusto: string | null; filial: string | null;
};
export type LoteNaTela = { id: string; numero: number; dataKey: string; origem: string; debitos: number; creditos: number; partidas: PartidaNaTela[] };

export type HistoricoNaTela = { id: string; codigo: number; texto: string };
export type PadraoNaTela = { id: string; nome: string; partidas: PartidaDoPadrao[] };
