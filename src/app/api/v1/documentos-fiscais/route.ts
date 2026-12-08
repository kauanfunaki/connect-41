import { responderComChave } from "@/lib/api-v1/comChave";
import { parametrosDaUrl } from "@/lib/api-v1/http";
import { listarDocumentosFiscais } from "@/lib/api-v1/onda1/documentosFiscais";

export const runtime = "nodejs";

/** Os documentos fiscais do escritório, por cursor e updated_since (07/12/2026, FUN-1161). Chave do escritório com o escopo `documentos-fiscais:ler`; contrato no openapi.json. */
export async function GET(request: Request) {
  return responderComChave(request, { escopo: "documentos-fiscais:ler", rota: "/api/v1/documentos-fiscais" }, ator => listarDocumentosFiscais(ator, parametrosDaUrl(request)));
}
