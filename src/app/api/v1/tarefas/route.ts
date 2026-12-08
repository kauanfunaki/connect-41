import { responderComChave } from "@/lib/api-v1/comChave";
import { parametrosDaUrl } from "@/lib/api-v1/http";
import { listarTarefas } from "@/lib/api-v1/onda5/leituras";

export const runtime = "nodejs";

/** As tarefas dos Quadros do escritório, por cursor e updated_since (08/12/2026, FUN-1220). Escopo `tarefas:ler`. */
export async function GET(request: Request) {
  return responderComChave(request, { escopo: "tarefas:ler", rota: "/api/v1/tarefas" }, ator => listarTarefas(ator, parametrosDaUrl(request)));
}
