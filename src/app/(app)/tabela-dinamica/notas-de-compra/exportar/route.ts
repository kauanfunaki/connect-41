import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { saoPauloParts } from "@/lib/agenda";
import { formatInstantDateTime } from "@/lib/format";
import { gerarPlanilhaDeTabelas, TIPO_DO_XLSX } from "@/lib/planilha/tabelaDoExcel";
import { csvDaTabela } from "@/lib/societario/relatoriosNaTela";
import { pdfDeBlocos } from "@/lib/dp2/tabelaPdf";
import {
  abaDasNotasDeCompra,
  abaDosFornecedores,
  blocosDasNotasDeCompra,
  filtrarNotasDeCompra,
  fornecedoresDasNotas,
  lerFiltrosDasNotasDeCompra,
  notasDeCompra,
  ordenarNotasDeCompra,
  resumirNotasDeCompra,
  rotuloDaSituacaoNoFiltro,
  tabelaDasNotasDeCompra,
} from "@/lib/relatorios/notasDeCompra";
import { empresaDaExportacao } from "@/lib/relatorios/prontosDoBpoServidor";
import { periodoDoRelatorioPorExtenso, periodoNoArquivo } from "@/lib/relatorios/periodoDosProntos";
import { notasDeCompraDoRelatorio } from "@/lib/integracoes/omie/recebimentosServidor";

export const dynamic = "force-dynamic";

/**
 * As Notas de compra em Excel, CSV ou PDF (09/12/2026, MEL-1291): o mesmo
 * recorte da tela (`?empresa=&situacao=&fornecedor=&de=&ate=&formato=`). O
 * acesso é o da tela dos Relatórios, e a empresa vem explícita e dentro do
 * foco (fora dele, 403). Só o banco: o Omie não é chamado aqui.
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
  const filtros = lerFiltrosDasNotasDeCompra(params, saoPauloParts(agora).dateKey);
  const dados = await notasDeCompraDoRelatorio(tenantId, empresa.id, filtros.de, filtros.ate, agora);
  const doPeriodo = notasDeCompra(dados.notas, dados.categorias);
  const notas = ordenarNotasDeCompra(filtrarNotasDeCompra(doPeriodo, filtros));
  const r = resumirNotasDeCompra(notas);
  const fornecedor = filtros.fornecedor ? (fornecedoresDasNotas(doPeriodo).find((f) => f.chave === filtros.fornecedor)?.nome ?? "Fornecedor escolhido") : "Todos";

  const cabecalho: [string, string][] = [
    ["Relatório", "Notas de compra"],
    ["Empresa", empresa.nome],
    ["Período (emissão)", periodoDoRelatorioPorExtenso(filtros)],
    ["Situação", rotuloDaSituacaoNoFiltro(filtros.situacao)],
    ["Fornecedor", fornecedor],
    ["Notas", `${r.total.notas} de ${r.total.fornecedores} ${r.total.fornecedores === 1 ? "fornecedor" : "fornecedores"}`],
    ["Lido do Omie em", dados.leitura?.lidaEm ? formatInstantDateTime(dados.leitura.lidaEm) : "ainda não lido"],
    ["Gerado em", formatInstantDateTime(agora)],
  ];
  const nome = `notas-de-compra-${periodoNoArquivo(filtros)}`;
  await logAudit({
    tenantId,
    userId: ctx.userId,
    action: "financeiro.exportacao.relatorio_pronto",
    metadata: { companyId: empresa.id, relatorio: "notas-de-compra", notas: notas.length, formato, arquivo: `${nome}.${formato}` },
  });

  if (formato === "csv") {
    return new NextResponse(csvDaTabela(tabelaDasNotasDeCompra(notas)), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}.csv"`, "Cache-Control": "no-store" },
    });
  }
  if (formato === "pdf") {
    const bytes = await pdfDeBlocos(blocosDasNotasDeCompra(notas, r, cabecalho.slice(1, 5)), { paisagem: true, rodape: `Notas de compra - ${empresa.nome}` });
    return new NextResponse(Buffer.from(bytes), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nome}.pdf"`, "Cache-Control": "no-store" },
    });
  }
  const arquivo = await gerarPlanilhaDeTabelas({ abas: [abaDosFornecedores(r), abaDasNotasDeCompra(notas)], filtros: cabecalho });
  return new NextResponse(new Uint8Array(arquivo), {
    headers: { "Content-Type": TIPO_DO_XLSX, "Content-Disposition": `attachment; filename="${nome}.xlsx"`, "Cache-Control": "no-store" },
  });
}
