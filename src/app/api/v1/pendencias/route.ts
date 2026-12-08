import { responderComChave } from "@/lib/api-v1/comChave";
import { parametrosDaUrl } from "@/lib/api-v1/http";
import { listarPendencias } from "@/lib/api-v1/onda5/leituras";

export const runtime = "nodejs";

/** As pendências ao cliente do escritório, por cursor e updated_since (08/12/2026, FUN-1220). Escopo `pendencias:ler`. */
export async function GET(request: Request) {
  return responderComChave(request, { escopo: "pendencias:ler", rota: "/api/v1/pendencias" }, ator => listarPendencias(ator, parametrosDaUrl(request)));
}
