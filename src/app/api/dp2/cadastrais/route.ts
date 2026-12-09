import { NextResponse } from "next/server";
import { salarioRestritoNoModulo } from "@/lib/dp2/salarioRestritoServidor";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { recusaDoDp2 } from "@/lib/dp2/recusaDoDp2";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { nomeExibicao } from "@/lib/companyName";
import { pdfDaFichaCadastral, pdfDaRelacao, planilhaDaRelacao, type EmpregadoDaRelacao } from "@/lib/dp2/cadastrais";

export const dynamic = "force-dynamic";

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

// Relatórios cadastrais do DP 2 (07/12/2026, funcionalidade-748):
// ?empresa=…&relatorio=empregados[&todos=1]&formato=pdf|xlsx — a relação de empregados;
// ?empresa=…&relatorio=ficha&pessoa=… — a ficha do colaborador em PDF.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const companyId = url.searchParams.get("empresa") ?? "";
  const relatorio = url.searchParams.get("relatorio");
  const formato = url.searchParams.get("formato") === "xlsx" ? "xlsx" : "pdf";
  if (!companyId || (relatorio !== "empregados" && relatorio !== "ficha")) return NextResponse.json({ error: "Escolha a empresa e o relatório." }, { status: 400 });
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!(await podeNoModulo(ctx, "dp2_colaboradores", "ver"))) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  // A faixa e a regra do setor no RH, como as outras rotas do DP (08/12/2026, BUG-1273).
  const foraDoFoco = await recusaDoDp2(ctx, [companyId]);
  if (foraDoFoco) return NextResponse.json({ error: foraDoFoco }, { status: 403 });
  // O documento traz o salário: restrito como o contrato (src/lib/dp2/salarioRestrito.ts).
  const restrito = await salarioRestritoNoModulo(ctx, "dp2_colaboradores", companyId);
  if (restrito) return NextResponse.json({ error: TEXTO_DO_SALARIO_RESTRITO[restrito] }, { status: 403 });
  const prisma = getPrisma();
  const empresa = await prisma.company.findFirst({ where: { id: companyId, tenantId: ctx.tenantId }, select: { name: true, tradeName: true, displayName: true } });
  if (!empresa) return NextResponse.json({ error: "Empresa não encontrada." }, { status: 404 });
  const nomeDaEmpresa = nomeExibicao(empresa);
  const pessoaId = relatorio === "ficha" ? (url.searchParams.get("pessoa") ?? "") : null;
  if (relatorio === "ficha" && !pessoaId) return NextResponse.json({ error: "Escolha o colaborador." }, { status: 400 });
  const todos = url.searchParams.get("todos") === "1";

  const vinculos = await prisma.dp2Vinculo.findMany({
    where: {
      tenantId: ctx.tenantId,
      companyId,
      ...(pessoaId ? { personId: pessoaId } : {}),
      ...(pessoaId || todos ? {} : { person: { employmentStatus: { not: "DESLIGADO" } } }),
    },
    include: {
      person: {
        include: { cargo: { select: { name: true } }, department: { select: { name: true } }, dependentes: { orderBy: { name: "asc" } } },
      },
    },
  });
  const linha = (v: (typeof vinculos)[number]): EmpregadoDaRelacao => ({
    nome: v.person.name,
    cpf: v.person.cpf,
    pis: v.person.pis,
    admissao: dia(v.person.admissionDate),
    desligamento: dia(v.person.dismissalDate),
    cargo: v.person.cargo?.name ?? null,
    departamento: v.departamento ?? v.person.department?.name ?? null,
    salario: Number(v.salarioBase),
    tipoSalario: v.tipoSalario,
    situacao: v.person.employmentStatus,
  });

  let corpo: Uint8Array;
  let nome: string;
  if (relatorio === "ficha") {
    const v = vinculos[0];
    if (!v) return NextResponse.json({ error: "Colaborador sem contrato no DP nesta empresa." }, { status: 404 });
    const p = v.person;
    const endereco = [p.addressStreet, p.addressNumber, p.addressComplement, p.neighborhood, p.city && `${p.city}${p.stateCode ? `/${p.stateCode}` : ""}`, p.zipCode && `CEP ${p.zipCode}`].filter(Boolean).join(", ");
    corpo = await pdfDaFichaCadastral({
      ...linha(v),
      empresa: nomeDaEmpresa,
      nascimento: dia(p.birthDate),
      email: p.email,
      telefone: p.phone,
      rg: p.rg,
      ctps: p.ctps,
      ctpsSerie: p.ctpsSerie,
      escolaridade: p.education,
      endereco: endereco || null,
      horasMensais: v.horasMensais,
      insalubridade: v.insalubridade,
      periculosidade: v.periculosidade,
      valeTransporte: v.valeTransporte,
      dependentes: p.dependentes.map((d) => ({ nome: d.name, nascimento: dia(d.birthDate), relacao: d.relationship, irrf: d.isIRDependent, salarioFamilia: d.isSalarioFamilia })),
    });
    nome = `Ficha do colaborador ${p.name}.pdf`;
  } else {
    if (vinculos.length === 0) return NextResponse.json({ error: "Nenhum empregado com contrato no DP nesta empresa." }, { status: 404 });
    const titulo = `${nomeDaEmpresa}${todos ? " (todos, com os desligados)" : " (ativos)"}`;
    const lista = vinculos.map(linha);
    corpo = formato === "xlsx" ? new Uint8Array(await planilhaDaRelacao(titulo, lista)) : await pdfDaRelacao(titulo, lista);
    nome = `Relacao de empregados ${nomeDaEmpresa}.${formato}`.replace(/[\/:*?"<>|]/g, "");
  }
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: relatorio === "ficha" ? "folha.download.ficha_cadastral" : "folha.download.relacao_empregados",
    metadata: { companyId, personId: pessoaId, formato: relatorio === "ficha" ? "pdf" : formato, arquivo: nome },
  });
  return new NextResponse(new Uint8Array(corpo), {
    headers: {
      "Content-Type": relatorio !== "ficha" && formato === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "Cache-Control": "no-store",
    },
  });
}
