import { responderApi } from "@/lib/api-v1/http";
import { responderComChave } from "@/lib/api-v1/comChave";
import { euDaChave, euParaApi } from "@/lib/api-v1/eu";
import { pareceChaveDoEscritorio } from "@/lib/chaves-api/regras";

export const runtime = "nodejs";

/**
 * Quem age pela credencial (06/12/2026, FUN-1160): a pessoa, o escritório, os
 * escopos e a validade. Qualquer token válido, sem escopo próprio — é o teste
 * de conexão do n8n. Desde 07/12/2026 (FUN-1161) aceita também a chave do
 * escritório (`c41k_`/`c41t_`), com `user` nulo. Contrato em docs/API-DO-CONNECT.md.
 */
export async function GET(request: Request) {
  if (pareceChaveDoEscritorio(request.headers.get("authorization"))) {
    return responderComChave(request, { escopo: null, rota: "/api/v1/eu" }, async ator => ({ corpo: await euDaChave(ator), registros: null }));
  }
  return responderApi(request, null, ator => euParaApi(ator));
}
