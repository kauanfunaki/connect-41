import { NextResponse } from "next/server";
import { idValido } from "@/lib/contabil-core/conciliacao/rotaDaRevisao";
import { consultaDoConcilpro } from "@/lib/contabil-core/concilpro/rotaDoConcilpro";
import { listarDivergencias } from "@/lib/contabil-core/servidor/concilpro";

export const runtime = "nodejs";

// As divergências não resolvidas dos fornecedores de um Razão (Bloco D, Fase D3b, 30/11/2026): porte do
// `GET /divergencias`.

export async function GET(req: Request) {
  return consultaDoConcilpro(req, "divergencias", "divergências", async (c, q) => {
    const arquivoId = idValido(q.get("arquivo") ?? q.get("arquivo_id"));
    if (!arquivoId) return NextResponse.json({ error: "Informe o arquivo." }, { status: 422 });
    return listarDivergencias(c, arquivoId);
  });
}
