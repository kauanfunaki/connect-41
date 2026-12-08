import { responderComChave } from "@/lib/api-v1/comChave";
import { moverTarefaPelaApi } from "@/lib/api-v1/onda2/tarefas";

export const runtime = "nodejs";

type Contexto = { params: Promise<{ id: string }> };

/** Muda a coluna de uma tarefa, com If-Match (08/12/2026, FUN-1217). Só do escritório da chave: o id de outro responde 404. Escopo `tarefas:escrever`. */
export async function PATCH(request: Request, { params }: Contexto) {
  const { id } = await params;
  return responderComChave(request, { escopo: "tarefas:escrever", rota: "/api/v1/tarefas/{id}/situacao" }, ator => moverTarefaPelaApi(ator, request, id));
}
