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
import { montarFicha, pdfDaFicha, planilhaDaFicha, type ItemDaFicha, type ReciboDaFicha } from "@/lib/dp2/fichaFinanceira";

export const dynamic = "force-dynamic";

const n = (v: unknown) => Number(v ?? 0);
type LinhaGravada = { chave?: string; nome: string; tipo: string; valor: number };
const linhasDe = (bruto: unknown): LinhaGravada[] => (Array.isArray(bruto) ? (bruto as LinhaGravada[]).filter((l) => l && typeof l.valor === "number") : []);

// A ficha financeira anual do colaborador, em PDF ou Excel (30/11/2026, funcionalidade-861):
// as competências fechadas do ano, os recibos de férias e a rescisão gravados.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const personId = url.searchParams.get("pessoa") ?? "";
  const ano = Number(url.searchParams.get("ano"));
  const formato = url.searchParams.get("formato") === "xlsx" ? "xlsx" : "pdf";
  if (!personId || !Number.isInteger(ano) || ano < 2000 || ano > 2100) return NextResponse.json({ error: "Escolha o colaborador e o ano." }, { status: 400 });
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!(await podeNoModulo(ctx, "dp2_colaboradores", "ver"))) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const prisma = getPrisma();
  const pessoa = await prisma.person.findFirst({
    where: { id: personId, tenantId: ctx.tenantId },
    select: { id: true, name: true, cpf: true, admissionDate: true, currentCompanyId: true, cargo: { select: { name: true } } },
  });
  if (!pessoa?.currentCompanyId) return NextResponse.json({ error: "Colaborador não encontrado." }, { status: 404 });
  const foraDoFoco = await recusaDoDp2(ctx, [pessoa.currentCompanyId]);
  if (foraDoFoco) return NextResponse.json({ error: foraDoFoco }, { status: 403 });
  // O documento traz o salário: restrito como o contrato (src/lib/dp2/salarioRestrito.ts).
  const restrito = await salarioRestritoNoModulo(ctx, "dp2_colaboradores", pessoa.currentCompanyId);
  if (restrito) return NextResponse.json({ error: TEXTO_DO_SALARIO_RESTRITO[restrito] }, { status: 403 });
  const inicio = new Date(Date.UTC(ano, 0, 1));
  const fim = new Date(Date.UTC(ano, 11, 31));
  const [empresa, calculos, ferias, rescisoes] = await Promise.all([
    prisma.company.findFirst({ where: { id: pessoa.currentCompanyId, tenantId: ctx.tenantId }, select: { name: true, tradeName: true, displayName: true, kind: true, cnpj: true, cpf: true } }),
    prisma.dp2Calculo.findMany({
      where: { tenantId: ctx.tenantId, personId, competencia: { ano, situacao: "FECHADA" } },
      include: { competencia: { select: { mes: true, tipo: true } } },
    }),
    prisma.dp2Ferias.findMany({ where: { tenantId: ctx.tenantId, personId, dataPagamento: { gte: inicio, lte: fim } } }),
    prisma.dp2Rescisao.findMany({ where: { tenantId: ctx.tenantId, personId, desligamento: { gte: inicio, lte: fim } } }),
  ]);
  const item = (i: { codigo?: string | null; nome: string; tipo: string; valor: number }): ItemDaFicha => ({ codigo: i.codigo ?? null, nome: i.nome, tipo: i.tipo, valor: i.valor });
  const ficha = montarFicha(
    ano,
    calculos.map((c) => ({
      mes: c.competencia.mes,
      tipo: c.competencia.tipo,
      itens: ((c.itens as unknown as ItemDoHolerite[]) ?? []).map((i) => item(i)),
      proventos: n(c.proventos),
      descontos: n(c.descontos),
      liquido: n(c.liquido),
      baseInss: n(c.baseInss),
      inss: n(c.inss),
      baseIrrf: n(c.baseIrrf),
      irrf: n(c.irrf),
      baseFgts: n(c.baseFgts),
      fgts: n(c.fgts),
    })),
    ferias.map(
      (f): ReciboDaFicha => ({
        itens: linhasDe((f.recibo as { linhas?: unknown } | null)?.linhas).map((l) => item({ nome: l.nome, tipo: l.tipo, valor: l.valor })),
        liquido: n(f.liquido),
        inss: n(f.inss),
        irrf: n(f.irrf),
        fgts: n(f.fgts),
      })
    ),
    rescisoes.map((r): ReciboDaFicha => {
      const linhas = linhasDe(r.linhas);
      const soma = (prefixo: string) => linhas.filter((l) => l.chave?.startsWith(prefixo)).reduce((s, l) => s + l.valor, 0);
      return {
        itens: linhas.filter((l) => l.valor > 0 && l.tipo !== "INFORMATIVA").map((l) => item({ nome: l.nome, tipo: l.tipo, valor: l.valor })),
        liquido: n(r.liquido),
        inss: soma("inss"),
        irrf: soma("irrf"),
        fgts: n(r.fgts),
      };
    })
  );
  if (ficha.vazia) return NextResponse.json({ error: `${pessoa.name} não tem competência fechada, férias nem rescisão gravadas em ${ano}.` }, { status: 404 });
  const cab = {
    empresa: empresa ? nomeExibicao(empresa) : "",
    documentoDaEmpresa: empresa ? formatDocumento(empresa.kind, empresa.cnpj, empresa.cpf) || null : null,
    colaborador: pessoa.name,
    cpf: pessoa.cpf ? formatCpf(pessoa.cpf) : null,
    admissao: pessoa.admissionDate ? pessoa.admissionDate.toISOString().slice(0, 10) : null,
    cargo: pessoa.cargo?.name ?? null,
  };
  const nome = `Ficha financeira ${ano} ${pessoa.name}.${formato}`;
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "folha.download.ficha_financeira",
    metadata: { personId, companyId: pessoa.currentCompanyId, ano: String(ano), formato, arquivo: nome },
  });
  const corpo = formato === "xlsx" ? new Uint8Array(await planilhaDaFicha(ficha, cab)) : new Uint8Array(await pdfDaFicha(ficha, cab));
  return new NextResponse(corpo, {
    headers: {
      "Content-Type": formato === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "Cache-Control": "no-store",
    },
  });
}
