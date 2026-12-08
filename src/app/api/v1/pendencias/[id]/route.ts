import { responderComChave } from "@/lib/api-v1/comChave";
import { verPendencia } from "@/lib/api-v1/onda5/leituras";

export const runtime = "nodejs";

type Contexto = { params: Promise<{ id: string }> };

/** Uma pendência ao cliente, com a descrição (08/12/2026, FUN-1220). Só do escritório da chave: o id de outro responde 404. Escopo `pendencias:ler`. */
export async function GET(request: Request, { params }: Contexto) {
  const { id } = await params;
  return responderComChave(request, { escopo: "pendencias:ler", rota: "/api/v1/pendencias/{id}" }, ator => verPendencia(ator, id));
}
