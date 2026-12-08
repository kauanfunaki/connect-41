import { responderComChave } from "@/lib/api-v1/comChave";
import { verTarefa } from "@/lib/api-v1/onda5/leituras";

export const runtime = "nodejs";

type Contexto = { params: Promise<{ id: string }> };

/** Uma tarefa, com o ETag para o If-Match (08/12/2026, FUN-1220). Só do escritório da chave: o id de outro responde 404. Escopo `tarefas:ler`. */
export async function GET(request: Request, { params }: Contexto) {
  const { id } = await params;
  return responderComChave(request, { escopo: "tarefas:ler", rota: "/api/v1/tarefas/{id}" }, ator => verTarefa(ator, id));
}
