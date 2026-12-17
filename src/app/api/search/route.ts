import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { buscarNoConnect } from "@/lib/busca/buscaGeral";

export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) {
    return NextResponse.json({
      companies: [],
      people: [],
      candidatos: [],
      pipelines: [],
      vagas: [],
      documentos: [],
      tarefas: [],
      processos: [],
      arquivos: [],
      arquivosMais: false,
    });
  }

  return NextResponse.json(await buscarNoConnect(ctx, q));
}
