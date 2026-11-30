import { consultaDoConcilpro, idDoCaminho, naoEncontrado } from "@/lib/contabil-core/concilpro/rotaDoConcilpro";
import { FORNECEDOR_NAO_ENCONTRADO } from "@/lib/contabil-core/concilpro/servico";
import { fornecedorDetalhado } from "@/lib/contabil-core/servidor/concilpro";

export const runtime = "nodejs";

// Um fornecedor do Razão (Bloco D, Fase D3b, 30/11/2026): porte do `GET /fornecedores/{id}` (as compras com
// saldo e todos os lançamentos).

type Params = { params: Promise<{ fornecedorId: string }> };

export async function GET(req: Request, { params }: Params) {
  const id = idDoCaminho((await params).fornecedorId);
  return consultaDoConcilpro(req, "detalhe", "fornecedor", async (c) => (id ? fornecedorDetalhado(c, id) : naoEncontrado(FORNECEDOR_NAO_ENCONTRADO)));
}
