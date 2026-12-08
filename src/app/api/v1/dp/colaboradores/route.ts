import { responderComChave } from "@/lib/api-v1/comChave";
import { parametrosDaUrl } from "@/lib/api-v1/http";
import { listarColaboradores } from "@/lib/api-v1/onda5/leituras";

export const runtime = "nodejs";

/** Os colaboradores do DP do escritório, por cursor e updated_since (08/12/2026, FUN-1220). Escopo `dp:ler`; o CPF inteiro só com `dados-pessoais:ler`. */
export async function GET(request: Request) {
  return responderComChave(request, { escopo: "dp:ler", rota: "/api/v1/dp/colaboradores" }, ator => listarColaboradores(ator, parametrosDaUrl(request)));
}
