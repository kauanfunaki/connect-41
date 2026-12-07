import { responderComChave } from "@/lib/api-v1/comChave";
import { conteudoDoArquivo } from "@/lib/api-v1/onda1/arquivos";

export const runtime = "nodejs";

type Contexto = { params: Promise<{ id: string }> };

/** O conteúdo do arquivo. Só do escritório da chave: o id de outro responde 404. Escopo `arquivos:ler`. */
export async function GET(request: Request, { params }: Contexto) {
  const { id } = await params;
  return responderComChave(request, { escopo: "arquivos:ler", rota: "/api/v1/arquivos/{id}/conteudo" }, ator => conteudoDoArquivo(ator, id));
}
