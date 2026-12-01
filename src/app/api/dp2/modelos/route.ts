import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { MODELO_DE_CADASTROS, MODELO_DE_LANCAMENTOS } from "@/lib/dp2/importacaoPorPlanilha";

export const dynamic = "force-dynamic";

// O modelo da planilha de importação do DP 2 (01/12/2026, funcionalidade-860):
// as colunas certas, linhas de exemplo e a aba "Como preencher".
export async function GET(req: Request) {
  const tipo = new URL(req.url).searchParams.get("tipo") === "cadastros" ? "cadastros" : "lancamentos";
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const modulo = tipo === "cadastros" ? "dp2_colaboradores" : "dp2_competencia";
  if (!(await podeNoModulo(ctx, modulo, "ver"))) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const modelo = tipo === "cadastros" ? MODELO_DE_CADASTROS : MODELO_DE_LANCAMENTOS;

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(tipo === "cadastros" ? "Colaboradores" : "Lançamentos");
  ws.addRow(modelo.colunas).font = { bold: true };
  for (const linha of modelo.exemplos) ws.addRow(linha);
  // Texto, para o Excel não comer zeros à esquerda (CPF, código da rubrica, matrícula).
  ws.columns.forEach((c) => {
    c.width = 18;
    c.numFmt = "@";
  });
  const ajuda = wb.addWorksheet("Como preencher");
  ajuda.addRow([modelo.ajuda]);
  ajuda.getColumn(1).width = 120;
  ajuda.getCell("A1").alignment = { wrapText: true, vertical: "top" };
  const nome = tipo === "cadastros" ? "modelo-colaboradores-dp2.xlsx" : "modelo-lancamentos-dp2.xlsx";
  return new NextResponse(Buffer.from(await wb.xlsx.writeBuffer()), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nome}"`,
    },
  });
}
