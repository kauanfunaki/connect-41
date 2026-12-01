import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { getPrisma } from "@/lib/prisma";
import { formatCpf } from "@/lib/format";
import type { ItemDoHolerite } from "@/lib/dp2/mensal";

export const dynamic = "force-dynamic";

// O relatório do consignado do mês por instituição (01/12/2026, funcionalidade-750):
// o que a folha calculada descontou de cada contrato, para conferir com a guia
// do FGTS Digital (que repassa às instituições).
export async function GET(req: Request) {
  const url = new URL(req.url);
  const companyId = url.searchParams.get("empresa") ?? "";
  const mes = url.searchParams.get("mes") ?? "";
  if (!companyId || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return NextResponse.json({ error: "Escolha a empresa e a competência." }, { status: 400 });
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!(await podeNoModulo(ctx, "dp2_colaboradores", "ver"))) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const foraDoFoco = await recusaDoFoco(ctx, [companyId]);
  if (foraDoFoco) return NextResponse.json({ error: foraDoFoco }, { status: 403 });
  const prisma = getPrisma();
  const comp = await prisma.dp2Competencia.findFirst({
    where: { tenantId: ctx.tenantId, companyId, ano: Number(mes.slice(0, 4)), mes: Number(mes.slice(5, 7)), tipo: "MENSAL" },
    select: { id: true, situacao: true },
  });
  if (!comp) return NextResponse.json({ error: "Não há folha mensal nessa competência." }, { status: 404 });
  const [calculos, contratos] = await Promise.all([
    prisma.dp2Calculo.findMany({ where: { tenantId: ctx.tenantId, competenciaId: comp.id }, include: { person: { select: { name: true, cpf: true } } } }),
    prisma.dp2Consignado.findMany({ where: { tenantId: ctx.tenantId, companyId }, select: { instituicao: true, nomeDaInstituicao: true, contrato: true } }),
  ]);
  const nomeDoBanco = new Map(contratos.map((c) => [c.instituicao, c.nomeDaInstituicao]));
  type Linha = { banco: string; colaborador: string; cpf: string; contrato: string; parcela: string; valor: number };
  const linhas: Linha[] = [];
  for (const c of calculos) {
    for (const i of ((c.itens as unknown as ItemDoHolerite[]) ?? []).filter((x) => x.papel === "CONSIGNADO")) {
      linhas.push({ banco: i.descFolha?.instFinanc ?? "", colaborador: c.person.name, cpf: c.person.cpf ? formatCpf(c.person.cpf) : "", contrato: i.descFolha?.nrDoc ?? "", parcela: i.referencia, valor: i.valor });
    }
  }
  linhas.sort((a, b) => a.banco.localeCompare(b.banco) || a.colaborador.localeCompare(b.colaborador, "pt-BR"));

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`Consignado ${mes}`);
  ws.addRow([`Empréstimo consignado — competência ${mes.slice(5)}/${mes.slice(0, 4)}${comp.situacao === "FECHADA" ? "" : " (folha ainda não fechada)"}`]).font = { bold: true };
  ws.addRow([]);
  ws.addRow(["Banco", "Instituição", "Colaborador", "CPF", "Contrato", "Parcela", "Valor descontado"]).font = { bold: true };
  let banco = "";
  let subtotal = 0;
  const fecharBanco = () => {
    if (banco) ws.addRow(["", `Total ${nomeDoBanco.get(banco) ?? banco}`, "", "", "", "", subtotal]).font = { bold: true };
  };
  for (const l of linhas) {
    if (l.banco !== banco) {
      fecharBanco();
      banco = l.banco;
      subtotal = 0;
    }
    subtotal += l.valor;
    ws.addRow([l.banco, nomeDoBanco.get(l.banco) ?? "", l.colaborador, l.cpf, l.contrato, l.parcela, l.valor]);
  }
  fecharBanco();
  ws.addRow([]);
  ws.addRow(["", "Total do mês", "", "", "", "", linhas.reduce((s, l) => s + l.valor, 0)]).font = { bold: true };
  ws.getColumn(7).numFmt = "#,##0.00";
  [8, 24, 32, 16, 18, 10, 16].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  return new NextResponse(Buffer.from(await wb.xlsx.writeBuffer()), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="consignado-${mes}.xlsx"`,
    },
  });
}
