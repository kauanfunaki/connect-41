import { consultaDoConcilpro, idDoCaminho, naoEncontrado } from "@/lib/contabil-core/concilpro/rotaDoConcilpro";
import { ARQUIVO_NAO_ENCONTRADO } from "@/lib/contabil-core/concilpro/servico";
import { statusDoArquivo } from "@/lib/contabil-core/servidor/concilpro";

export const runtime = "nodejs";

// O estado do processamento de um Razão (Bloco D, Fase D3b, 30/11/2026): porte do `GET /arquivos/{id}/status`,
// que a tela consulta enquanto ele está "PROCESSANDO". Traz também o diagnóstico da leitura do PDF.

type Params = { params: Promise<{ arquivoId: string }> };

export async function GET(req: Request, { params }: Params) {
  const id = idDoCaminho((await params).arquivoId);
  return consultaDoConcilpro(req, "arquivo", "status", async (c) => (id ? statusDoArquivo(c, id) : naoEncontrado(ARQUIVO_NAO_ENCONTRADO)));
}
