import { responderComChave } from "@/lib/api-v1/comChave";
import { parametrosDaUrl } from "@/lib/api-v1/http";
import { listarChamados } from "@/lib/api-v1/onda1/chamados";

export const runtime = "nodejs";

/** Os chamados do escritório, por cursor e updated_since (07/12/2026, FUN-1161). Chave do escritório com o escopo `chamados:ler`; contrato no openapi.json. */
export async function GET(request: Request) {
  return responderComChave(request, { escopo: "chamados:ler", rota: "/api/v1/chamados" }, ator => listarChamados(ator, parametrosDaUrl(request)));
}
