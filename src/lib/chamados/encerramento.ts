// Resolver e cancelar o chamado (02/12/2026, funcionalidade-980, 1ª parte do
// modelo ITIL; decisões 44–49 dos Ajustes Gerais). A dor do Kauan: chamado
// resolvido com a categoria errada, e encerrado sem dizer como.
//
// - Resolver pede a solução e a categoria confirmada (pré-escolhida com a
//   atual, troca ali mesmo); não resolve em "A classificar".
// - O chamado guarda a categoria de abertura (a da triagem) e a de
//   encerramento (a confirmada): os indicadores usam a de encerramento, e a
//   diferença mede o acerto da triagem.
// - Cancelar pede o motivo.
//
// Regra pura, sem banco.

import { z } from "zod";
import { A_CLASSIFICAR } from "./catalogo";

export const LIMITES_DO_ENCERRAMENTO = { solucaoMinima: 10, solucaoMaxima: 4000, motivoMinimo: 5, motivoMaximo: 1000 } as const;

export const resolverSchema = z.object({
  solucao: z
    .string()
    .trim()
    .min(LIMITES_DO_ENCERRAMENTO.solucaoMinima, "Escreva a solução: o que foi feito para resolver o pedido.")
    .max(LIMITES_DO_ENCERRAMENTO.solucaoMaxima, "A solução ficou longa demais."),
  categoryId: z.string().trim().min(1, "Confirme a categoria do chamado.").max(64),
});

export const cancelarSchema = z.object({
  motivo: z
    .string()
    .trim()
    .min(LIMITES_DO_ENCERRAMENTO.motivoMinimo, "Diga por que o chamado está sendo cancelado.")
    .max(LIMITES_DO_ENCERRAMENTO.motivoMaximo, "O motivo ficou longo demais."),
});

/** A frase de quando resolver ou cancelar vai pelo seletor, e não pela janela. */
export const RESOLVER_PELA_JANELA = "Para resolver, use “Resolver o chamado”: ele pede a solução e confirma a categoria.";
export const CANCELAR_PELA_JANELA = "Para cancelar, use “Cancelar o chamado”: ele pede o motivo.";
export const NAO_RESOLVE_A_CLASSIFICAR = "Escolha a categoria certa antes de resolver: “A classificar” não encerra chamado.";

/** A categoria serve para encerrar? "A classificar" não. */
export function categoriaEncerra(nome: string | null | undefined): boolean {
  return !!nome && nome !== A_CLASSIFICAR;
}

/**
 * A categoria de abertura a gravar ao resolver: a que já estava gravada; sem
 * ela (chamado de antes de 02/12/2026), a atual, se não for "A classificar".
 */
export function aberturaParaGravar(ja: string | null, atual: { id: string; nome: string }): string | null {
  if (ja) return ja;
  return categoriaEncerra(atual.nome) ? atual.id : null;
}

/** A triagem mudou de categoria e a abertura ainda não foi gravada: grava esta. */
export function aberturaDaTriagem(ja: string | null, nova: { id: string; nome: string }): string | null {
  return ja ?? (categoriaEncerra(nova.nome) ? nova.id : null);
}

/**
 * Quem fica como responsável quando o chamado é concluído sem nenhum
 * (03/12/2026, MEL-1006): o primeiro candidato que pode ser responsável — quem
 * concluiu e, nos caminhos do teste, quem entregou para teste. Com responsável,
 * ninguém entra. `podeSer`: a regra da troca de responsáveis (ativo, sem ser
 * só leitura, do setor que atende).
 */
export function responsavelAoConcluir(a: { responsaveis: readonly string[]; candidatos: readonly (string | null | undefined)[]; podeSer: (id: string) => boolean }): string | null {
  if (a.responsaveis.length) return null;
  return a.candidatos.find((id): id is string => !!id && a.podeSer(id)) ?? null;
}
