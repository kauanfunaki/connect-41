// O chamado concluído (03/12/2026): a equipe corrige os dados (MEL-1007) e
// reabre com motivo (FUN-1008). Regra pura, sem banco.

import { z } from "zod";
import { LIMITES_DO_ENCERRAMENTO } from "./encerramento";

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
