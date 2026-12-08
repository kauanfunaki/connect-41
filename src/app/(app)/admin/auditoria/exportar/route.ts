import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { hojeIso } from "@/lib/datas/calendario";
import { gerarPlanilhaDeTabelas, TIPO_DO_XLSX, type ColunaDaTabela } from "@/lib/planilha/tabelaDoExcel";
import { buscarLinhas, montarConsulta } from "@/lib/auditoria/consultaDoLog";
import { ABAS_DA_AUDITORIA, lerFiltros } from "@/lib/auditoria/filtros";
import { COLUNAS_DA_EXPORTACAO, csvDoLog, linhaDaExportacao } from "@/lib/auditoria/linhaDoLog";
import { ROTULO_DO_TIPO_DE_EVENTO } from "@/lib/auditoria/tiposDeEvento";
import { AREAS_DA_AUDITORIA } from "@/lib/auditoria/acoes";

export const dynamic = "force-dynamic";

/** O teto da exportação: daqui em diante, um período menor ou um filtro. */
const LIMITE_DA_EXPORTACAO = 10_000;

/**
 * O recorte da Auditoria em CSV ou Excel (06/12/2026, MEL-1112, extra da escolha
 * A): `?formato=csv|xlsx` e os mesmos filtros da tela, até 10 mil eventos, as
 * chamadas de IA incluídas. Só SUPER_ADMIN, como a tela. A própria exportação
 * entra no log.
 */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (ctx.role !== "SUPER_ADMIN" || !ctx.tenantId || !ctx.userId) {
    return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
  }
  const params = Object.fromEntries(req.nextUrl.searchParams);
  const formato = params.formato === "csv" ? "csv" : "xlsx";
  const hoje = hojeIso(new Date());
  const f = lerFiltros(params, hoje);
  const consulta = await montarConsulta(ctx.tenantId, f);
  const linhas = await buscarLinhas(consulta, 0, LIMITE_DA_EXPORTACAO);
  const nome = `auditoria-${f.periodo.de}-a-${f.periodo.ate}`;

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "auditoria.exportacao.log",
    metadata: { formato, eventos: linhas.length, arquivo: `${nome}.${formato}`, de: f.periodo.de, ate: f.periodo.ate },
  });

  if (formato === "csv") {
    return new NextResponse(csvDoLog(linhas), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}.csv"`, "Cache-Control": "no-store" },
    });
  }

  const colunas: ColunaDaTabela[] = COLUNAS_DA_EXPORTACAO.map((c) => ({ nome: c, tipo: "texto" }));
  const filtros: [string, string][] = [
    ["Período", f.periodo.chave === "datas" ? f.periodo.rotulo : `${f.periodo.rotulo} (${f.periodo.de} a ${f.periodo.ate})`],
    ["Eventos", `${linhas.length}${linhas.length === LIMITE_DA_EXPORTACAO ? " (o limite da exportação; escolha um período menor)" : ""}`],
    ["Aba", ABAS_DA_AUDITORIA.find((a) => a.chave === f.aba)?.rotulo ?? f.aba],
    ...(f.aba === "atividade" && f.tipo ? [["Tipo de evento", ROTULO_DO_TIPO_DE_EVENTO[f.tipo]] as [string, string]] : []),
    ...(f.resultado ? [["Resultado", f.resultado === "certo" ? "Deu certo" : "Recusada"] as [string, string]] : []),
    ...(f.area ? [["Área", AREAS_DA_AUDITORIA[f.area].rotulo] as [string, string]] : []),
    ...(f.pessoa ? [["Pessoa", f.pessoa] as [string, string]] : []),
    ...(f.busca ? [["Busca", f.busca] as [string, string]] : []),
  ];
  const arquivo = await gerarPlanilhaDeTabelas({
    abas: [{ aba: "Auditoria", tabela: "Auditoria", colunas, linhas: linhas.map(linhaDaExportacao), semLinhas: "Nenhum evento neste recorte." }],
    filtros,
  });
  return new NextResponse(new Uint8Array(arquivo), {
    headers: { "Content-Type": TIPO_DO_XLSX, "Content-Disposition": `attachment; filename="${nome}.xlsx"`, "Cache-Control": "no-store" },
  });
}
