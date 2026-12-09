// As respostas das rotas do serviço de backup (09/12/2026, FUN-1296): JSON,
// sem cache, e o erro com uma frase que não repete o que foi enviado.

import { ErroDoBackup } from "./backupServidor";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";

const CABECALHOS = { "Cache-Control": "no-store" } as const;

export async function responderAoServico(fn: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json(await fn(), { headers: CABECALHOS });
  } catch (err) {
    if (err instanceof ErroDoBackup) return Response.json({ error: err.message }, { status: err.status, headers: CABECALHOS });
    if (isPrismaMissingTableError(err)) {
      return Response.json({ error: "Falta aplicar a migration do backup no Connect." }, { status: 503, headers: CABECALHOS });
    }
    console.error("[backup] falha na rota do serviço", err instanceof Error ? err.name : "erro");
    return Response.json({ error: "Connect indisponível. O serviço tenta de novo na próxima rodada." }, { status: 503, headers: CABECALHOS });
  }
}
