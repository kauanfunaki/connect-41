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
 * O que a equipe ainda faz num chamado concluído (03/12/2026): corrigir os
 * dados — título, descrição, categoria, campos, tags e a solução ou o motivo —
 * e os responsáveis, sem mudar a situação (MEL-1007), e reabrir o resolvido,
 * fechado ou não (FUN-1008). Situação, prazo, fila, participantes, prioridade
 * e checklist continuam travados.
 */
export const OPERACOES_NO_CONCLUIDO = ["dados", "responsaveis", "assumir", "reabrir"] as const;
export const operaNoConcluido = (operacao: string) => (OPERACOES_NO_CONCLUIDO as readonly string[]).includes(operacao);

/** A solução (resolvido) ou o motivo (cancelado) corrigidos no "Editar dados" do concluído (MEL-1007). */
export const correcaoDoEncerramentoSchema = z.object({
  solucao: z.string().trim().min(LIMITES_DO_ENCERRAMENTO.motivoMinimo, "Escreva a solução ou o motivo do encerramento.").max(LIMITES_DO_ENCERRAMENTO.solucaoMaxima, "O texto do encerramento ficou longo demais.").optional(),
});

/** O que mudou na correção do concluído, como vai para a linha do tempo (MEL-1007). */
export type DadosCorrigiveis = { title: string; description: string; categoryId: string; requestData: Record<string, string>; tags: string[]; closingNote: string | null };
export function camposCorrigidos(antes: DadosCorrigiveis, depois: DadosCorrigiveis, cancelado: boolean): string[] {
  const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const ordenado = (r: Record<string, string>) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== "").sort(([a], [b]) => a.localeCompare(b)));
  return [
    antes.title !== depois.title && "título",
    antes.description !== depois.description && "descrição",
    antes.categoryId !== depois.categoryId && "categoria",
    !igual(ordenado(antes.requestData), ordenado(depois.requestData)) && "campos da categoria",
    !igual(antes.tags, depois.tags) && "tags",
    (antes.closingNote ?? "") !== (depois.closingNote ?? "") && (cancelado ? "motivo do cancelamento" : "solução"),
  ].filter((c): c is string => !!c);
}

/**
 * Reabrir pela equipe (03/12/2026, FUN-1008): o motivo vem de uma lista curta;
 * "Outro" pede o texto. Vai no evento de status, sem tabela nova.
 */
export const MOTIVOS_DA_REABERTURA = {
  nao_resolveu: "A solução não resolveu",
  faltou_parte: "Faltou parte do pedido",
  engano: "Concluído por engano",
  outro: "Outro",
} as const;
export type MotivoDaReabertura = keyof typeof MOTIVOS_DA_REABERTURA;
export const reaberturaSchema = z.object({
  motivo: z.enum(Object.keys(MOTIVOS_DA_REABERTURA) as [MotivoDaReabertura, ...MotivoDaReabertura[]], { error: "Escolha o motivo da reabertura." }),
  texto: z.string().trim().max(LIMITES_DO_ENCERRAMENTO.motivoMaximo, "O motivo ficou longo demais.").default(""),
}).refine(v => v.motivo !== "outro" || v.texto.length >= LIMITES_DO_ENCERRAMENTO.motivoMinimo, { message: "Conte o motivo da reabertura.", path: ["texto"] });
/** O motivo como vai para a linha do tempo: o da lista, ou o texto quando é "Outro". */
export function textoDaReabertura(r: { motivo: MotivoDaReabertura; texto: string }): string {
  return r.motivo === "outro" ? r.texto : MOTIVOS_DA_REABERTURA[r.motivo];
}
