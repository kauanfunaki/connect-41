import { responderComChave } from "@/lib/api-v1/comChave";
import { parametrosDaUrl } from "@/lib/api-v1/http";
import { listarGuias } from "@/lib/api-v1/onda5/leituras";

export const runtime = "nodejs";

/** As guias do escritório, por cursor e updated_since (08/12/2026, FUN-1220). Escopo `guias:ler`. */
export async function GET(request: Request) {
  return responderComChave(request, { escopo: "guias:ler", rota: "/api/v1/guias" }, ator => listarGuias(ator, parametrosDaUrl(request)));
}
