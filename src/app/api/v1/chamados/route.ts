import { responderComChave } from "@/lib/api-v1/comChave";
import { parametrosDaUrl } from "@/lib/api-v1/http";
import { listarChamados } from "@/lib/api-v1/onda1/chamados";
import { abrirChamadoPelaApi } from "@/lib/api-v1/onda2/chamados";

export const runtime = "nodejs";

/** Os chamados do escritório, por cursor e updated_since (07/12/2026, FUN-1161). Chave do escritório com o escopo `chamados:ler`; contrato no openapi.json. */
export async function GET(request: Request) {
  return responderComChave(request, { escopo: "chamados:ler", rota: "/api/v1/chamados" }, ator => listarChamados(ator, parametrosDaUrl(request)));
}

/** Abre um chamado, com Idempotency-Key (08/12/2026, FUN-1217). Chave do escritório com o escopo `chamados:escrever`. */
export async function POST(request: Request) {
  return responderComChave(request, { escopo: "chamados:escrever", rota: "/api/v1/chamados" }, ator => abrirChamadoPelaApi(ator, request));
}
