import { z } from "zod";

// O contrato da escrita da fase 2 (08/12/2026, FUN-1217): os corpos que cada rota
// aceita e o formato do que sai. A rota confere o corpo com estes esquemas
// (`lerCorpo`, campo a mais é 422), e o OpenAPI é gerado deles. Puro, sem banco.

export const PRIORIDADES_DO_CHAMADO = ["BAIXA", "MEDIA", "ALTA", "URGENTE"] as const;

export const corpoDoChamadoNovo = {
  description: z.string().trim().min(1).max(15000).describe("O pedido, como a pessoa escreveria na tela Novo chamado."),
  title: z.string().trim().min(3).max(255).optional().describe("Sem ele, o título sai do começo da descrição."),
  requesterSector: z.string().trim().min(1).max(40).describe("O código do setor de onde o chamado sai (fiscal, por exemplo)."),
  handlingSector: z.string().trim().max(40).optional().describe("O código do setor que atende; sem ele, o padrão do escritório."),
  priority: z.enum(PRIORIDADES_DO_CHAMADO).optional().describe("BAIXA, MEDIA (padrão), ALTA ou URGENTE."),
};

export const corpoDoComentario = {
  body: z.string().trim().min(1).max(15000).describe("A mensagem."),
  internal: z.boolean().optional().describe("Nota interna da equipe, que quem pediu não vê. Padrão: falso."),
};

export const corpoDaSituacaoDaTarefa = {
  stageId: z.string().trim().min(1).max(64).describe("O id da coluna de destino, da mesma lista da tarefa."),
};

export const saidaDoComentario = z.object({
  id: z.string(), ticketId: z.string(), body: z.string(), internal: z.boolean(), createdAt: z.string(),
});

export const saidaDaTarefa = z.object({
  id: z.string(), number: z.number().describe("O número no escritório, o do endereço curto (TAR-77)."),
  title: z.string().nullable(), pipelineId: z.string().describe("A lista (quadro) da tarefa."),
  stage: z.object({ id: z.string(), name: z.string(), type: z.string().describe("NOT_STARTED, IN_PROGRESS, PENDING ou DONE.") }),
  updatedAt: z.string(),
  etag: z.string().describe("O mesmo valor do cabeçalho ETag: mande no If-Match da próxima mudança."),
});
