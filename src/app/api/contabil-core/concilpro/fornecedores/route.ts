import { NextResponse } from "next/server";
import { idValido } from "@/lib/contabil-core/conciliacao/rotaDaRevisao";
import { consultaDoConcilpro, inteiroDaConsulta } from "@/lib/contabil-core/concilpro/rotaDoConcilpro";
import { listarFornecedores } from "@/lib/contabil-core/servidor/concilpro";

export const runtime = "nodejs";

// Os fornecedores de um Razão, pelo valor a pagar (Bloco D, Fase D3b, 30/11/2026): porte do
// `GET /fornecedores`, com o filtro de status e o `skip`/`limit` do original (padrão 0 e 500).

export async function GET(req: Request) {
  return consultaDoConcilpro(req, "fornecedores", "fornecedores", async (c, q) => {
    const arquivoId = idValido(q.get("arquivo") ?? q.get("arquivo_id"));
    if (!arquivoId) return NextResponse.json({ error: "Informe o arquivo." }, { status: 422 });
    const skip = inteiroDaConsulta(q.get("skip"), 0);
    const limit = inteiroDaConsulta(q.get("limit"), 500);
    if (skip === null || limit === null) return NextResponse.json({ error: "skip e limit são números inteiros, a partir de zero." }, { status: 422 });
    return listarFornecedores(c, { arquivoId, status: q.get("status"), skip, limit });
  });
}
