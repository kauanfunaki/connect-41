import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { saoPauloParts } from "@/lib/agenda";
import { formatInstantDateTime } from "@/lib/format";
import { gerarPlanilhaDeTabelas, TIPO_DO_XLSX } from "@/lib/planilha/tabelaDoExcel";
import { csvDaTabela } from "@/lib/societario/relatoriosNaTela";
import { pdfDeBlocos } from "@/lib/dp2/tabelaPdf";
import { periodoPorExtenso } from "@/lib/relatorios/prontosDoBpo";
import {
  SEM_CATEGORIA,
  abaDoQuadroDasCompras,
  abaDosItens,
  abasPorCategoria,
  blocosDasCompras,
  diasDoPeriodo,
  filtrarCompras,
  itensDeCompra,
  lerFiltrosDasCompras,
  nomeDaCategoria,
  ordenarCompras,
  resumirCompras,
  tabelaDasCompras,
} from "@/lib/relatorios/comprasPorCategoria";
import { empresaDaExportacao } from "@/lib/relatorios/prontosDoBpoServidor";
import { comprasDoRelatorio } from "@/lib/integracoes/omie/recebimentosServidor";

export const dynamic = "force-dynamic";

/**
 * As Compras por categoria em Excel, CSV ou PDF (08/12/2026, módulo 5 do plano
 * do BPO, FUN-1230): o mesmo recorte da tela (`?empresa=&categoria=&de=&ate=&formato=`).
 * O acesso é o da tela dos Relatórios, e a empresa vem explícita. Só o banco:
 * o Omie não é chamado aqui.
 */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const acesso = await empresaDaExportacao(ctx, params.empresa ?? null);
  if (!acesso.ok) return NextResponse.json({ error: acesso.erro }, { status: acesso.status });
  const { empresa } = acesso;
  const tenantId = ctx.tenantId!;
  const formato = params.formato === "csv" ? "csv" : params.formato === "pdf" ? "pdf" : "xlsx";

  const agora = new Date();
  const filtros = lerFiltrosDasCompras(params, saoPauloParts(agora).dateKey);
  const { deKey, ateKey } = diasDoPeriodo(filtros);
  const dados = await comprasDoRelatorio(tenantId, empresa.id, deKey, ateKey, agora);
  const itens = ordenarCompras(filtrarCompras(itensDeCompra(dados.concluidas, dados.categorias), filtros));
  const r = resumirCompras(itens);

  const cabecalho: [string, string][] = [
    ["Relatório", "Compras por categoria"],
    ["Empresa", empresa.nome],
    ["Competência (emissão)", periodoPorExtenso(filtros.de, filtros.ate, "")],
    ["Categoria", filtros.categoria ? nomeDaCategoria(filtros.categoria === SEM_CATEGORIA ? null : filtros.categoria, dados.categorias) : "Todas"],
    ["Notas", `${r.total.notas} recebidas (concluídas) no Omie; ${dados.aConferir} ainda a conferir ficam de fora`],
    ["Lido do Omie em", dados.leitura?.lidaEm ? formatInstantDateTime(dados.leitura.lidaEm) : "ainda não lido"],
    ["Gerado em", formatInstantDateTime(agora)],
  ];
  const nome = ["compras-por-categoria", filtros.de, ...(filtros.ate !== filtros.de ? [filtros.ate] : [])].join("-");
  await logAudit({
    tenantId,
    userId: ctx.userId,
    action: "financeiro.exportacao.relatorio_pronto",
    metadata: { companyId: empresa.id, relatorio: "compras-por-categoria", itens: itens.length, formato, arquivo: `${nome}.${formato}` },
  });

  if (formato === "csv") {
    return new NextResponse(csvDaTabela(tabelaDasCompras(itens)), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}.csv"`, "Cache-Control": "no-store" },
    });
  }
  if (formato === "pdf") {
    const bytes = await pdfDeBlocos(blocosDasCompras(itens, r, cabecalho.slice(1, 4)), { paisagem: true, rodape: `Compras por categoria - ${empresa.nome}` });
    return new NextResponse(Buffer.from(bytes), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nome}.pdf"`, "Cache-Control": "no-store" },
    });
  }
  const arquivo = await gerarPlanilhaDeTabelas({ abas: [abaDoQuadroDasCompras(r), abaDosItens(itens), ...abasPorCategoria(itens, r)], filtros: cabecalho });
  return new NextResponse(new Uint8Array(arquivo), {
    headers: { "Content-Type": TIPO_DO_XLSX, "Content-Disposition": `attachment; filename="${nome}.xlsx"`, "Cache-Control": "no-store" },
  });
}
