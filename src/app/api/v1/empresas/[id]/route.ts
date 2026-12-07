import { responderComChave } from "@/lib/api-v1/comChave";
import { verEmpresa } from "@/lib/api-v1/onda1/empresas";

export const runtime = "nodejs";

type Contexto = { params: Promise<{ id: string }> };

/** Uma empresa. Só do escritório da chave: o id de outro responde 404. Escopo `empresas:ler`. */
export async function GET(request: Request, { params }: Contexto) {
  const { id } = await params;
  return responderComChave(request, { escopo: "empresas:ler", rota: "/api/v1/empresas/{id}" }, ator => verEmpresa(ator, id));
}
