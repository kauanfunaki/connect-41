import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { origemPublica } from "@/lib/api-v1/http";
import { podeNoModulo } from "@/lib/auth/modulo";
import { gerarPlanilhaDeTabelas, TIPO_DO_XLSX } from "@/lib/planilha/tabelaDoExcel";
import { COLUNAS_DA_EXPORTACAO, csvDaExportacao, linhasDaExportacao, nomeDoArquivo } from "@/lib/tech-interno/exportacao";
import { itensParaExportar, LIMITE_DA_EXPORTACAO } from "@/lib/tech-interno/servidor";
import { MODULO_TECH_INTERNO, enderecoDoItem, filtrosDaLista, intervaloDeConclusao, nomeDoSistema } from "@/lib/tech-interno/regras";

export const dynamic = "force-dynamic";

/**
 * A lista filtrada do Controle interno em CSV ou Excel (02/12/2026,
 * melhoria-956): `?formato=csv|xlsx` e os mesmos filtros da tela (o padrão
 * "Comigo" do responsável também). Todas as páginas, até LIMITE_DA_EXPORTACAO
 * linhas. Mesmo acesso da tela.
 */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId || !(await podeNoModulo(ctx, MODULO_TECH_INTERNO, "ver"))) {
    return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
  }
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const filtros = filtrosDaLista(params);
  const formato = params.formato === "csv" ? "csv" : "xlsx";
  // No standalone, req.url é o host interno (0.0.0.0): o link vai pelo endereço público.
  const base = origemPublica(req);
  const itens = await itensParaExportar(ctx, filtros);
  const linhas = linhasDaExportacao(itens.map((i) => ({ ...i, sistema: nomeDoSistema(i), link: `${base}${enderecoDoItem(i)}` })));
  const nome = nomeDoArquivo();
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "tech_interno.exportacao.lista",
    metadata: { formato, itens: linhas.length, arquivo: `${nome}.${formato}` },
  });

  if (formato === "csv") {
    return new NextResponse(csvDaExportacao(COLUNAS_DA_EXPORTACAO, linhas), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}.csv"` },
    });
  }
  const conclusao = filtros.completed ? intervaloDeConclusao(filtros.completed) : null;
  const arquivo = await gerarPlanilhaDeTabelas({
    abas: [{ aba: "Controle interno", tabela: "Controle_interno", colunas: COLUNAS_DA_EXPORTACAO, linhas, semLinhas: "Nenhum item neste recorte." }],
    filtros: [
      ["Itens", `${linhas.length}${linhas.length === LIMITE_DA_EXPORTACAO ? ` (o limite da exportação; refine os filtros)` : ""}`],
      ...(conclusao ? [["Concluídos em", `${conclusao.rotulo} (${conclusao.primeiroDia.split("-").reverse().join("/")} a ${conclusao.ultimoDia.split("-").reverse().join("/")})`] as [string, string]] : []),
      ["Recorte", "Os filtros da lista na hora da exportação"],
    ],
  });
  return new NextResponse(new Uint8Array(arquivo), {
    headers: { "Content-Type": TIPO_DO_XLSX, "Content-Disposition": `attachment; filename="${nome}.xlsx"` },
  });
}
