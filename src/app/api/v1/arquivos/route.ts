import { responderComChave } from "@/lib/api-v1/comChave";
import { parametrosDaUrl } from "@/lib/api-v1/http";
import { listarArquivos } from "@/lib/api-v1/onda1/arquivos";

export const runtime = "nodejs";

/** Os arquivos do escritório, por cursor e updated_since (07/12/2026, FUN-1161). Chave do escritório com o escopo `arquivos:ler`; contrato no openapi.json. */
export async function GET(request: Request) {
  return responderComChave(request, { escopo: "arquivos:ler", rota: "/api/v1/arquivos" }, ator => listarArquivos(ator, parametrosDaUrl(request)));
}
