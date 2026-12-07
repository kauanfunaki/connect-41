import { responderComChave } from "@/lib/api-v1/comChave";
import { xmlDoDocumentoFiscal } from "@/lib/api-v1/onda1/documentosFiscais";

export const runtime = "nodejs";

type Contexto = { params: Promise<{ id: string }> };

/** O XML da nota, pelo motor do SPED. Só do escritório da chave: o id de outro responde 404. Escopo `documentos-fiscais:ler`. */
export async function GET(request: Request, { params }: Contexto) {
  const { id } = await params;
  return responderComChave(request, { escopo: "documentos-fiscais:ler", rota: "/api/v1/documentos-fiscais/{id}/xml" }, ator => xmlDoDocumentoFiscal(ator, id));
}
