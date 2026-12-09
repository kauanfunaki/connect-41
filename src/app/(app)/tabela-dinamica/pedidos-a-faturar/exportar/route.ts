import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { saoPauloParts } from "@/lib/agenda";
import { formatInstantDateTime } from "@/lib/format";
import { gerarPlanilhaDeTabelas, TIPO_DO_XLSX } from "@/lib/planilha/tabelaDoExcel";
import { csvDaTabela } from "@/lib/societario/relatoriosNaTela";
import { pdfDeBlocos } from "@/lib/dp2/tabelaPdf";
import {
  ROTULO_DA_SITUACAO,
  abaDasParcelas,
  abaDoResumoDosPedidos,
  blocosDosPedidos,
  filtrarParcelas,
  lerFiltrosDosPedidos,
  nomeDaEtapaDoPedido,
  ordenarParcelas,
  parcelasAFaturar,
  resumirPedidos,
  tabelaDasParcelas,
} from "@/lib/relatorios/prontosDoBpo";
import { empresaDaExportacao, pedidosDoRelatorio } from "@/lib/relatorios/prontosDoBpoServidor";
import { periodoDoRelatorioPorExtenso } from "@/lib/relatorios/periodoDosProntos";

export const dynamic = "force-dynamic";

/**
 * Pedidos a faturar em Excel, CSV ou PDF (08/12/2026, MEL-1150): o mesmo
 * recorte da tela (`?empresa=&etapa=&situacao=&de=&ate=&formato=`). O acesso é
 * o da tela dos Relatórios, e a empresa vem explícita.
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
  const quando = saoPauloParts(agora);
  const filtros = lerFiltrosDosPedidos(params);
  const dados = await pedidosDoRelatorio(tenantId, empresa.id);
  const nomes = new Map(dados.etapas.map((e) => [e.codigo, e.nome]));
  const parcelas = ordenarParcelas(filtrarParcelas(parcelasAFaturar(dados.pedidos, nomes, quando.dateKey), filtros));
  const resumo = resumirPedidos(parcelas);

  const cabecalho: [string, string][] = [
    ["Relatório", "Pedidos a faturar"],
    ["Empresa", empresa.nome],
    ["Etapa", filtros.etapa ? nomeDaEtapaDoPedido(filtros.etapa, nomes) : "Todas"],
    ["Situação", filtros.situacao ? ROTULO_DA_SITUACAO[filtros.situacao] : "Todas"],
    ["Previsão de faturamento", periodoDoRelatorioPorExtenso(filtros.de && filtros.ate ? { de: filtros.de, ate: filtros.ate } : null, "Qualquer data")],
    ["Pedidos lidos do Omie em", dados.lidosEm ? formatInstantDateTime(dados.lidosEm) : "Ainda não lidos"],
    ["Gerado em", formatInstantDateTime(agora)],
  ];
  const nome = ["pedidos-a-faturar", quando.dateKey].join("-");
  await logAudit({
    tenantId,
    userId: ctx.userId,
    action: "financeiro.exportacao.relatorio_pronto",
    metadata: { companyId: empresa.id, relatorio: "pedidos-a-faturar", parcelas: parcelas.length, formato, arquivo: `${nome}.${formato}` },
  });

  if (formato === "csv") {
    return new NextResponse(csvDaTabela(tabelaDasParcelas(parcelas)), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}.csv"`, "Cache-Control": "no-store" },
    });
  }
  if (formato === "pdf") {
    const bytes = await pdfDeBlocos(blocosDosPedidos(parcelas, resumo, cabecalho.slice(1)), { paisagem: true, rodape: `Pedidos a faturar - ${empresa.nome}` });
    return new NextResponse(Buffer.from(bytes), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nome}.pdf"`, "Cache-Control": "no-store" },
    });
  }
  const arquivo = await gerarPlanilhaDeTabelas({ abas: [abaDasParcelas(parcelas), abaDoResumoDosPedidos(resumo)], filtros: cabecalho });
  return new NextResponse(new Uint8Array(arquivo), {
    headers: { "Content-Type": TIPO_DO_XLSX, "Content-Disposition": `attachment; filename="${nome}.xlsx"`, "Cache-Control": "no-store" },
  });
}
