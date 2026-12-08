import { NextResponse } from "next/server";
import { salarioRestritoNoModulo } from "@/lib/dp2/salarioRestritoServidor";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { recusaDoDp2 } from "@/lib/dp2/recusaDoDp2";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { nomeExibicao } from "@/lib/companyName";
import { formatCpf, formatDocumento } from "@/lib/format";
import type { ItemDoHolerite } from "@/lib/dp2/mensal";
import { montarInforme, pdfDoInforme } from "@/lib/dp2/informeDeRendimentos";

export const dynamic = "force-dynamic";

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

// O informe de rendimentos anual do colaborador em PDF (07/12/2026, funcionalidade-748):
// as folhas fechadas pagas no ano (regime de caixa) e a rescisão gravada.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const personId = url.searchParams.get("pessoa") ?? "";
  const ano = Number(url.searchParams.get("ano"));
  if (!personId || !Number.isInteger(ano) || ano < 2000 || ano > 2100) return NextResponse.json({ error: "Escolha o colaborador e o ano-calendário." }, { status: 400 });
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!(await podeNoModulo(ctx, "dp2_colaboradores", "ver"))) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const prisma = getPrisma();
  const pessoa = await prisma.person.findFirst({ where: { id: personId, tenantId: ctx.tenantId }, select: { id: true, name: true, cpf: true, currentCompanyId: true } });
  if (!pessoa?.currentCompanyId) return NextResponse.json({ error: "Colaborador não encontrado." }, { status: 404 });
  // A faixa e a regra do setor no RH, como as outras rotas do DP (08/12/2026, BUG-1273).
  const foraDoFoco = await recusaDoDp2(ctx, [pessoa.currentCompanyId]);
  if (foraDoFoco) return NextResponse.json({ error: foraDoFoco }, { status: 403 });
  // O documento traz o salário: restrito como o contrato (src/lib/dp2/salarioRestrito.ts).
  const restrito = await salarioRestritoNoModulo(ctx, "dp2_colaboradores", pessoa.currentCompanyId);
  if (restrito) return NextResponse.json({ error: TEXTO_DO_SALARIO_RESTRITO[restrito] }, { status: 403 });
  const [empresa, calculos, rescisoes] = await Promise.all([
    prisma.company.findFirst({ where: { id: pessoa.currentCompanyId, tenantId: ctx.tenantId }, select: { name: true, tradeName: true, displayName: true, kind: true, cnpj: true, cpf: true } }),
    prisma.dp2Calculo.findMany({
      // A folha de dezembro do ano anterior é paga em janeiro: entra no ano do pagamento.
      where: { tenantId: ctx.tenantId, personId, competencia: { ano: { in: [ano - 1, ano] }, situacao: "FECHADA" } },
      include: { competencia: { select: { ano: true, mes: true, tipo: true, dataPagamento: true } } },
    }),
    prisma.dp2Rescisao.findMany({ where: { tenantId: ctx.tenantId, personId }, select: { linhas: true, desligamento: true, dataPagamento: true } }),
  ]);
  const informe = montarInforme(
    ano,
    calculos.map((c) => ({
      ano: c.competencia.ano,
      mes: c.competencia.mes,
      tipo: c.competencia.tipo,
      dataPagamento: dia(c.competencia.dataPagamento),
      itens: (c.itens as unknown as ItemDoHolerite[]) ?? [],
      inss: Number(c.inss ?? 0),
      irrf: Number(c.irrf ?? 0),
    })),
    rescisoes.map((r) => ({ linhas: Array.isArray(r.linhas) ? (r.linhas as { chave?: string; tipo: string; valor: number }[]) : [], desligamento: dia(r.desligamento)!, dataPagamento: dia(r.dataPagamento) }))
  );
  if (informe.vazio) return NextResponse.json({ error: `${pessoa.name} não tem folha fechada paga nem rescisão em ${ano}.` }, { status: 404 });
  const nome = `Informe de rendimentos ${ano} ${pessoa.name}.pdf`;
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "folha.download.informe_rendimentos", metadata: { personId, companyId: pessoa.currentCompanyId, ano: String(ano), formato: "pdf", arquivo: nome } });
  const pdf = await pdfDoInforme(informe, {
    empresa: empresa ? nomeExibicao(empresa) : "",
    cnpj: empresa ? formatDocumento(empresa.kind, empresa.cnpj, empresa.cpf) || null : null,
    colaborador: pessoa.name,
    cpf: pessoa.cpf ? formatCpf(pessoa.cpf) : null,
  });
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nome)}`, "Cache-Control": "no-store" },
  });
}
