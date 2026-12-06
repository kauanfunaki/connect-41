import { idDaChamada, origemPublica } from "@/lib/api-v1/http";
import { documentoOpenApi } from "@/lib/api-v1/openapi";

export const runtime = "nodejs";

/**
 * O contrato da API pública em OpenAPI 3.1 (06/12/2026, FUN-1160). Aberto, sem
 * token: só descreve as rotas, sem dado de escritório. O endereço em `servers`
 * é o do host que pediu, para o Postman e o n8n já apontarem para ele.
 */
export async function GET(request: Request) {
  return Response.json(documentoOpenApi(origemPublica(request)), {
    headers: { "Cache-Control": "public, max-age=300", "X-Request-Id": idDaChamada(request) },
  });
}
