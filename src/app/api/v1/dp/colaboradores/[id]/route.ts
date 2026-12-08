import { responderComChave } from "@/lib/api-v1/comChave";
import { verColaborador } from "@/lib/api-v1/onda5/leituras";

export const runtime = "nodejs";

type Contexto = { params: Promise<{ id: string }> };

/** Um colaborador do DP (08/12/2026, FUN-1220). Só do escritório da chave: o id de outro responde 404. Escopo `dp:ler`; o CPF inteiro só com `dados-pessoais:ler`. */
export async function GET(request: Request, { params }: Contexto) {
  const { id } = await params;
  return responderComChave(request, { escopo: "dp:ler", rota: "/api/v1/dp/colaboradores/{id}" }, ator => verColaborador(ator, id));
}
