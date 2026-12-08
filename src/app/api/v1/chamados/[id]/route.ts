import { responderComChave } from "@/lib/api-v1/comChave";
import { verChamado } from "@/lib/api-v1/onda1/chamados";

export const runtime = "nodejs";

type Contexto = { params: Promise<{ id: string }> };

/** Um chamado, com a descrição. Só do escritório da chave: o id de outro responde 404. Escopo `chamados:ler`. */
export async function GET(request: Request, { params }: Contexto) {
  const { id } = await params;
  return responderComChave(request, { escopo: "chamados:ler", rota: "/api/v1/chamados/{id}" }, ator => verChamado(ator, id));
}
