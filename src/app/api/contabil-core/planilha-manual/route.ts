import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { ehUuid } from "@/lib/contabil-core/entradas";
import { modeloDaPlanilhaManual } from "@/lib/contabil-core/extrato/planilhaManual";
import { importarPlanilhaManual, MB_POR_EXTRATO, previaDaPlanilhaManual } from "@/lib/contabil-core/servidor/importacao";

export const runtime = "nodejs";

// A planilha manual no lugar do extrato do banco (09/12/2026, porte das rotas `/extrato/planilha-manual` do
// contabil-core `1042439`): o modelo (GET), a prévia que valida sem gravar (POST `acao=previa`) e a importação
// (POST `acao=importar`), que exige a confirmação de que a planilha foi conferida com o extrato do banco. A
// importação vai para a auditoria com quem confirmou. Rota, e não server action, pelo arquivo enviado.

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!(await podeNoModulo(ctx, "contabil_core", "ver"))) return NextResponse.json({ error: "Sem acesso ao Contábil Core." }, { status: 403 });
  const corpo = await modeloDaPlanilhaManual();
  return new NextResponse(Buffer.from(corpo), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="modelo-planilha-lancamentos.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!(await podeNoModulo(ctx, "contabil_core", "agir"))) return NextResponse.json({ error: "Sem acesso ao Contábil Core." }, { status: 403 });

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: `O envio chegou incompleto. O arquivo passa de ${MB_POR_EXTRATO} MB?` }, { status: 400 });
  const acao = String(form.get("acao") ?? "");
  const empresaId = String(form.get("empresaId") ?? "");
  const agenciaId = String(form.get("agenciaId") ?? "");
  const arquivo = form.get("arquivo");
  if (acao !== "previa" && acao !== "importar") return NextResponse.json({ error: "Ação desconhecida." }, { status: 400 });
  if (!ehUuid(empresaId)) return NextResponse.json({ error: "Empresa não informada." }, { status: 400 });
  if (!ehUuid(agenciaId)) return NextResponse.json({ error: "Escolha a conta bancária da planilha." }, { status: 400 });
  if (!(arquivo instanceof File) || arquivo.size === 0) return NextResponse.json({ error: "Escolha um arquivo." }, { status: 400 });
  if (arquivo.size > MB_POR_EXTRATO * 1024 * 1024) return NextResponse.json({ error: `O arquivo passa de ${MB_POR_EXTRATO} MB.` }, { status: 400 });

  try {
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    if (bytes.length > MB_POR_EXTRATO * 1024 * 1024) return NextResponse.json({ error: `O arquivo passa de ${MB_POR_EXTRATO} MB.` }, { status: 400 });
    const empresa = empresaId.toLowerCase();
    const agencia = agenciaId.toLowerCase();
    if (acao === "previa") {
      const r = await previaDaPlanilhaManual(ctx.tenantId, empresa, agencia, arquivo.name, bytes);
      if (!r.ok) return NextResponse.json({ error: r.erro }, { status: 400 });
      return NextResponse.json({ ok: true, previa: r.valor });
    }
    const r = await importarPlanilhaManual(ctx.tenantId, ctx.userId, empresa, agencia, arquivo.name, bytes, form.get("cienteDoRisco") === "1");
    if (!r.ok) return NextResponse.json({ error: r.erro }, { status: 400 });
    const { resumo, ...v } = r.valor;
    await logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: "contabil.core.extrato.planilha_manual_importada",
      entityType: "CoreImportacao",
      entityId: v.importacaoId,
      metadata: {
        nome: arquivo.name,
        arquivoHash: resumo.arquivoHash,
        conta: resumo.conta,
        lancamentos: resumo.lancamentos,
        importadas: v.importadas,
        duplicadas: v.duplicadas,
        periodo: resumo.periodo,
        saldoConferido: resumo.saldoConferido,
        cienteDoRisco: true,
      },
    });
    return NextResponse.json({ ok: true, ...v });
  } catch (err) {
    console.error("[contabil-core] planilha manual", err instanceof Error ? err.name : "erro");
    return NextResponse.json({ error: "Não deu para ler a planilha. Tente de novo." }, { status: 500 });
  }
}
