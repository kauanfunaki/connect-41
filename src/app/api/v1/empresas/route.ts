import { responderComChave } from "@/lib/api-v1/comChave";
import { parametrosDaUrl } from "@/lib/api-v1/http";
import { listarEmpresas } from "@/lib/api-v1/onda1/empresas";

export const runtime = "nodejs";

/** As empresas do escritório, por cursor e updated_since (07/12/2026, FUN-1161). Chave do escritório com o escopo `empresas:ler`; contrato no openapi.json. */
export async function GET(request: Request) {
  return responderComChave(request, { escopo: "empresas:ler", rota: "/api/v1/empresas" }, ator => listarEmpresas(ator, parametrosDaUrl(request)));
}
