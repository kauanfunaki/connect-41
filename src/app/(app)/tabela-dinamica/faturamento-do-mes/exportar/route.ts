import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { saoPauloParts } from "@/lib/agenda";
import { formatInstantDateTime, formatarNumero } from "@/lib/format";
import { gerarPlanilhaDeTabelas, TIPO_DO_XLSX } from "@/lib/planilha/tabelaDoExcel";
import { csvDaTabela } from "@/lib/societario/relatoriosNaTela";
import { pdfDeBlocos } from "@/lib/dp2/tabelaPdf";
import {
  ROTULO_DO_TIPO,
  abaDoFaturamento,
  blocosDoFaturamento,
  lerFiltrosDoFaturamento,
  montarFaturamento,
  tabelaDoFaturamento,
} from "@/lib/relatorios/prontosDoBpo";
import { periodoDoRelatorioPorExtenso, periodoNoArquivo } from "@/lib/relatorios/periodoDosProntos";
import { LIMITE_DE_NOTAS, empresaDaExportacao, notasDoFaturamento } from "@/lib/relatorios/prontosDoBpoServidor";

export const dynamic = "force-dynamic";

/**
 * O Faturamento do mês em Excel, CSV ou PDF (08/12/2026, MEL-1150): o mesmo
 * recorte da tela (`?empresa=&tipo=&de=&ate=&formato=`). O acesso é o da tela
 * dos Relatórios, e a empresa vem explícita.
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
  const quando = saoPauloParts(agora);
  const filtros = lerFiltrosDoFaturamento(params, quando.dateKey);
  const { notas, limitada } = await notasDoFaturamento({ tenantId, companyId: empresa.id, cnpj: empresa.cnpj, de: filtros.de, ate: filtros.ate, tipo: filtros.tipo });
  const f = montarFaturamento(notas);

  const cabecalho: [string, string][] = [
    ["Relatório", "Faturamento do mês"],
    ["Empresa", empresa.nome],
    ["Período (emissão)", periodoDoRelatorioPorExtenso(filtros)],
    ["Tipo", filtros.tipo ? ROTULO_DO_TIPO[filtros.tipo] : "NF-e, NFS-e e NFC-e"],
    ["Notas", limitada ? `A consulta parou em ${formatarNumero(LIMITE_DE_NOTAS, 0)} notas; escolha um período menor.` : `${f.linhas.length} autorizadas, ${f.canceladas} canceladas (fora do total)`],
    ["Entradas", "A nota de entrada emitida pela empresa (CFOP 1, 2 ou 3, como a devolução) entra subtraindo."],
    ["Gerado em", formatInstantDateTime(agora)],
  ];
  const nome = `faturamento-${periodoNoArquivo(filtros)}`;
  await logAudit({
    tenantId,
    userId: ctx.userId,
    action: "financeiro.exportacao.relatorio_pronto",
    metadata: { companyId: empresa.id, relatorio: "faturamento-do-mes", notas: f.linhas.length, formato, arquivo: `${nome}.${formato}` },
  });

  if (formato === "csv") {
    return new NextResponse(csvDaTabela(tabelaDoFaturamento(f)), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}.csv"`, "Cache-Control": "no-store" },
    });
  }
  if (formato === "pdf") {
    const bytes = await pdfDeBlocos(blocosDoFaturamento(f, cabecalho.slice(1, 4)), { rodape: `Faturamento - ${empresa.nome}` });
    return new NextResponse(Buffer.from(bytes), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nome}.pdf"`, "Cache-Control": "no-store" },
    });
  }
  const arquivo = await gerarPlanilhaDeTabelas({ abas: [abaDoFaturamento(f)], filtros: cabecalho });
  return new NextResponse(new Uint8Array(arquivo), {
    headers: { "Content-Type": TIPO_DO_XLSX, "Content-Disposition": `attachment; filename="${nome}.xlsx"`, "Cache-Control": "no-store" },
  });
}
