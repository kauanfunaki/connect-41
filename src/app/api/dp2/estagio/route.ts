import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import { formatCpf, formatDocumento } from "@/lib/format";
import { NIVEIS_DE_ESTAGIO, lerDadosEsocial } from "@/lib/dp2/esocial/cadastro";
import { pdfDoTermoDeEstagio } from "@/lib/dp2/estagio";

export const dynamic = "force-dynamic";

const cnpj = (c: string | null) => (c && c.length === 14 ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : c);

// O termo de compromisso de estágio do estagiário (categoria 901), em PDF (30/11/2026, funcionalidade-759).
export async function GET(req: Request) {
  const personId = new URL(req.url).searchParams.get("pessoa") ?? "";
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!(await podeNoModulo(ctx, "dp2_colaboradores", "ver"))) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const prisma = getPrisma();
  const pessoa = await prisma.person.findFirst({
    where: { id: personId, tenantId: ctx.tenantId },
    select: { name: true, cpf: true, admissionDate: true, currentCompanyId: true, dp2Vinculo: { select: { categoria: true, salarioBase: true, dadosEsocial: true } } },
  });
  if (!pessoa?.currentCompanyId || !pessoa.dp2Vinculo) return NextResponse.json({ error: "Estagiário não encontrado." }, { status: 404 });
  if (pessoa.dp2Vinculo.categoria !== "901") return NextResponse.json({ error: "O termo de compromisso é do estagiário (categoria 901)." }, { status: 400 });
  const foraDoFoco = await recusaDoFoco(ctx, [pessoa.currentCompanyId]);
  if (foraDoFoco) return NextResponse.json({ error: foraDoFoco }, { status: 403 });
  const empresa = await prisma.company.findFirst({ where: { id: pessoa.currentCompanyId, tenantId: ctx.tenantId }, select: { name: true, tradeName: true, displayName: true, kind: true, cnpj: true, cpf: true } });
  const es = lerDadosEsocial(pessoa.dp2Vinculo.dadosEsocial);
  const pdf = await pdfDoTermoDeEstagio({
    empresa: empresa ? nomeExibicao(empresa) : "",
    documentoDaEmpresa: empresa ? formatDocumento(empresa.kind, empresa.cnpj, empresa.cpf) || null : null,
    estagiario: pessoa.name,
    cpf: pessoa.cpf ? formatCpf(pessoa.cpf) : null,
    inicio: pessoa.admissionDate ? pessoa.admissionDate.toISOString().slice(0, 10) : null,
    previsaoTermino: es.estagioPrevisaoTermino,
    bolsa: Number(pessoa.dp2Vinculo.salarioBase),
    area: es.estagioArea,
    nivel: NIVEIS_DE_ESTAGIO.find(([k]) => k === es.estagioNivel)?.[1].toLowerCase() ?? null,
    obrigatorio: es.estagioNatureza === "O" ? true : es.estagioNatureza === "N" ? false : null,
    cnpjInstituicao: cnpj(es.estagioCnpjInstituicao),
    cnpjAgente: cnpj(es.estagioCnpjAgente),
    cpfSupervisor: es.estagioCpfSupervisor ? formatCpf(es.estagioCpfSupervisor) : null,
    apolice: es.estagioApolice,
    jornada: es.descricaoJornada,
  });
  const nome = `Termo de compromisso de estagio ${pessoa.name}.pdf`;
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nome)}`, "Cache-Control": "no-store" },
  });
}
