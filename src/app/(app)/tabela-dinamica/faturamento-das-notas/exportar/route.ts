import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { saoPauloParts } from "@/lib/agenda";
import { formatInstantDateTime, formatarNumero } from "@/lib/format";
import { gerarPlanilhaDeTabelas, TIPO_DO_XLSX } from "@/lib/planilha/tabelaDoExcel";
import { csvDaTabela } from "@/lib/societario/relatoriosNaTela";
import { pdfDeBlocos } from "@/lib/dp2/tabelaPdf";
import { ROTULO_DO_TIPO } from "@/lib/relatorios/prontosDoBpo";
import {
  ROTULO_DA_ORIGEM,
  ROTULO_DA_SITUACAO_DA_NOTA,
  abaDasNotasEmitidas,
  abaDoQuadroDosClientes,
  blocosDasNotasEmitidas,
  clientesDasNotas,
  filtrarNotasEmitidas,
  lerFiltrosDasNotasEmitidas,
  linhasDasNotasEmitidas,
  resumirNotasEmitidas,
  tabelaDasNotasEmitidas,
} from "@/lib/relatorios/notasEmitidas";
import { LIMITE_DAS_NOTAS_EMITIDAS, notasEmitidasDoRelatorio } from "@/lib/relatorios/notasEmitidasServidor";
import { empresaDaExportacao } from "@/lib/relatorios/prontosDoBpoServidor";
import { periodoDoRelatorioPorExtenso, periodoNoArquivo } from "@/lib/relatorios/periodoDosProntos";

export const dynamic = "force-dynamic";

/**
 * O Faturamento das notas emitidas em Excel, CSV ou PDF (09/12/2026,
 * MEL-1291): o mesmo recorte da tela (`?empresa=&tipo=&situacao=&origem=&cliente=&de=&ate=&formato=`).
 * O acesso é o da tela dos Relatórios, e a empresa vem explícita e dentro do
 * foco (fora dele, 403).
 */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const acesso = await empresaDaExportacao(ctx, params.empresa ?? null);
  if (!acesso.ok) return NextResponse.json({ error: acesso.erro }, { status: acesso.status });
  const { empresa } = acesso;
  if (!empresa.cnpj) return NextResponse.json({ error: "A empresa não tem CNPJ no cadastro." }, { status: 400 });
  const tenantId = ctx.tenantId!;
  const formato = params.formato === "csv" ? "csv" : params.formato === "pdf" ? "pdf" : "xlsx";

  const agora = new Date();
  const filtros = lerFiltrosDasNotasEmitidas(params, saoPauloParts(agora).dateKey);
  const { notas, limitada } = await notasEmitidasDoRelatorio({ tenantId, companyId: empresa.id, cnpj: empresa.cnpj, de: filtros.de, ate: filtros.ate, tipo: null });
  const doPeriodo = linhasDasNotasEmitidas(notas);
  const linhas = filtrarNotasEmitidas(doPeriodo, filtros);
  const r = resumirNotasEmitidas(linhas);
  const cliente = filtros.cliente ? (clientesDasNotas(doPeriodo).find((c) => c.chave === filtros.cliente)?.nome ?? "Cliente escolhido") : "Todos";

  const cabecalho: [string, string][] = [
    ["Relatório", "Faturamento das notas emitidas"],
    ["Empresa", empresa.nome],
    ["Período (emissão)", periodoDoRelatorioPorExtenso(filtros)],
    ["Tipo", filtros.tipo ? ROTULO_DO_TIPO[filtros.tipo] : "NF-e, NFS-e e NFC-e"],
    ["Situação", filtros.situacao ? ROTULO_DA_SITUACAO_DA_NOTA[filtros.situacao] : "Autorizadas e canceladas"],
    ["Origem", filtros.origem ? ROTULO_DA_ORIGEM[filtros.origem] : "Todas"],
    ["Cliente", cliente],
    [
      "Notas",
      limitada
        ? `A consulta parou em ${formatarNumero(LIMITE_DAS_NOTAS_EMITIDAS, 0)} notas; escolha um período menor.`
        : `${r.autorizadas.n} autorizadas, ${r.canceladas.n} canceladas (fora do total)`,
    ],
    ["Entradas", "A nota de entrada emitida pela empresa (CFOP 1, 2 ou 3, como a devolução) entra subtraindo."],
    ["Gerado em", formatInstantDateTime(agora)],
  ];
  const nome = `faturamento-das-notas-${periodoNoArquivo(filtros)}`;
  await logAudit({
    tenantId,
    userId: ctx.userId,
    action: "financeiro.exportacao.relatorio_pronto",
    metadata: { companyId: empresa.id, relatorio: "faturamento-das-notas", notas: linhas.length, formato, arquivo: `${nome}.${formato}` },
  });

  if (formato === "csv") {
    return new NextResponse(csvDaTabela(tabelaDasNotasEmitidas(linhas)), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}.csv"`, "Cache-Control": "no-store" },
    });
  }
  if (formato === "pdf") {
    const bytes = await pdfDeBlocos(blocosDasNotasEmitidas(linhas, r, cabecalho.slice(1, 7)), { paisagem: true, rodape: `Faturamento das notas - ${empresa.nome}` });
    return new NextResponse(Buffer.from(bytes), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nome}.pdf"`, "Cache-Control": "no-store" },
    });
  }
  const arquivo = await gerarPlanilhaDeTabelas({ abas: [abaDoQuadroDosClientes(r), abaDasNotasEmitidas(linhas)], filtros: cabecalho });
  return new NextResponse(new Uint8Array(arquivo), {
    headers: { "Content-Type": TIPO_DO_XLSX, "Content-Disposition": `attachment; filename="${nome}.xlsx"`, "Cache-Control": "no-store" },
  });
}
