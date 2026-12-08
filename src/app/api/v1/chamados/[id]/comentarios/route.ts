import { responderComChave } from "@/lib/api-v1/comChave";
import { comentarChamadoPelaApi } from "@/lib/api-v1/onda2/chamados";

export const runtime = "nodejs";

type Contexto = { params: Promise<{ id: string }> };

/** Comenta num chamado, com Idempotency-Key (08/12/2026, FUN-1217). Só do escritório da chave: o id de outro responde 404. Escopo `chamados:escrever`. */
export async function POST(request: Request, { params }: Contexto) {
  const { id } = await params;
  return responderComChave(request, { escopo: "chamados:escrever", rota: "/api/v1/chamados/{id}/comentarios" }, ator => comentarChamadoPelaApi(ator, request, id));
}
