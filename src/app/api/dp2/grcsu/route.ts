import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import { formatCpf, formatDocumento } from "@/lib/format";
import type { ItemDoHolerite } from "@/lib/dp2/mensal";
import {
  contribuicaoPatronal,
  faixasGravadas,
  lerAvulsa,
  pdfDaGrcsu,
  relacaoPorSindicato,
  vencimentoDosEmpregados,
  vencimentoPatronal,
  type DadosDaGrcsu,
} from "@/lib/dp2/grcsu";

export const dynamic = "force-dynamic";

const erro = (texto: string, status: number) => NextResponse.json({ error: texto }, { status });
const cnpjFormatado = (c: string | null | undefined) => {
  const d = (c ?? "").replace(/\D/g, "");
  return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : d || null;
};

/**
 * Os dados da GRCSU em PDF (30/11/2026, funcionalidade-774):
 * - ?competencia=<id>: a dos empregados, com a relação nominal do desconto do mês;
 * - ?empresa=<id>&tipo=PATRONAL&ano=AAAA: a patronal do exercício, pela tabela do sindicato patronal;
 * - ?empresa=<id>&avulsa=1&tipo=…&referencia=…&valor=…&vencimento=AAAA-MM-DD: a avulsa.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return erro("Não autenticado", 401);
  const prisma = getPrisma();
  const competenciaId = url.searchParams.get("competencia");
  let companyId = url.searchParams.get("empresa") ?? "";
  let comp: { id: string; ano: number; mes: number; companyId: string } | null = null;
  if (competenciaId) {
    if (!(await podeNoModulo(ctx, "dp2_competencia", "ver"))) return erro("Sem permissão.", 403);
    comp = await prisma.dp2Competencia.findFirst({ where: { id: competenciaId, tenantId: ctx.tenantId }, select: { id: true, ano: true, mes: true, companyId: true } });
    if (!comp) return erro("Competência não encontrada.", 404);
    companyId = comp.companyId;
  } else if (!(await podeNoModulo(ctx, "dp2_configuracao", "ver"))) return erro("Sem permissão.", 403);
  if (!companyId) return erro("Escolha a empresa.", 400);
  const foraDoFoco = await recusaDoFoco(ctx, [companyId]);
  if (foraDoFoco) return erro(foraDoFoco, 403);
  const [empresa, cfg] = await Promise.all([
    prisma.company.findFirst({ where: { id: companyId, tenantId: ctx.tenantId }, select: { name: true, tradeName: true, displayName: true, kind: true, cnpj: true, cpf: true, capitalSocial: true } }),
    prisma.dp2EmpresaConfig.findFirst({
      where: { tenantId: ctx.tenantId, companyId },
      select: { capitalSindical: true, convencao: { select: { sindicato: true, cnpjSindicato: true } }, sindicatoPatronalId: true },
    }),
  ]);
  if (!empresa) return erro("Empresa não encontrada.", 404);
  const sindicatoPatronal = cfg?.sindicatoPatronalId ? await prisma.dp2SindicatoPatronal.findFirst({ where: { id: cfg.sindicatoPatronalId, tenantId: ctx.tenantId } }) : null;
  const base = { empresa: nomeExibicao(empresa), documentoDaEmpresa: formatDocumento(empresa.kind, empresa.cnpj, empresa.cpf) || null };
  const entidadeDosEmpregados = { nome: cfg?.convencao?.sindicato || "Sindicato da categoria (informe na convenção)", cnpj: cnpjFormatado(cfg?.convencao?.cnpjSindicato), codigoSindical: null };
  const entidadePatronal = sindicatoPatronal ? { nome: sindicatoPatronal.nome, cnpj: cnpjFormatado(sindicatoPatronal.cnpj), codigoSindical: sindicatoPatronal.codigoSindical } : null;
  let guias: DadosDaGrcsu[] = [];
  let nome = "GRCSU.pdf";

  if (comp) {
    // Empregados: o desconto do mês (rubrica 059) de quem autorizou.
    const calculos = await prisma.dp2Calculo.findMany({
      where: { tenantId: ctx.tenantId, competenciaId: comp.id },
      select: { itens: true, proventos: true, person: { select: { name: true, cpf: true } } },
    });
    const linhas = calculos.map((c) => ({
      sindicato: entidadeDosEmpregados.nome,
      cnpj: entidadeDosEmpregados.cnpj,
      nome: c.person.name,
      cpf: c.person.cpf ? formatCpf(c.person.cpf) : null,
      remuneracao: Number(c.proventos),
      valor: ((c.itens as unknown as ItemDoHolerite[]) ?? []).filter((i) => i.papel === "CONTRIBUICAO_SINDICAL").reduce((s, i) => s + i.valor, 0),
    }));
    const grupos = relacaoPorSindicato(linhas);
    if (grupos.length === 0) return erro("Nenhuma contribuição sindical descontada nesta competência.", 404);
    const referencia = `${String(comp.mes).padStart(2, "0")}/${comp.ano}`;
    guias = grupos.map((g) => ({
      ...base,
      tipo: "EMPREGADOS",
      avulsa: false,
      entidade: { nome: g.sindicato, cnpj: g.cnpj, codigoSindical: null },
      referencia,
      vencimento: vencimentoDosEmpregados(comp!.ano, comp!.mes),
      valor: g.total,
      contribuintes: g.contribuintes,
    }));
    nome = `GRCSU empregados ${referencia.replace("/", "-")}.pdf`;
  } else if (url.searchParams.get("avulsa") === "1") {
    const lido = lerAvulsa({
      tipo: url.searchParams.get("tipo") ?? "",
      referencia: url.searchParams.get("referencia") ?? "",
      valor: url.searchParams.get("valor") ?? "",
      vencimento: url.searchParams.get("vencimento") ?? "",
    });
    if (!lido.ok) return erro(lido.erro, 400);
    const entidade = lido.guia.tipo === "PATRONAL" ? entidadePatronal : entidadeDosEmpregados;
    if (!entidade) return erro("Escolha o sindicato patronal da empresa na Configuração antes da guia patronal.", 400);
    guias = [{ ...base, tipo: lido.guia.tipo, avulsa: true, entidade, referencia: lido.guia.referencia, vencimento: lido.guia.vencimento, valor: lido.guia.valor }];
    nome = `GRCSU avulsa ${lido.guia.tipo === "PATRONAL" ? "patronal" : "empregados"}.pdf`;
  } else {
    // Patronal do exercício.
    const ano = Number(url.searchParams.get("ano"));
    if (url.searchParams.get("tipo") !== "PATRONAL" || !Number.isInteger(ano) || ano < 2000 || ano > 2100) return erro("Informe o exercício da guia patronal.", 400);
    if (!sindicatoPatronal || !entidadePatronal) return erro("Escolha o sindicato patronal da empresa na Configuração.", 400);
    const capital = cfg?.capitalSindical != null ? Number(cfg.capitalSindical) : empresa.capitalSocial != null ? Number(empresa.capitalSocial) : null;
    if (!capital) return erro("Sem capital social: informe na ficha da empresa ou na Configuração do DP 2.", 400);
    const conta = contribuicaoPatronal(capital, faixasGravadas(sindicatoPatronal.faixas), sindicatoPatronal.minimo !== null ? Number(sindicatoPatronal.minimo) : null);
    if (!conta) return erro("A tabela do sindicato patronal está vazia.", 400);
    guias = [
      { ...base, tipo: "PATRONAL", avulsa: false, entidade: entidadePatronal, referencia: String(ano), vencimento: vencimentoPatronal(ano), valor: conta.valor, capital: { valor: capital, memoria: conta.memoria } },
    ];
    nome = `GRCSU patronal ${ano}.pdf`;
  }
  const pdf = await pdfDaGrcsu(guias);
  return new NextResponse(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nome)}`, "Cache-Control": "no-store" },
  });
}
