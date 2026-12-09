import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { saoPauloParts } from "@/lib/agenda";
import { formatInstantDateTime } from "@/lib/format";
import { gerarPlanilhaDeTabelas, TIPO_DO_XLSX } from "@/lib/planilha/tabelaDoExcel";
import { csvDaTabela } from "@/lib/societario/relatoriosNaTela";
import { pdfDeBlocos } from "@/lib/dp2/tabelaPdf";
import { espelhoDaEmpresa } from "@/lib/integracoes/omie/estoqueServidor";
import {
  ROTULO_DO_RECORTE,
  abaDosLocais,
  abaDosProdutos,
  blocosDosProdutos,
  filtrarProdutos,
  lerFiltrosDoEstoque,
  nomeDoLocal,
  produtosDoRelatorio,
  resumirProdutos,
  resumoDosLocais,
  SEM_FAMILIA,
  tabelaDosProdutos,
} from "@/lib/relatorios/produtosEEstoque";
import { empresaDaExportacao } from "@/lib/relatorios/prontosDoBpoServidor";
import { diaPorExtenso } from "@/lib/relatorios/prontosDoBpo";

export const dynamic = "force-dynamic";

/**
 * Produtos e estoque em Excel, CSV ou PDF (09/12/2026, MEL-1291): o mesmo
 * recorte da tela (`?empresa=&local=&recorte=&familia=&formato=`), da última
 * leitura guardada. O acesso é o da tela dos Relatórios, e a empresa vem
 * explícita e dentro do foco (fora dele, 403). O Omie não é chamado aqui.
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
  const espelho = await espelhoDaEmpresa(tenantId, empresa.id, agora);
  if (!espelho.leitura?.lidaEm) return NextResponse.json({ error: "O estoque desta empresa ainda não foi lido no Omie." }, { status: 409 });
  const filtros = lerFiltrosDoEstoque(params, espelho.locais);
  const produtos = filtrarProdutos(produtosDoRelatorio(espelho.linhas, espelho.locais, filtros.local), filtros);
  const r = resumirProdutos(produtos);
  const locais = resumoDosLocais(espelho.linhas, espelho.locais);

  const cabecalho: [string, string][] = [
    ["Relatório", "Produtos e estoque"],
    ["Empresa", empresa.nome],
    ["Posição de", diaPorExtenso(espelho.leitura.dataDaPosicao) || "—"],
    ["Local", filtros.local ? nomeDoLocal(filtros.local, espelho.locais) : "Todos os locais"],
    ["Situação", filtros.recorte ? ROTULO_DO_RECORTE[filtros.recorte] : "Todos"],
    ["Família", filtros.familia ? (filtros.familia === SEM_FAMILIA ? "Sem família" : filtros.familia) : "Todas"],
    ["Lido do Omie em", formatInstantDateTime(espelho.leitura.lidaEm)],
    ["Gerado em", formatInstantDateTime(agora)],
  ];
  const nome = `produtos-e-estoque-${espelho.leitura.dataDaPosicao ?? saoPauloParts(agora).dateKey}`;
  await logAudit({
    tenantId,
    userId: ctx.userId,
    action: "financeiro.exportacao.relatorio_pronto",
    metadata: { companyId: empresa.id, relatorio: "produtos-e-estoque", produtos: produtos.length, formato, arquivo: `${nome}.${formato}` },
  });

  if (formato === "csv") {
    return new NextResponse(csvDaTabela(tabelaDosProdutos(produtos)), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}.csv"`, "Cache-Control": "no-store" },
    });
  }
  if (formato === "pdf") {
    const bytes = await pdfDeBlocos(blocosDosProdutos(produtos, r, cabecalho.slice(1, 6)), { paisagem: true, rodape: `Produtos e estoque - ${empresa.nome}` });
    return new NextResponse(Buffer.from(bytes), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nome}.pdf"`, "Cache-Control": "no-store" },
    });
  }
  const arquivo = await gerarPlanilhaDeTabelas({ abas: [abaDosProdutos(produtos), abaDosLocais(locais)], filtros: cabecalho });
  return new NextResponse(new Uint8Array(arquivo), {
    headers: { "Content-Type": TIPO_DO_XLSX, "Content-Disposition": `attachment; filename="${nome}.xlsx"`, "Cache-Control": "no-store" },
  });
}
