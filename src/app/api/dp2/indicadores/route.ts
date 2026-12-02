import { NextResponse } from "next/server";
import { empresaParaOPainel, indicadoresDaEmpresa } from "@/lib/dp2/indicadoresServidor";
import { planilhaDosIndicadores } from "@/lib/dp2/indicadores";

export const dynamic = "force-dynamic";

// Os indicadores dos últimos 12 meses fechados da empresa em Excel (01/12/2026, funcionalidade-865).
export async function GET(req: Request) {
  const acesso = await empresaParaOPainel(new URL(req.url).searchParams.get("empresa"));
  if ("erro" in acesso) return NextResponse.json({ error: acesso.erro }, { status: acesso.status });
  const meses = await indicadoresDaEmpresa(acesso.ctx.tenantId!, acesso.empresa.id);
  if (meses.length === 0) return NextResponse.json({ error: "A empresa não tem competência mensal fechada." }, { status: 404 });
  const planilha = await planilhaDosIndicadores(`Indicadores da folha · ${acesso.empresa.nome}`, meses);
  return new NextResponse(new Uint8Array(planilha), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`Indicadores da folha - ${acesso.empresa.nome}.xlsx`)}`,
      "Cache-Control": "no-store",
    },
  });
}
