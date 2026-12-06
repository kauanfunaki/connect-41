import { responderApi } from "@/lib/api-v1/http";
import { euParaApi } from "@/lib/api-v1/eu";

export const runtime = "nodejs";

/**
 * Quem age pela credencial (06/12/2026, FUN-1160): a pessoa, o escritório, os
 * escopos e a validade. Qualquer token válido, sem escopo próprio — é o teste
 * de conexão do n8n. Contrato em docs/API-DO-CONNECT.md.
 */
export async function GET(request: Request) {
  return responderApi(request, null, ator => euParaApi(ator));
}
