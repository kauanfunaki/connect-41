import { responderComChave } from "@/lib/api-v1/comChave";
import { verGuia } from "@/lib/api-v1/onda5/leituras";

export const runtime = "nodejs";

type Contexto = { params: Promise<{ id: string }> };

/** Uma guia (08/12/2026, FUN-1220). Só do escritório da chave: o id de outro responde 404. Escopo `guias:ler`. */
export async function GET(request: Request, { params }: Contexto) {
  const { id } = await params;
  return responderComChave(request, { escopo: "guias:ler", rota: "/api/v1/guias/{id}" }, ator => verGuia(ator, id));
}
