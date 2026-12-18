import { NextResponse } from "next/server";
import { txtDaDominio, xlsxDaDominio } from "@/lib/financeiro/dominio/planilha";
import { competenciaValida, lancamentosDoMes, MODULO_IMOBILIZADO } from "@/lib/contabil/imobilizado/regras";
import { bensDaEmpresa } from "@/lib/contabil/imobilizado/servidor";
import { abrirPortaDoContabil } from "@/lib/contabil/telasDoContabil";

export const runtime = "nodejs";

// O lançamento da depreciação do mês (18/12/2026, FUN-1469), no leiaute de
// importação da Domínio que o Connect já gera (`txtDaDominio`/`xlsxDaDominio`).
// Não grava nada.

export async function GET(req: Request) {
  const url = new URL(req.url);
  const porta = await abrirPortaDoContabil(MODULO_IMOBILIZADO, "exportar", url.searchParams.get("empresa"));
  if (!porta.ok) return NextResponse.json({ error: porta.erro }, { status: porta.status });
  const competencia = competenciaValida(url.searchParams.get("mes"));
  if (!competencia) return NextResponse.json({ error: "Competência inválida." }, { status: 400 });
  const formato = url.searchParams.get("formato") === "xlsx" ? "xlsx" : "txt";

  const linhas = lancamentosDoMes(await bensDaEmpresa(porta.tenantId, porta.empresa.id), competencia, porta.empresa.dominioBranchCode ?? "");
  const bytes = formato === "xlsx" ? await xlsxDaDominio(linhas) : txtDaDominio(linhas);
  const nome = encodeURIComponent(`depreciacao-${competencia}.${formato}`);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": formato === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/plain; charset=iso-8859-1",
      "Content-Disposition": `attachment; filename="${nome}"; filename*=UTF-8''${nome}`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
