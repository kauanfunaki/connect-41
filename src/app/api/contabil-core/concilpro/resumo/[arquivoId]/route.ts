import { consultaDoConcilpro, idDoCaminho, naoEncontrado } from "@/lib/contabil-core/concilpro/rotaDoConcilpro";
import { ARQUIVO_NAO_ENCONTRADO } from "@/lib/contabil-core/concilpro/servico";
import { resumoDoArquivo } from "@/lib/contabil-core/servidor/concilpro";

export const runtime = "nodejs";

// O resumo de um Razão (Bloco D, Fase D3b, 30/11/2026): porte do `GET /resumo/{id}` (as contagens por status e
// o total a pagar).

type Params = { params: Promise<{ arquivoId: string }> };

export async function GET(req: Request, { params }: Params) {
  const id = idDoCaminho((await params).arquivoId);
  return consultaDoConcilpro(req, "resumo", "resumo", async (c) => (id ? resumoDoArquivo(c, id) : naoEncontrado(ARQUIVO_NAO_ENCONTRADO)));
}
