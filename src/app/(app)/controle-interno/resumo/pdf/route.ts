import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { podeNoModulo } from "@/lib/auth/modulo";
import { MODULO_TECH_INTERNO, hojeEmSaoPaulo } from "@/lib/tech-interno/regras";
import { carregarResumo, numerosDoPeriodoAnterior } from "@/lib/tech-interno/resumoServidor";
import { lerTelaDoResumo } from "@/lib/tech-interno/resumoPorPessoa";
import { NOME_DO_PERIODO_DO_RESUMO } from "@/lib/tech-interno/resumo";
import { ritmoDoPeriodo } from "@/lib/tech-interno/ritmo";
import { pdfDoResumo } from "@/lib/tech-interno/resumoEmPdf";

export const dynamic = "force-dynamic";

/**
 * O PDF do Resumo do Controle interno (02/12/2026, melhoria-956): o que está
 * na tela — período, pessoa, números, fluxo e as quatro listas —, para enviar.
 * `?periodo=&data=&pessoa=`, os mesmos da tela. Mesmo acesso da tela.
 * Desde 04/12/2026 (MEL-1052) é um painel, uma página por público, com a
 * comparação com o período anterior (ver `resumoEmPdf.ts`).
 */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId || !(await podeNoModulo(ctx, MODULO_TECH_INTERNO, "ver"))) {
    return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
  }
  const agora = new Date();
  const hoje = hojeEmSaoPaulo(agora);
  const { periodo, dataIso, pessoa } = lerTelaDoResumo(Object.fromEntries(req.nextUrl.searchParams), hoje, ctx.userId);
  const d = await carregarResumo(ctx, periodo, dataIso, pessoa, agora);
  const anterior = await numerosDoPeriodoAnterior(ctx, periodo, dataIso, d.pessoa?.id ?? null);
  const doGithub = d.pessoa && d.github ? d.github.get(d.pessoa.id) ?? null : d.github === null ? null : undefined;
  const bytes = await pdfDoResumo({
    periodo,
    nomeDoPeriodo: `${NOME_DO_PERIODO_DO_RESUMO[periodo]} de ${d.resumo.rotulo}`,
    pessoa: d.pessoa?.name ?? null,
    geradoEm: agora,
    hoje,
    numeros: d.numeros,
    anterior,
    fluxo: d.fluxo,
    porPessoa: d.porPessoa,
    github: doGithub,
    resumo: d.resumo,
    ritmo: ritmoDoPeriodo(periodo, d.resumo, d.resumo, hoje),
  });
  const nome = `controle-interno-resumo-${periodo}-${d.resumo.primeiroDia}`;
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "tech_interno.exportacao.resumo_pdf",
    metadata: { periodo, data: dataIso, ...(d.pessoa ? { pessoa: d.pessoa.id } : {}), formato: "pdf", arquivo: `${nome}.pdf` },
  });
  return new NextResponse(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nome}.pdf"` },
  });
}
